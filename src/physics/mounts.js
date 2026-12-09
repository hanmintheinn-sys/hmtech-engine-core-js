// src/physics/mounts.js — LIVE MOUNT spring-damper physics (Part 2).
// Pure port of the Phase 1 stepPhysicsWorld mount section
// (hm_block_foundation_phase1_0_ohkp.html lines 2024-2096) + the static
// mount-tilt moment from the deleted mount-tilt.js (same maths, new home).
// No THREE, no DOM, no parameters of its own: every tunable arrives in
// `params` (BLOCK_PHYSICS_PARAMS.phase1.mounts, EST) and every ambient
// (gravity, air density) arrives as an argument from the world. The body
// is a plain object { position, rotation, vel, rotVel, localBottomY,
// grounded, dragging } — the caller owns the mesh; this module only
// integrates the numbers.
//
// Mount model (Phase 1 verbatim): two bolted mounts share the block
// weight by CG offset along the mount span; each deflects f/k; the body
// approaches the deflected height + roll on a spring-damper; one mount
// sags and tilts toward the unsupported side (±0.34 rad); zero mounts
// free-falls under gravity with air drag and a 0.22-restitution thud.

import { clamp } from "../utils.js";

// Mount spec for a fitted type ("rubber" | "poly" | "solid").
// Throws on an unknown type — a bad mount type is a config error, never
// a silent fallback to rubber.
export function mountSpecFor(mountType, params) {
  const spec = params?.[mountType];
  if (!spec || typeof spec.k_Nmm !== "number") throw new Error(`Unknown mount type: ${mountType}`);
  return spec;
}

// The mount types a params set actually defines (specs carry k_Nmm;
// the spring/drag/tilt leaves do not).
export function validMountTypes(params) {
  return Object.keys(params ?? {}).filter((k) => typeof params[k]?.k_Nmm === "number");
}

// Return a world object with a different fitted mount type. The world is
// frozen, so this returns a new object; the preset (STANDARD / AUNGPAN)
// and every ambient survive the change.
export function withMountType(world, mountType, params) {
  mountSpecFor(mountType, params);
  return { ...world, mountType };
}

// Static two-mount load split from real weight + CG offset (Phase 1
// lines 2044-2052, no body integration). massKg: attached mass (block +
// bolted caps/liners the caller knows about); cgZmm: CG offset along
// the mount span (mm, + toward the R mount); spanZmm: mount span (mm).
export function computeMountLoads({ massKg, cgZmm, spanZmm, mountType, gravity_m_s2, params }) {
  const spec = mountSpecFor(mountType, params);
  const spanZ = spanZmm || params.mount_span_fallback_mm;
  const fracR = clamp(params.mount_frac_center + cgZmm / spanZ, params.mount_frac_min, params.mount_frac_max);
  const totalWeightN = massKg * gravity_m_s2;
  const fR_N = totalWeightN * fracR;
  const fL_N = totalWeightN * (1 - fracR);
  const deflL_mm = fL_N / spec.k_Nmm;
  const deflR_mm = fR_N / spec.k_Nmm;
  return {
    mount_type: mountType,
    total_weight_N: totalWeightN,
    fracR,
    mountFL_N: fL_N,
    mountFR_N: fR_N,
    deflL_mm,
    deflR_mm,
    deflection_mm: (deflL_mm + deflR_mm) / 2
  };
}

