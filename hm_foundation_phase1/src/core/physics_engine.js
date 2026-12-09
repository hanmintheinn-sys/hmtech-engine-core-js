import { METAL_ALLOYS, MOUNT_SPECS } from "./constants.js";
import { PipeDynamicsEngine } from "./pipe_dynamics.js";
import { RotationalDriveSolver } from "./kinematics_drive.js";
import { clamp } from "./units_adapter.js";

/**
 * Pure SI Physics Core Engine.
 * Knows ONLY SI physics: m, kg, s, rad/s, N, N·m, Pa, K, m³/s.
 * Never imports Three.js or UI units!
 */
export class FoundationPhysicsEngine {
  constructor(env) {
    this.env = env;
    this.simTime_s = 0;

    // Pure SI operating inputs
    this.inputs = {
      omegaCrank_rad_s: (2200 * Math.PI * 2) / 60, // ~230.38 rad/s
      driveTorque_Nm: 42.0,
      peakCylPress_Pa: 95e5,      // 95 bar
      coolantPress_Pa: 1.2e5,     // 1.2 bar
      coolantTempIn_K: 359.15,    // 86 °C
      oilTemp_K: 367.15           // 94 °C
    };

    this.state = {
      hoopStress_Pa: 0,
      webStress_Pa: 0,
      safetyFactor: 9.9,
      boreExpansion_m: 0,
      damage01: 0,
      status: "NOMINAL",
      crashed: false,
      crashReason: "",
      mountForceL_N: 0,
      mountForceR_N: 0,
      totalWeight_N: 0,
      totalMass_kg: 0,
      cgZ_m: 0,
      inertia_kg_m2: { Ixx: 0, Iyy: 0, Izz: 0 },
      vibration_rad: 0,
      vibrationFreq_Hz: 0,
      fluids: null,
      driveKinematics: []
    };
  }

  resetDamage() {
    this.state.damage01 = 0;
    this.state.crashed = false;
    this.state.status = "NOMINAL";
    this.state.crashReason = "";
  }

