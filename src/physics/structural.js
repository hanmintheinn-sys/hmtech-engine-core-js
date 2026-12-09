// src/physics/structural.js — stress / damage / crash / fracture / repair (Part 2).
// Pure port of the Phase 1 stepPhysicsWorld §3 block
// (hm_block_foundation_phase1_0_ohkp.html lines 2176-2226), the crash
// trigger (lines 1957-1977), the repair (lines 1979-2001) and the
// overboost button (lines 2827-2832). No THREE, no DOM, no parameters of
// its own: every tunable arrives in `params` — the whole
// BLOCK_PHYSICS_PARAMS.phase1 object (structural leaves under
// params.structural, liner-temp leaves under params.fluids), EST. No
// randomness: the Phase 1 crash kicks unbolted caps with random
// velocities — this module only unbolts them (boltedCaps = 0); the 3D
// kick stays a UI-layer effect.

// Lamé hoop stress + main-web stress + thermal expansion + safety factor
// (Phase 1 lines 2176-2201). All inputs are plain numbers.
// boltedCaps / expectedCaps set the cap penalty (1.85 while a main cap
// is unbolted, else 1.0).
export function computeStructural({
  bore_mm, linerThick_mm, wallThick_mm, webThick_mm, mainBore_mm,
  deckStyle, sideRibs, mainBoltStyle, linerType,
  yield_MPa, cte_ppm, peak_press_bar, coolant_temp_C, ambient_C,
  boltedCaps, expectedCaps, params
}) {
  const S = params.structural, F = params.fluids;
  const rIn = bore_mm / 2;
  const rOut = rIn + linerThick_mm + (linerType === "dry_sleeve" ? S.liner_dry_extra_mm : 0);
  const pMPa = peak_press_bar * 0.1; // 10 bar = 1 MPa
  // Thick-wall Lamé hoop stress on liner/bore.
  const kLame = (rOut * rOut + rIn * rIn) / Math.max(1, rOut * rOut - rIn * rIn);
  const deckMult = deckStyle === "open_deck" ? S.deck_mult_open
    : (deckStyle === "semi_closed" ? S.deck_mult_semi : S.deck_mult_closed);
  const hoopStress_MPa = pMPa * kLame * deckMult;
  // Main bearing web tensile stress from peak combustion force.
  const peakForce_N = (peak_press_bar * 1e5) * Math.PI * (bore_mm * 0.0005) ** 2;
  const capPenalty = boltedCaps < expectedCaps ? S.cap_unbolted_penalty : 1.0;
  const boltMult = mainBoltStyle === "6bolt_cross" ? S.bolt_factor_6bolt
    : (mainBoltStyle === "4bolt" ? S.bolt_factor_4bolt : S.bolt_factor_2bolt);
  const ribMult = sideRibs ? S.rib_factor_on : S.rib_factor_off;
  const wallMult = Math.max(S.wall_factor_floor, S.wall_factor_ref_mm / Math.max(S.wall_factor_min_mm, wallThick_mm));
  const webArea_mm2 = Math.max(S.web_area_min_mm2, webThick_mm * (mainBore_mm * S.web_bore_factor) * 2);
  const webStress_MPa = (peakForce_N / webArea_mm2) * S.web_stress_factor * boltMult * ribMult * wallMult * capPenalty;
  // Thermal expansion (CTE) — liner-temp leaves live in params.fluids.
  const linerTemp_C = coolant_temp_C + F.liner_temp_base_C
    + (peak_press_bar / F.liner_temp_peak_ref_bar) * F.liner_temp_peak_scale;
  const boreExp_um = bore_mm * (cte_ppm * 1e-6) * (linerTemp_C - ambient_C) * 1000;
  const thermalStress_MPa = Math.abs(cte_ppm - S.thermal_cte_ref) * S.thermal_factor
    * Math.max(0, linerTemp_C - S.thermal_temp_ref_C);
  const maxStress_MPa = Math.max(hoopStress_MPa * S.hoop_sf_weight, webStress_MPa + thermalStress_MPa);
  const safetyFactor = yield_MPa / Math.max(1, maxStress_MPa);
  return {
    kLame,
    peakForce_N,
    peakForce_kN: peakForce_N / 1000,
    webArea_mm2,
    webStress_MPa,
    hoopStress_MPa,
    deckMult,
    boltMult,
    ribMult,
    wallMult,
    capPenalty,
    linerTemp_C,
    boreExp_um,
    thermalStress_MPa,
    maxStress_MPa,
    safetyFactor
  };
}

