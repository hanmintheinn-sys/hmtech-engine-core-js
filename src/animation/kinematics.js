// src/animation/kinematics.js — CRANK-ANGLE KINEMATICS SHELL (GREENFIELD).
// ANIMATION PHYSICS CORE IS GREENFIELD, NOT A REFACTOR.
// First-hand check of the basis (2026-12-09): `theta` / `crankAngle` /
// `crank_angle` count = 0; there is NO piston-motion code, NO cam/valve
// motion anywhere. The render loop only calls physicsCore.step(dt) (block
// core) + orbit + render. So there is nothing to extract: this module is a
// shell driven ONLY by core output (crank angle, p(theta), torque). With the
// engine core still a STUB it must NOT fake physics to fill the gap — no
// invented cycle numbers, no placeholder motion pretending to be computed.
//
// KINEMATICS SPEC (Twin, verified first-hand, phone-checked in the 40-GLB
// scene) for when the engine core lands:
// - Crank angle is the master clock; piston/valve motion follows Twin
//   kinematics exactly — cam = crank/2, piston positions exact at 5 crank
//   angles.
// - NO keyframes, easing, smoothing or interpolation between computed points:
//   parts are positioned from the computed value at each crank angle.
// - Smoke behaviour from Twin values: diesel smoke, gasoline no-smoke.
// - Scope: prove the full loop on the 1-cyl first, then expand to universal.
// The 3D Models & Animation chat offers to own this kinematics spec and
// verify Twin kinematics for the 3D track when those tracks are reached
// (recorded as a follow-up in REFACTOR-REPORT.md; not acted on now).

export const KINEMATICS_STATUS = "GREENFIELD — awaiting engine core";

// The one pure relation the Twin has stated: cam angle = crank angle / 2
// (verified first-hand in the 40-GLB scene: cam = crank/2 at 5 crank angles).
// This is a definition, not computed physics — safe to expose now.
export function camAngleRad(crankAngleRad) {
  return crankAngleRad / 2;
}

// Piston position needs Twin-owned values not yet supplied (rod length,
// crank radius is stroke/2 — stroke is Twin-owned; rod is Twin-owned).
// Throws until the Twin supplies the 1CYL engine-core values.
export function pistonPositionMm(_crankAngleRad, _engineConfig = null) {
  throw new Error(
    "NOT_IMPLEMENTED: pistonPositionMm — needs Twin engine-core values " +
    "(rod length et al.). The Twin supplies HMTECH-1CYL engine-core values " +
    "(bore/stroke/CR, rod, valve timing, Wiebe sets, fuel systems, graded) " +
    "on request when the engine core lands. No placeholder motion is computed."
  );
}

// Valve lift needs Twin-owned valve/cam timing — same gate as the piston.
export function valveLiftMm(_crankAngleRad, _engineConfig = null) {
  throw new Error(
    "NOT_IMPLEMENTED: valveLiftMm — needs Twin valve/cam timing. See pistonPositionMm."
  );
}

// Smoke class from the Twin rule: diesel smoke, gasoline no-smoke.
// Pure stated mapping, no invented numbers.
export function smokeClassForFuel(fuelSystem) {
  if (fuelSystem === "diesel") return "smoke";
  if (fuelSystem === "gasoline") return "no-smoke";
  return "unknown";
}

// Crank-driven placement entry point. Awaits the engine core: until
// HMEngineCore.step() exists, there is no crank angle to drive from and
// this must not be called to animate parts.
export function placeCrankDrivenParts(_state) {
  throw new Error(
    "NOT_IMPLEMENTED: placeCrankDrivenParts — the engine core is a STUB; " +
    "there is no crank angle / p(theta) / torque to drive parts from yet."
  );
}