// Fresh live body at the nominal crank height (floor frame: crank at
// nominalCrankY above floorY). localBottomY is the block's lowest point
// relative to the crank (negative); the caller measures it from the real
// bbox (main.js) — for the default config it is -skirtDepth (-62 mm).
export function createMountBody({ nominalCrankY, localBottomY }) {
  return {
    position: { x: 0, y: nominalCrankY, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    rotVel: { x: 0, y: 0, z: 0 },
    localBottomY,
    grounded: false,
    dragging: false
  };
}

// One live-mount step (Phase 1 lines 2036-2096). Mutates `body` in place
// and returns the mount readout for the output packet. boltedMounts:
// [{ side: -1 | 1, z }] — the mounts still bolted (0, 1 or 2). While the
// body is being dragged the step is skipped (Phase 1: `if (!blk.dragging)`).
export function stepMountBody({
  body, boltedMounts, mountType, massKg, cgZmm, spanZmm, nominalCrankY,
  floorY, gravity_m_s2, rhoAir, rpm, peak_press_bar, cylCount, crashed,
  dt, nowMs, params
}) {
  const spec = mountSpecFor(mountType, params);
  const minBlockY = floorY - body.localBottomY;
  const out = { mount_type: mountType, bolted_mounts: boltedMounts.length, grounded: body.grounded };
  if (body.dragging) return { ...out, mountFL_N: 0, mountFR_N: 0, deflL_mm: null, deflR_mm: null, deflection_mm: 0 };
  if (boltedMounts.length >= 2) {
    const loads = computeMountLoads({ massKg, cgZmm, spanZmm, mountType, gravity_m_s2, params });
    const spanZ = spanZmm || params.mount_span_fallback_mm;
    const targetY = nominalCrankY - (loads.deflL_mm + loads.deflR_mm) / 2;
    const targetRollX = Math.atan2(loads.deflL_mm - loads.deflR_mm, spanZ);
    // Firing torque-reaction vibration (Phase 1 lines 2054-2056).
    const torquePulse = (rpm > params.torque_pulse_rpm_min && !crashed)
      ? Math.sin(nowMs * 0.001 * (rpm / 60) * Math.max(1, cylCount) * params.torque_pulse_pi)
        * (peak_press_bar / params.torque_pulse_peak_ref_bar)
        * (params.torque_pulse_ref_k_Nmm / spec.k_Nmm) * params.torque_pulse_factor
      : 0;
    const ay = (targetY - body.position.y) * params.spring_rate - body.vel.y * params.spring_damping;
    body.vel.y += ay * dt;
    body.position.y += body.vel.y * dt;
    body.rotation.x += ((targetRollX + torquePulse) - body.rotation.x) * Math.min(1, dt * params.roll_approach_rate);
    body.rotation.z *= (1 - Math.min(1, dt * params.roll_decay_rate));
    body.grounded = false;
    return {
      ...out, mountFL_N: loads.mountFL_N, mountFR_N: loads.mountFR_N,
      deflL_mm: loads.deflL_mm, deflR_mm: loads.deflR_mm,
      deflection_mm: loads.deflection_mm, grounded: false
    };
  }
  if (boltedMounts.length === 1) {
    const supported = boltedMounts[0];
    const totalWeightN = massKg * gravity_m_s2;
    const tiltTarget = supported.side < 0 ? -params.one_mount_tilt_rad : params.one_mount_tilt_rad;
    const sagY = nominalCrankY - params.one_mount_sag_mm;
    const tgtY = Math.max(minBlockY, sagY);
    body.vel.y += ((tgtY - body.position.y) * params.one_mount_spring_rate - body.vel.y * params.one_mount_damping) * dt;
    body.position.y = Math.max(minBlockY, body.position.y + body.vel.y * dt);
    body.rotation.x += (tiltTarget - body.rotation.x) * Math.min(1, dt * params.one_mount_roll_rate);
    body.grounded = body.position.y <= minBlockY + params.floor_rest_tol_mm;
    return {
      ...out,
      mountFL_N: supported.side < 0 ? totalWeightN : 0,
      mountFR_N: supported.side > 0 ? totalWeightN : 0,
      deflL_mm: null, deflR_mm: null, deflection_mm: null,
      grounded: body.grounded
    };
  }
  // Zero mounts bolted: free fall under gravity, air drag, thud bounce.
  const g_mm = gravity_m_s2 * 1000;
  const drag = 1 - Math.min(params.air_drag_max, rhoAir * params.air_drag_factor * dt);
  body.vel.y -= g_mm * dt;
  body.vel.x *= drag; body.vel.y *= drag; body.vel.z *= drag;
  body.position.x += body.vel.x * dt;
  body.position.y += body.vel.y * dt;
  body.position.z += body.vel.z * dt;
  if (body.position.y <= minBlockY) {
    body.position.y = minBlockY;
    if (body.vel.y < -params.fall_vel_threshold_mm_s) body.vel.y = -body.vel.y * params.bounce_block;
    else body.vel.y = 0;
    body.vel.x *= params.fall_vel_damp; body.vel.z *= params.fall_vel_damp;
    body.grounded = true;
  } else {
    body.grounded = false;
  }
  const targetRoll = clamp(cgZmm * params.fall_roll_factor, -params.fall_roll_max_rad, params.fall_roll_max_rad);
  body.rotation.x += (targetRoll - body.rotation.x) * Math.min(1, dt * params.fall_roll_rate);
  return {
    ...out, mountFL_N: 0, mountFR_N: 0,
    deflL_mm: null, deflR_mm: null, deflection_mm: null,
    grounded: body.grounded
  };
}

// --- Part 4: snapshot / restore the mount state (undoable Clear) ---
// Plain data (body pose/velocities, bolted mounts/caps, seated liner)
// deep-cloned, so restoring puts the mount state back exactly.
export function snapshotMountState(mountState) {
  if (!mountState) return null;
  return JSON.parse(JSON.stringify(mountState));
}

export function restoreMountState(mountState, snap) {
  if (!mountState || !snap) return mountState;
  const fresh = JSON.parse(JSON.stringify(snap));
  for (const k of Object.keys(mountState)) delete mountState[k];
  Object.assign(mountState, fresh);
  return mountState;
}

// Static gravity moment about the mount axis (carried over from the
// deleted mount-tilt.js, same maths). mountA/mountB: the two fitted mount
// pad positions (mm). cg: [x, y, z] mm. Returns the moment (N·m), the CG
// offset from the axis line (mm), and which side is heavy ("-X" | "+X" |
// "0" | null). The tilt ANGLE is not here — the live step above computes
// it from the mount stiffness.
export function computeMountTilt({ mass_kg, cg_mm, mountA_mm, mountB_mm, gravity_m_s2 }) {
  const A = mountA_mm, B = mountB_mm;
  const axis = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
  const axisLen = Math.hypot(axis[0], axis[1], axis[2]);
  if (axisLen < 1e-9) return null;
  const u = axis.map((v) => v / axisLen);
  const r = [cg_mm[0] - A[0], cg_mm[1] - A[1], cg_mm[2] - A[2]];
  const F = [0, -mass_kg * gravity_m_s2, 0]; // gravity, -Y, in N
  // M = r × F; moment about the axis = M · u (N·mm -> N·m).
  const M = [
    r[1] * F[2] - r[2] * F[1],
    r[2] * F[0] - r[0] * F[2],
    r[0] * F[1] - r[1] * F[0]
  ];
  const moment_Nm = (M[0] * u[0] + M[1] * u[1] + M[2] * u[2]) / 1000;
  // Perpendicular CG offset from the axis line (mm).
  const along = r[0] * u[0] + r[1] * u[1] + r[2] * u[2];
  const perp = [r[0] - along * u[0], r[1] - along * u[1], r[2] - along * u[2]];
  const cgOffsetMm = Math.hypot(perp[0], perp[1], perp[2]);
  // Heavy side: the sign of the moment about the axis. For the builder's
  // mounts the axis runs along Z; the roll plane is XY, so the heavy side
  // is the X side the CG sits on: moment +Mz dips -X, -Mz dips +X.
  const axisIsZ = Math.abs(u[2]) > 0.999;
  let heavySide = null;
  if (axisIsZ) {
    const dx = cg_mm[0] - A[0];
    heavySide = dx < 0 ? "-X" : dx > 0 ? "+X" : "0";
  }
  return {
    moment_Nm: Number(moment_Nm.toFixed(2)),
    cgOffsetMm: Number(cgOffsetMm.toFixed(1)),
    axisIsZ,
    heavySide, // "-X" | "+X" | "0" | null (non-Z axis)
    axisPointMm: A,
    axisDir: u
  };
}
