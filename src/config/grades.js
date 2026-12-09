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

// EST: fitted/empirical constants carried unchanged from the basis (block core + animation).
export const EMPIRICAL_CONSTANTS = Object.freeze([
  { where: "block-core oil flow", value: "3.6 + cylCount*1.15 L/min per 1000 rpm; squirters x1.18", grade: "EST" },
  { where: "block-core oil pressure", value: "(rpm/900)*1.95 * (mu/0.010)^0.45; rear drop x4.5; cap 5.2 bar", grade: "EST" },
  { where: "block-core coolant flow", value: "(rpm/1000)*(12.0 + cylCount*3.8) L/min", grade: "EST" },
  { where: "block-core heat rejection", value: "28.0 kW scale; split 0.25 + 0.75*load", grade: "EST" },
  { where: "block-core liner/deck temp", value: "qFlux*wallRth*0.42 + 18*load; deck +16*load (+6 closed / -4 open)", grade: "EST" },
  { where: "block-core web stress", value: "x1.45; boltFactor 0.76 / 0.88 / 1.05", grade: "EST" },
  { where: "block-core deck deflection", value: "x18", grade: "EST" },
  { where: "block-core Vogel viscosity", value: "0.0038 * exp(920/(T+95) - 920/190) (5W-30 fit)", grade: "EST" },
  { where: "animation flow speed", value: "oil /24.0, water /55.0; advance 0.42 / 0.36 per dt", grade: "EST" },
  { where: "animation vibration", value: "freq (rpm/60)*(cyl*0.5)*0.25; amp (pmax/200)*0.38", grade: "EST" },
  { where: "animation thermal exaggeration", value: "scale 1 + boreExp*1e-6 * exagg * 2.5", grade: "EST" }
]);