  /**
   * Step all rigid bodies, mounts, vibration, rotational drive links, pipe dynamics & metal stress.
   * @param {number} dt_s
   * @param {Object} worldData - pure SI descriptors for bodies, sockets, driveLinks, blockSpec
   */
  step(dt_s, worldData) {
    const dt = clamp(dt_s, 0.001, 0.035);
    this.simTime_s += dt;

    const { bodies, blockBody, blockSpec, driveLinks, sockets, hasCoolerAttached } = worldData;
    const g = this.env.gravity_m_s2;
    const drag = this.env.getAirDragFactor(dt);
    const floorY = this.env.floor_y_m;

    if (!blockBody || !blockSpec) {
      this.state.status = "NO_BLOCK";
      return this.state;
    }

    const alloy = METAL_ALLOYS[blockSpec.material] || METAL_ALLOYS.cast_iron_gg25;
    const mountSpec = MOUNT_SPECS[this.env.mount_type] || MOUNT_SPECS.rubber;

    // 1. Combined attached mass & CG for balance on mounts
    let mLeft = null, mRight = null;
    let totalMass = blockBody.mass_kg;
    let cgZAcc = blockBody.cgLocal_m[2] * blockBody.mass_kg;
    let boltedCaps = 0;
    let seatedLiners = 0;

    for (const b of bodies) {
      if (b.kind === "engine_mount" && b.bolted) {
        if (b.side < 0) mLeft = b; else mRight = b;
      } else if (b.bolted && (b.kind === "main_cap" || b.kind === "liner" || b.kind === "lane_proxy")) {
        totalMass += b.mass_kg;
        cgZAcc += (b.pos_m[2] - blockBody.pos_m[2]) * b.mass_kg;
        if (b.kind === "main_cap") boltedCaps++;
        if (b.kind === "liner") seatedLiners++;
      }
    }

    const cgZ_m = cgZAcc / Math.max(0.05, totalMass);
    const totalWeight_N = totalMass * g;
    this.state.totalMass_kg = totalMass;
    this.state.totalWeight_N = totalWeight_N;
    this.state.cgZ_m = cgZ_m;

    // Approximate inertia tensor in kg·m² around CG
    const sx = blockSpec.totalLen_m, sy = blockSpec.totalHeight_m, sz = blockSpec.ccWidth_m;
    this.state.inertia_kg_m2 = {
      Ixx: Number((totalMass * (sy * sy + sz * sz) / 12).toFixed(4)),
      Iyy: Number((totalMass * (sx * sx + sz * sz) / 12).toFixed(4)),
      Izz: Number((totalMass * (sx * sx + sy * sy) / 12).toFixed(4))
    };

    // 2. Firing-Order Torsional Vibration Torque Reaction (pure SI)
    const revPerSec = Math.abs(this.inputs.omegaCrank_rad_s) / (Math.PI * 2);
    const firingFreq_Hz = revPerSec * Math.max(0.5, blockSpec.cylCount * 0.5);
    this.state.vibrationFreq_Hz = firingFreq_Hz;
    const vibTorque_Nm = (revPerSec > 1.0 && !this.state.crashed)
      ? Math.sin(this.simTime_s * firingFreq_Hz * Math.PI * 2 * 0.25) * (this.inputs.peakCylPress_Pa / 1.8e7) * 65.0
      : 0;

    // 3. Engine Block Rigid-Body Integration on Mounts or Free-Fall to Floor
    if (!blockBody.dragging) {
      const minBlockY = floorY - blockBody.localBottomY_m;
      if (mLeft && mRight) {
        const spanZ = Math.max(0.08, Math.abs(mRight.pos_m[2] - mLeft.pos_m[2]));
        const fracR = clamp(0.5 + cgZ_m / spanZ, 0.1, 0.9);
        const fR = totalWeight_N * fracR;
        const fL = totalWeight_N * (1 - fracR);
        this.state.mountForceL_N = fL;
        this.state.mountForceR_N = fR;

        // Static + dynamic spring-damper mount deflection (m)
        const deflL = fL / mountSpec.k_N_m;
        const deflR = fR / mountSpec.k_N_m;
        const targetY = blockSpec.nominalCrankY_m - (deflL + deflR) * 0.5;
        const kRot = mountSpec.k_N_m * (spanZ * 0.5) ** 2 * 2;
        const vibRoll_rad = vibTorque_Nm / Math.max(100, kRot);
        this.state.vibration_rad = vibRoll_rad;
        const targetRollX = Math.atan2(deflL - deflR, spanZ) + vibRoll_rad;

        const kVert = (mountSpec.k_N_m * 2) / Math.max(1, totalMass);
        const cVert = (mountSpec.c_Ns_m * 2) / Math.max(1, totalMass);
        const ay = clamp((targetY - blockBody.pos_m[1]) * Math.min(180, kVert * 0.015) - blockBody.vel_m_s[1] * Math.min(24, cVert * 0.02), -40, 40);
        blockBody.vel_m_s[1] += ay * dt;
        blockBody.pos_m[1] = Math.max(minBlockY, blockBody.pos_m[1] + blockBody.vel_m_s[1] * dt);
        blockBody.rot_rad[0] += (targetRollX - blockBody.rot_rad[0]) * Math.min(1, dt * 16);
        blockBody.rot_rad[2] *= (1 - Math.min(1, dt * 10));
        blockBody.grounded = false;
      } else if (mLeft || mRight) {
        // Single mount -> sags & rolls heavily toward unsupported side
        const sup = mLeft || mRight;
        this.state.mountForceL_N = mLeft ? totalWeight_N : 0;
        this.state.mountForceR_N = mRight ? totalWeight_N : 0;
        const tilt = sup.side < 0 ? -0.34 : 0.34;
        const tgtY = Math.max(minBlockY, blockSpec.nominalCrankY_m - 0.036);
        blockBody.vel_m_s[1] += ((tgtY - blockBody.pos_m[1]) * 65 - blockBody.vel_m_s[1] * 10) * dt;
        blockBody.pos_m[1] = Math.max(minBlockY, blockBody.pos_m[1] + blockBody.vel_m_s[1] * dt);
        blockBody.rot_rad[0] += (tilt - blockBody.rot_rad[0]) * Math.min(1, dt * 6);
        blockBody.grounded = blockBody.pos_m[1] <= minBlockY + 0.001;
      } else {
        // Zero mounts -> falls under pure gravity g to workshop floor!
        this.state.mountForceL_N = 0;
        this.state.mountForceR_N = 0;
        blockBody.vel_m_s[1] -= g * dt;
        blockBody.vel_m_s[0] *= drag; blockBody.vel_m_s[1] *= drag; blockBody.vel_m_s[2] *= drag;
        blockBody.pos_m[0] += blockBody.vel_m_s[0] * dt;
        blockBody.pos_m[1] += blockBody.vel_m_s[1] * dt;
        blockBody.pos_m[2] += blockBody.vel_m_s[2] * dt;
        if (blockBody.pos_m[1] <= minBlockY) {
          blockBody.pos_m[1] = minBlockY;
          blockBody.vel_m_s[1] = blockBody.vel_m_s[1] < -0.04 ? -blockBody.vel_m_s[1] * this.env.restitution : 0;
          blockBody.vel_m_s[0] *= this.env.floor_friction;
          blockBody.vel_m_s[2] *= this.env.floor_friction;
          blockBody.grounded = true;
        } else blockBody.grounded = false;
        blockBody.rot_rad[0] += (clamp(cgZ_m * 1.8, -0.15, 0.15) - blockBody.rot_rad[0]) * Math.min(1, dt * 4);
      }
    }

    // 4. Free-falling unbolted child rigid bodies (Main Caps, Liners, Mounts, Lane Proxies)
    for (const b of bodies) {
      if (b === blockBody || b.dragging || b.bolted) continue;
      b.vel_m_s[1] -= g * dt;
      b.vel_m_s[0] *= drag; b.vel_m_s[1] *= drag; b.vel_m_s[2] *= drag;
      b.pos_m[0] += b.vel_m_s[0] * dt;
      b.pos_m[1] += b.vel_m_s[1] * dt;
      b.pos_m[2] += b.vel_m_s[2] * dt;
      b.rot_rad[0] += b.rotVel_rad_s[0] * dt;
      b.rot_rad[2] += b.rotVel_rad_s[2] * dt;
      const minY = floorY - b.localBottomY_m;
      if (b.pos_m[1] <= minY) {
        b.pos_m[1] = minY;
        b.vel_m_s[1] = b.vel_m_s[1] < -0.035 ? -b.vel_m_s[1] * (this.env.restitution + 0.04) : 0;
        b.vel_m_s[0] *= this.env.floor_friction;
        b.vel_m_s[2] *= this.env.floor_friction;
        b.rotVel_rad_s[0] *= 0.75; b.rotVel_rad_s[2] *= 0.75;
        b.grounded = true;
      } else {
        b.grounded = false;
      }
    }

    // 5. Rotational Drive Link Chain Propagation (Gear / Chain / Belt)
    // Seed crankshaft timing sockets with input omegaCrank_rad_s
    const socketOmega = new Map();
    const socketTorque = new Map();
    for (const s of sockets) {
      if (s.kind === "timing_drive" || s.kind === "crank_main") {
        socketOmega.set(s.id, this.inputs.omegaCrank_rad_s);
        socketTorque.set(s.id, this.inputs.driveTorque_Nm);
      }
    }
    const driveKin = [];
    for (const link of driveLinks) {
      if (!link.solved?.valid) continue;
      const wA = socketOmega.get(link.fromSocketId) ?? this.inputs.omegaCrank_rad_s;
      const tA = socketTorque.get(link.fromSocketId) ?? this.inputs.driveTorque_Nm;
      const k = RotationalDriveSolver.stepKinematics(link.solved, wA, tA, link.drivenInertia_kg_m2 || 0.004);
      socketOmega.set(link.toSocketId, k.omegaB_rad_s);
      socketTorque.set(link.toSocketId, k.torqueB_Nm);
      link.runtime = { omegaA_rad_s: wA, ...k };
      driveKin.push({ id: link.id, from: link.fromSocketId, to: link.toSocketId, ...link.runtime });
    }
    this.state.driveKinematics = driveKin;

    // 6. Structural Metal Stress (Lamé Hoop + Main Bearing Web Tensile + Thermal CTE)
    const rIn = blockSpec.bore_m * 0.5;
    const rOut = rIn + blockSpec.linerThick_m + (blockSpec.linerType === "dry_sleeve" ? 0.0045 : 0);
    const kLame = (rOut * rOut + rIn * rIn) / Math.max(1e-8, rOut * rOut - rIn * rIn);
    const deckMult = blockSpec.deckStyle === "open_deck" ? 1.38 : (blockSpec.deckStyle === "semi_closed" ? 1.15 : 0.92);
    const hoop_Pa = this.inputs.peakCylPress_Pa * kLame * deckMult;

    const peakForce_N = this.inputs.peakCylPress_Pa * Math.PI * rIn * rIn;
    const capPenalty = boltedCaps < blockSpec.expectedCaps ? 1.85 : 1.0;
    const boltMult = blockSpec.mainBoltStyle === "6bolt_cross" ? 0.76 : (blockSpec.mainBoltStyle === "4bolt" ? 0.90 : 1.15);
    const ribMult = blockSpec.sideRibs ? 0.82 : 1.08;
    const wallMult = Math.max(0.72, 0.010 / Math.max(0.004, blockSpec.wallThick_m));
    const webArea_m2 = Math.max(1.4e-4, blockSpec.webThick_m * (blockSpec.mainBore_m * 0.65) * 2);
    const web_Pa = (peakForce_N / webArea_m2) * 1.65 * boltMult * ribMult * wallMult * capPenalty;

    const linerTemp_K = this.inputs.coolantTempIn_K + 22 + (this.inputs.peakCylPress_Pa / 2.0e7) * 48;
    const boreExp_m = blockSpec.bore_m * alloy.cte_1_K * (linerTemp_K - this.env.ambient_temp_K);
    const thermalStress_Pa = Math.abs(alloy.cte_1_K - 11e-6) * 8e10 * Math.max(0, linerTemp_K - 353.15);

    const maxStress_Pa = Math.max(hoop_Pa * 0.65, web_Pa + thermalStress_Pa);
    const sf = alloy.yield_Pa / Math.max(1e5, maxStress_Pa);

    this.state.hoopStress_Pa = hoop_Pa;
    this.state.webStress_Pa = web_Pa + thermalStress_Pa;
    this.state.safetyFactor = sf;
    this.state.boreExpansion_m = boreExp_m;

    let justCrashed = false;
    if (!this.state.crashed && revPerSec > 1.0) {
      if (sf < 0.78) {
        this.state.damage01 = Math.min(1, this.state.damage01 + dt * 0.55);
        if (this.state.damage01 >= 1 || sf < 0.60) {
          this.state.crashed = true;
          this.state.status = "CRASHED";
          this.state.crashReason = `${alloy.name} yielded! Stress ${(maxStress_Pa*1e-6).toFixed(0)} MPa > Yield ${(alloy.yield_Pa*1e-6).toFixed(0)} MPa (SF=${sf.toFixed(2)}). ${boltedCaps < blockSpec.expectedCaps ? "Unbolted main cap sheared web!" : "Wall/Web/Alloy insufficient for load."}`;
          justCrashed = true;
        }
      } else if (sf < 1.05) {
        this.state.damage01 = Math.min(0.95, this.state.damage01 + dt * 0.12);
        this.state.status = "CRACKING";
      } else if (sf < 1.50) {
        this.state.status = "HIGH STRESS";
      } else {
        this.state.status = this.state.damage01 > 0.15 ? "DAMAGED" : "NOMINAL";
      }
    }

    // 7. Pipe Fluid Dynamics (Pure SI)
    const hasOilCoolerSocket = sockets.some(s => s.kind === "oil_cooler_pad");
    this.state.fluids = PipeDynamicsEngine.solveBlockFluids({
      omegaCrank_rad_s: this.inputs.omegaCrank_rad_s,
      cylCount: blockSpec.cylCount,
      galleryLen_m: blockSpec.totalLen_m,
      oilDiam_m: blockSpec.oilMainD_m,
      oilTemp_K: this.inputs.oilTemp_K,
      coolantTempIn_K: this.inputs.coolantTempIn_K,
      coolantPress_Pa: this.inputs.coolantPress_Pa,
      hasOilCoolerSocket,
      hasCoolerAttached,
      wetLinerUnsealed: blockSpec.linerType === "wet_liner" && !blockSpec.linerSeals && seatedLiners > 0,
      crashed: this.state.crashed
    });

    return { ...this.state, justCrashed, socketOmega };
  }
}
