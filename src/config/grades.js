// src/config/grades.js — evidence grade per value (VERIFIED / SINGLE-SOURCE / EST / GAP).
// Grades follow the library discipline: VERIFIED only where the Twin checked
// first-hand (TWIN-INPUT-HM-ENGINE-CORE-JS-2026-12-09.md, md5 48dc9e27);
// SINGLE-SOURCE where the basis HTML is the only source; EST where a fitted
// empirical constant is carried; GAP where the Twin holds no leaf and the
// value is block-CAD owned (this project's own domain).

export const HMTECH_1CYL_GRADES = Object.freeze({
  VERIFIED: [
    // Twin-checked first-hand (TWIN-INPUT 2026-12-09):
    "bore", "stroke", "layout", "cylCount", "bankAngleDeg", "inBlockCam",
    "material", // F1: cast_iron_gg25 (Twin-corrected from basis alu_a356_t6)
    "balancerMode" // F2: "single" (Twin-corrected from basis "na")
  ],
  // Twin GAP — BLOCK-CAD values (this project's own domain), NEVER cited as Twin values.
  // deckHeight 166.0 implies compH 33.0 (rod 102 + crank R31 + compH); Twin compH is GAP
  // (Factory default 34.0 gives 167) — the Twin must DERIVE compH.
  // mainBore 40.0 is plausible (35 mm journal + ~2.5 mm shells each side) but the Twin
  // holds no block main-bore leaf.
  GAP: [
    "deckHeight", "mainBore", "boreSpacing", "skirtDepth", "wallThick",
    "jacketGap", "linerThick", "camY", "camZ", "camBoreD",
    "oilMainY", "oilMainZ", "oilMainD", "waterInletD", "freezePlugD",
    "jacketDepthPct", "headBoltsPerCyl", "mainBoltStyle", "deckStyle", "oilSquirters"
  ]
});

export const OTHER_PRESET_GRADES = Object.freeze({
  grade: "SINGLE-SOURCE",
  note: "1KD-FTV, TD42T, LS3 V8, 3.5L 60deg V6, EJ20 boxer: basis HTML preset only; no independent OEM source cited in this repo. Copy exact; verify against OEM data before citing as verified."
});

export const MATERIAL_GRADES = Object.freeze({
  grade: "SINGLE-SOURCE",
  note: "All 5 alloys: basis material table only; no independent source cited in this repo."
});

// EST: fitted/empirical constants carried from the Phase 1 file (block core + animation).
// The old-basis values (3.6/1.15 oil, 1.95 pressure, Hagen-Poiseuille rear
// drop, heat rejection, deck temps, Reynolds) are DELETED in Phase 1 —
// the lines below are the Phase 1 formulas, not the old ones.
export const EMPIRICAL_CONSTANTS = Object.freeze([
  { where: "block-core oil flow", value: "3.5 + cylCount*1.1 L/min per 1000 rpm", grade: "EST" },
  { where: "block-core oil pressure", value: "(rpm/900)*1.9 * (mu/0.010)^0.45; rear = front - oilQ*0.012; cap 5.2 bar", grade: "EST" },
  { where: "block-core coolant flow", value: "(rpm/1000)*(12 + cylCount*3.5) L/min", grade: "EST" },
  { where: "block-core coolant leak", value: "wet liner + seals off: press*2.8*cyl L/min", grade: "EST" },
  { where: "block-core liner temp", value: "coolant + 22 + (peak/200)*48; bore exp: bore*CTE*(linerT - ambient)", grade: "EST" },
  { where: "block-core web stress", value: "x1.65; boltFactor 0.76 / 0.90 / 1.15; rib 0.82/1.08; wall max(0.72, 10/wall); cap penalty 1.85", grade: "EST" },
  { where: "block-core hoop stress", value: "Lamé p*kLame*deckMult (1.38/1.15/0.92); SF = yield / max(hoop*0.65, web+thermal)", grade: "EST" },
  { where: "block-core Vogel viscosity", value: "0.0038 * exp(920/(T+95) - 920/190) (5W-30 fit)", grade: "EST" },
  { where: "mounts", value: "rubber 420/18, poly 1200/32, solid 4500/65 N/mm; one-mount tilt 0.34 rad", grade: "EST" },
  { where: "drill solver", value: "edge 1.15x, bore 3.5 mm, jacket 1.5 mm, oil 2.5 mm; pitch 2.2x", grade: "EST" },
  { where: "animation flow speed", value: "oil /24.0, water /55.0; advance 0.42 / 0.36 per dt", grade: "EST" },
  { where: "animation vibration", value: "freq (rpm/60)*(cyl*0.5)*0.25; amp (pmax/200)*0.38", grade: "EST" },
  { where: "animation thermal exaggeration", value: "scale 1 + boreExp*1e-6 * exagg * 2.5", grade: "EST" }
]);