// Fresh damage state (Phase 1 structState damage fields).
export function createStructuralState() {
  return { damagePct: 0, status: "NOMINAL", crashed: false, crashReason: "" };
}

// Mark the structure crashed (Phase 1 triggerStructuralCrash, minus the
// DOM + the random cap kick). Unbolts every main cap in the mount state
// (boltedCaps = 0) so the next step's web stress carries the penalty.
export function triggerStructuralCrash(state, reason, mountState = null) {
  if (state.crashed) return state;
  state.crashed = true;
  state.status = "CRASHED";
  state.crashReason = reason;
  if (mountState) mountState.boltedCaps = 0;
  return state;
}

// Damage accumulation + crash trigger (Phase 1 lines 2204-2226). Call once
// per step with the fresh SF. Returns true when this step crashed.
export function stepDamage(state, {
  safetyFactor, maxStress_MPa, rpm, dt,
  alloyName, yield_MPa, boltedCaps, expectedCaps, params, mountState = null
}) {
  const S = params.structural;
  if (state.crashed || rpm <= S.damage_rpm_min) return false;
  if (safetyFactor < S.threshold_severe) {
    state.damagePct = Math.min(S.damage_pct_crash, state.damagePct + dt * S.damage_rate_high_per_s);
    if (state.damagePct >= S.damage_pct_crash || safetyFactor < S.threshold_crash) {
      triggerStructuralCrash(state,
        `${alloyName} failed! Stress ${maxStress_MPa.toFixed(0)} MPa > Yield ${yield_MPa} MPa (SF=${safetyFactor.toFixed(2)}). ` +
        (boltedCaps < expectedCaps
          ? "Missing main cap bolts caused web shear!"
          : "Wall/Web too thin or alloy too weak for firing pressure."),
        mountState);
      return true;
    }
  } else if (safetyFactor < S.threshold_cracking) {
    state.damagePct = Math.min(S.damage_pct_crack_cap, state.damagePct + dt * S.damage_rate_low_per_s);
    state.status = "CRACKING";
  } else if (safetyFactor < S.threshold_high_stress) {
    state.status = "HIGH STRESS";
  } else {
    state.status = state.damagePct > S.damaged_above_pct ? "DAMAGED" : "NOMINAL";
  }
  return false;
}

// Fracture-crack count / colour (Phase 1 rebuildFractureCracks, lines
// 1921-1946, geometry-free half: the THREE.Line building stays in the UI
// layer). severity01 is damagePct / 100.
export function fractureCrackCount(severity01, params) {
  if (severity01 <= 0) return 0;
  return Math.ceil(severity01 * params.structural.fracture_lines_max);
}

export function fractureCrackColor(severity01, params) {
  return severity01 > params.structural.fracture_color_threshold ? "red" : "amber";
}

// Overboost test input patch (Phase 1 lines 2827-2832): rpm 5400,
// peak 235 bar. Returns the patch; the caller merges it into the input.
export function applyOverboost(params) {
  return { rpm: params.structural.overboost_rpm, peak_press_bar: params.structural.overboost_peak_bar };
}

// Repair + reset (Phase 1 repairAndResetStructure, lines 1979-2001, minus
// DOM). Resets damage/crash, clamps a peak above 130 bar back to 95,
// re-seats the body at the nominal crank height and re-bolts mounts +
// caps from the block meta. `input` is the core's live input object and
// is mutated (peak clamp); returns the new peak pressure.
export function repairStructure(state, { input, mountState, blockMeta, params }) {
  const S = params.structural;
  state.damagePct = 0;
  state.crashed = false;
  state.status = "NOMINAL";
  state.crashReason = "";
  if (input.peak_press_bar > S.repair_peak_clamp_bar) {
    input.peak_press_bar = S.repair_peak_reset_bar;
  }
  if (mountState && blockMeta) {
    const body = mountState.body;
    body.position.x = 0; body.position.y = blockMeta.nominalCrankY; body.position.z = 0;
    body.rotation.x = 0; body.rotation.y = 0; body.rotation.z = 0;
    body.vel.x = 0; body.vel.y = 0; body.vel.z = 0;
    body.rotVel.x = 0; body.rotVel.y = 0; body.rotVel.z = 0;
    body.grounded = false;
    mountState.boltedMounts = blockMeta.mountSockets.map((s) => ({ side: s.localPos.z < 0 ? -1 : 1, z: s.localPos.z }));
    mountState.boltedCaps = blockMeta.capSockets.length;
    mountState.hasSeatedWetLiner = true;
  }
  return input.peak_press_bar;
}
