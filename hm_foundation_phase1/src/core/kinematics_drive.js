import { clamp } from "./units_adapter.js";

/**
 * Rotational Drive Physics & Teeth Solver (Pure SI meters, rad/s, N·m).
 * Supports Gear Mesh (spur/helical + auto idler), Roller Chain, and Timing/V Belt.
 * Solves exact teeth (Z1, Z2), pitch diameters, center distance compliance,
 * belt/chain pitch length & link count, wrap angles, and direction of rotation.
 */
export class RotationalDriveSolver {
  /**
   * Solve a rotational link between Socket A (driver) and Socket B (driven).
   * @param {Object} opts
   * @param {number[]} opts.posA_m - [x, y, z] in meters
   * @param {number[]} opts.posB_m - [x, y, z] in meters
   * @param {"gear"|"chain"|"belt"} opts.driveType
   * @param {number} opts.z1 - driver teeth (or 0 to auto-solve)
   * @param {number} opts.z2 - driven teeth (or 0 to auto-solve from ratio)
   * @param {number} opts.targetRatio - desired omega1 / omega2 (e.g. 2.0 for crank->cam, 0.5 for crank->2x balancer)
   * @param {number} opts.pitchOrMod_m - module m (for gear, e.g. 0.0025m = 2.5mm) OR pitch p (for belt/chain, e.g. 0.008m = 8mm HTD)
   * @param {1|-1} opts.dirA - driver spin sign (+1 CCW / -1 CW looking from +X)
   * @param {"auto"|"same"|"reverse"} opts.desiredDirMode - desired relative spin of B
   * @param {boolean} opts.autoIdler - allow auto-inserting idler gear to bridge center distance or flip gear direction
   */
  static solve(opts) {
    const {
      posA_m, posB_m,
      driveType = "gear",
      z1: inZ1 = 24,
      z2: inZ2 = 48,
      targetRatio = 2.0,
      pitchOrMod_m = 0.0025,
      dirA = 1,
      desiredDirMode = "auto",
      autoIdler = true
    } = opts;

    const dy = posB_m[1] - posA_m[1];
    const dz = posB_m[2] - posA_m[2];
    const centerDist_m = Math.hypot(dy, dz);

    if (centerDist_m < 0.012) {
      return {
        valid: false,
        driveType,
        reason: "Sockets are coaxial or too close (< 12 mm center distance) for external drive."
      };
    }

    const ratio = clamp(Number(targetRatio) || (inZ2 / Math.max(1, inZ1)), 0.25, 6.0);
    let z1 = Math.max(10, Math.round(inZ1 || 20));
    let z2 = Math.max(10, Math.round(inZ2 || Math.round(z1 * ratio)));

    // --- CASE 1: GEAR MESH SOLVER ---
    if (driveType === "gear") {
      const m = clamp(pitchOrMod_m, 0.001, 0.008); // gear module in meters
      // Exact direct mesh requires C = m * (z1 + z2) / 2  =>  zSum = 2 * C / m
      const zSumExact = (2 * centerDist_m) / m;
      const z1Solved = Math.max(12, Math.round(zSumExact / (1 + ratio)));
      const z2Solved = Math.max(12, Math.round(z1Solved * ratio));

      // Check if user's teeth directly mesh within tolerance (<= 1.5 mm)
      const directC_user = m * (z1 + z2) * 0.5;
      const directErr_m = Math.abs(centerDist_m - directC_user);
      const wantSameDir = desiredDirMode === "same";

      let useIdler = false;
      let idler = null;
      let finalZ1 = z1;
      let finalZ2 = z2;
      let finalDirB = -dirA; // direct external mesh always reverses rotation

      if (!wantSameDir && directErr_m <= 0.0015) {
        // User teeth mesh directly!
        finalDirB = -dirA;
      } else if (!wantSameDir && Math.abs(centerDist_m - m * (z1Solved + z2Solved) * 0.5) <= 0.0015) {
        // Auto-solved direct teeth mesh cleanly!
        finalZ1 = z1Solved;
        finalZ2 = z2Solved;
        finalDirB = -dirA;
      } else if (autoIdler) {
        // Solve an Idler Gear bridging Socket A & Socket B (also enables SAME direction rotation!)
        const r1 = m * finalZ1 * 0.5;
        const r2 = m * finalZ2 * 0.5;
        // Minimum idler radius to span gap, or offset laterally if r1 + r2 >= C
        let rIdler = Math.max(m * 7, (centerDist_m - r1 - r2) * 0.5 + 0.004);
        const zIdler = Math.max(14, Math.round((2 * rIdler) / m));
        rIdler = m * zIdler * 0.5;

        const dAI = r1 + rIdler;
        const dBI = r2 + rIdler;

        // Triangle intersection in (Y, Z) plane for idler center
        if (dAI + dBI > centerDist_m + 1e-5 && Math.abs(dAI - dBI) < centerDist_m) {
          const along = (dAI * dAI - dBI * dBI + centerDist_m * centerDist_m) / (2 * centerDist_m);
          const h = Math.sqrt(Math.max(0, dAI * dAI - along * along));
          const uy = dy / centerDist_m, uz = dz / centerDist_m;
          // Perpendicular in YZ plane
          const py = -uz, pz = uy;
          const iy = posA_m[1] + uy * along + py * h;
          const iz = posA_m[2] + uz * along + pz * h;
          const ix = (posA_m[0] + posB_m[0]) * 0.5;
          useIdler = true;
          finalDirB = dirA; // 1 idler reverses twice => same direction as driver!
          idler = {
            z: zIdler,
            pitchDiam_m: 2 * rIdler,
            pos_m: [ix, iy, iz],
            dir: -dirA
          };
        } else {
          // Fit exact direct-mesh teeth by adjusting module slightly if triangle infeasible
          finalZ1 = z1Solved;
          finalZ2 = z2Solved;
          finalDirB = -dirA;
        }
      } else {
        finalZ1 = z1Solved;
        finalZ2 = z2Solved;
        finalDirB = -dirA;
      }

      const d1_m = m * finalZ1;
      const d2_m = m * finalZ2;
      const actualRatio = finalZ2 / finalZ1;
      const eff = useIdler ? 0.96 : 0.985;
      const actualC = useIdler ? centerDist_m : (d1_m + d2_m) * 0.5;
      const cdError_m = Math.abs(centerDist_m - actualC);

      return {
        valid: true,
        driveType: "gear",
        module_m: m,
        z1: finalZ1,
        z2: finalZ2,
        d1_m,
        d2_m,
        centerDist_m,
        cdError_m,
        actualRatio,
        dirA,
        dirB: finalDirB,
        efficiency: eff,
        useIdler,
        idler,
        summary: useIdler
          ? `GEAR+IDLER m=${(m*1e3).toFixed(2)}mm | Z1=${finalZ1} → Zi=${idler.z} → Z2=${finalZ2} | Ratio ${actualRatio.toFixed(3)}:1 | Dir ${dirA > 0 ? "CCW" : "CW"}→${finalDirB > 0 ? "CCW" : "CW"}`
          : `DIRECT GEAR m=${(m*1e3).toFixed(2)}mm | Z1=${finalZ1} → Z2=${finalZ2} | Ratio ${actualRatio.toFixed(3)}:1 | ΔC=${(cdError_m*1e3).toFixed(2)}mm`
      };
    }

    // --- CASE 2: TIMING BELT OR ROLLER CHAIN SOLVER ---
    const pitch_m = clamp(pitchOrMod_m, 0.003, 0.020); // e.g., 8mm HTD belt or 9.525mm #35 chain
    const d1_m = driveType === "chain"
      ? pitch_m / Math.sin(Math.PI / z1)
      : (pitch_m * z1) / Math.PI;
    const d2_m = driveType === "chain"
      ? pitch_m / Math.sin(Math.PI / z2)
      : (pitch_m * z2) / Math.PI;

    const r1 = d1_m * 0.5, r2 = d2_m * 0.5;
    if (r1 + r2 >= centerDist_m - 0.003) {
      return {
        valid: false,
        driveType,
        reason: `Sprockets/pulleys collide! R1+R2=${((r1+r2)*1e3).toFixed(1)}mm >= CenterDist=${(centerDist_m*1e3).toFixed(1)}mm. Reduce teeth or pitch.`
      };
    }

    // Exact open-drive belt/chain pitch length L
    const diffR = Math.abs(r2 - r1);
    const beta = Math.asin(clamp(diffR / centerDist_m, 0, 0.99));
    const L_exact_m = 2 * centerDist_m * Math.cos(beta) + Math.PI * (r1 + r2) + 2 * beta * diffR;
    const exactElements = L_exact_m / pitch_m;
    const elemCount = Math.ceil(exactElements); // integer belt teeth or chain links
    const L_actual_m = elemCount * pitch_m;
    const slack_m = L_actual_m - L_exact_m;

    const wrapSmall_rad = Math.PI - 2 * beta;
    const wrapLarge_rad = Math.PI + 2 * beta;
    const actualRatio = z2 / z1;

    // Open belt/chain preserves rotation direction; reverse requires backside idler (flagged)
    const dirB = desiredDirMode === "reverse" ? -dirA : dirA;
    const needsBacksideIdler = desiredDirMode === "reverse";
    const eff = driveType === "chain" ? 0.975 : 0.96;

    return {
      valid: true,
      driveType,
      pitch_m,
      z1,
      z2,
      d1_m,
      d2_m,
      centerDist_m,
      actualRatio,
      length_m: L_actual_m,
      elementCount: elemCount,
      slack_m,
      wrapSmall_deg: (wrapSmall_rad * 180) / Math.PI,
      wrapLarge_deg: (wrapLarge_rad * 180) / Math.PI,
      dirA,
      dirB,
      needsBacksideIdler,
      efficiency: eff,
      summary: `${driveType.toUpperCase()} p=${(pitch_m*1e3).toFixed(2)}mm | Z1=${z1} → Z2=${z2} | ${elemCount} ${driveType === "chain" ? "links" : "teeth"} (L=${(L_actual_m*1e3).toFixed(1)}mm) | Ratio ${actualRatio.toFixed(3)}:1`
    };
  }

  /**
   * Propagate angular velocity (rad/s), torque (N·m), and pitch-line tension (N)
   * across a solved drive link. Pure SI.
   */
  static stepKinematics(solved, omegaA_rad_s, torqueA_Nm, inertiaB_kg_m2 = 0.004) {
    if (!solved || !solved.valid) return { omegaB_rad_s: 0, torqueB_Nm: 0, tension_N: 0, pitchVel_m_s: 0 };
    const sign = solved.dirB * solved.dirA; // +1 same, -1 reverse
    const omegaB_rad_s = (omegaA_rad_s / solved.actualRatio) * sign;
    const torqueB_Nm = torqueA_Nm * solved.actualRatio * solved.efficiency;
    const r1 = Math.max(0.005, solved.d1_m * 0.5);
    const pitchVel_m_s = Math.abs(omegaA_rad_s) * r1;
    const tension_N = Math.abs(torqueA_Nm) / r1;
    const kineticEnergyB_J = 0.5 * inertiaB_kg_m2 * omegaB_rad_s * omegaB_rad_s;
    return { omegaB_rad_s, torqueB_Nm, tension_N, pitchVel_m_s, kineticEnergyB_J };
  }
}
