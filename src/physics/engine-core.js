// src/physics/engine-core.js — UNIVERSAL ENGINE CORE: STUB ONLY.
// ENGINE-CORE INTERFACE (Twin, TWIN-INPUT-HM-ENGINE-CORE-JS-2026-12-09.md):
// - The block core's input packet is (rpm, load_pct, combustion_peak_bar,
//   coolant_inlet_C, oil_temp_C, ambient_C); combustion_peak_bar is an INPUT.
//   The engine core plugs in via the existing pushInput / postMessage JSON
//   bridge. The engine core must supply at minimum rpm, load, p_max (and
//   later p(theta), torque, IMEP, gas temperatures). The packet SHAPE is
//   already there; the Twin defines the VALUES, not the shape.
// - PARITY RULE (standing): the JS engine core is seeded from the SIL plant
//   (JS, 0D) but the Twin Py core stays the source of truth; trusted only
//   when it proves parity (same config -> same p(theta)/torque/IMEP within
//   Twin tolerances). No parity, no trust.
// - SCOPE: prove the full loop on the 1-cyl first, then expand to universal.
//   The 1-cyl flow guardrail stands: nothing here breaks the Twin's 1-cyl
//   sweep (121/0/3).
// - Twin-owned vs block-owned: the Twin owns bore/stroke/CR, valve/cam
//   timing, Wiebe sets, fuel systems, gas exchange, pressure/torque physics.
//   The block project owns casting geometry. A value lives in exactly one place.
// - Do NOT invent engine-core config values now: the Twin will supply
//   HMTECH-1CYL engine-core values (bore/stroke/CR, rod, valve timing,
//   Wiebe sets, fuel systems, graded) on request when the engine core lands.
//   The stub stays a stub until then. NO fake cycle numbers anywhere.
// - NO-PARAMETERS RULE (Han, 2026-12-09, binding): when this core is
//   implemented it holds NO parameters either — only global maths. Values
//   arrive via context (config + params + the physics world), never as
//   literals inside the core.

export const ENGINE_CORE_STATUS = "STUB — NOT_IMPLEMENTED";

function notImplemented(method) {
  return new Error(
    `NOT_IMPLEMENTED: HMEngineCore.${method} — the universal engine core is a stub. ` +
    "Twin supplies bore/stroke/CR, rod, valve timing, Wiebe sets, fuel systems (graded) before this lands. " +
    "No cycle numbers are invented here."
  );
}

export class HMEngineCore {
  constructor(config = null) {
    this.config = config; // Twin-owned engine config, when supplied — null until then
    this.status = ENGINE_CORE_STATUS;
    this.crankAngleRad = 0; // master clock; advanced only by a real step() implementation
  }

  // Advance the crank by dt_s at the current rpm and return the new state.
  // Returns { crankAngleRad, pressureBar, torqueNm, imepBar } once implemented.
  step(dt_s) { throw notImplemented("step"); }

  // Cylinder pressure p(theta) in bar at crank angle theta (rad, 0 = TDC firing).
  pressureAtTheta(thetaRad) { throw notImplemented("pressureAtTheta"); }

  // Instantaneous crankshaft torque in N·m at the current crank angle.
  torqueNm() { throw notImplemented("torqueNm"); }

  // Indicated mean effective pressure in bar for the last completed cycle.
  imepBar() { throw notImplemented("imepBar"); }
}

export function createEngineCore(config = null) {
  return new HMEngineCore(config);
}
