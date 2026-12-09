// src/physics/parameters.js — ALL tunable parameters of the block physics
// core live HERE, never inside the cores (Han, 2026-12-09, binding rule):
// "Core တွေထဲမှာ parameters မရှိရဘူးနော် — Global maths ကလွဲရင် ဘာမှမရှိရ"
// (No parameters inside the cores — except global maths, nothing else.)
//
// The cores (block-core.js, engine-core.js) contain ONLY formulas built from
// global maths (Math.*, unit conversions, 0/1 guards, the Hagen-Poiseuille
// constant 128, Math.PI). Every tunable number below is handed to the core
// through setContext({ params }) by main.js; the core NEVER imports this
// file. Change a value here and the core's arithmetic follows it — the
// formulas themselves do not move.
//
// Grades (evidence_graded_data_collection): every value below is EST —
// a basis-fitted constant copied verbatim from the basis (hm_engine_block_
// foundation_17_4jli.html, md5 53582e1e), NOT a Twin value and NOT a
// measured value. Values are identical to the basis; only their home moved.
// The Twin defines engine physics values; these are the block model's own
// calibration and stay here until the Twin re-bases them.

export const BLOCK_PHYSICS_PARAMS = Object.freeze({
  // Default operating input packet — PHASE 1 simInput (lines 766-772).
  // Re-based in Part 2: load_pct is DELETED in Phase 1 (no load input);
  // peak renamed peak_press_bar; new coolant_press_bar. The old packet
  // (rpm 2200, load 65, peak 115, coolant 82, oil 95) is history — the
  // old core's 16-number parity set is void under the Phase 1 formulas.
  // ambient_C is NOT here: ambient comes from the physics world (see
  // src/environment/world.js) and main.js fills it into the packet.
  default_input: Object.freeze({
    rpm: 2200,
    peak_press_bar: 95,
    coolant_press_bar: 1.2,
    coolant_temp_C: 86,
    oil_temp_C: 94
  }),

  // Fallbacks used only when an input field is missing/blank.
  input_fallback: Object.freeze({
    peak_press_bar: 95,
    coolant_press_bar: 1.2,
    coolant_temp_C: 86,
    oil_temp_C: 95
  }),

  // Step size used when pushInput() is called without an explicit dt.
  step: Object.freeze({ default_dt_s: 0.016 }),

  // §1 Oil circuit hydraulics — EST (basis fitted).
  oil: Object.freeze({
    flow_min_Lmin: 0.1,          // floor on oil flow
    flow_base: 3.6,              // L/min per 1000 rpm, base
    flow_per_cyl: 1.15,          // L/min per 1000 rpm, per cylinder
    flow_squirter_factor: 1.18,  // multiplier when oil squirters are fitted
    press_rpm_ref: 900,          // rpm reference for the pressure law
    press_scale: 1.95,           // bar scale of the pressure law
    press_visc_ref_PaS: 0.010,   // viscosity reference for the pressure law
    press_visc_exp: 0.45,        // viscosity exponent of the pressure law
    press_min_bar: 0.8,          // pressure clamp, low
    press_max_bar: 5.2,          // pressure clamp, high
    press_idle_rpm: 50,          // below this rpm oil pressure reads 0
    rear_drop_factor: 4.5,       // gallery ΔP multiplier, front -> rear
    reynolds_mu_floor_PaS: 1e-4  // denominator floor for the Reynolds number
  }),

  // §2 Coolant circuit + heat rejection — EST (basis fitted).
  coolant: Object.freeze({
    flow_min_Lmin: 0.5,          // floor on coolant flow
    flow_base: 12.0,             // L/min per 1000 rpm, base
    flow_per_cyl: 3.8,           // L/min per 1000 rpm, per cylinder
    heat_scale_kW_per_L: 28.0,   // heat-rejection scale (kW per litre disp.)
    heat_min_kW: 0.5,            // floor on heat rejected
    heat_rpm_ref: 3000,          // rpm reference for the heat law
    heat_load_base: 0.25,        // heat-law intercept at zero load
    heat_load_slope: 0.75,       // heat-law slope with load
    dt_capacity_floor_W_per_K: 120 // denominator floor for coolant ΔT
  }),

  // §2b Liner/deck temperatures — EST (basis fitted).
  thermal: Object.freeze({
    liner_k_WmK: 48,             // liner steel conductivity (W/m·K)
    area_min_m2: 0.01,           // floor on liner area for heat flux
    liner_factor: 0.42,          // fitted liner-temperature factor
    liner_load_C: 18,            // liner temp rise per unit load (°C)
    deck_load_C: 16,             // deck temp rise per unit load (°C)
    deck_open_C: -4,             // open-deck deck-temp offset (°C)
    deck_closed_C: 6,            // closed/semi-closed deck-temp offset (°C)
    skirt_oil_w: 0.85,           // skirt temp weight on oil temp
    skirt_cool_w: 0.15,          // skirt temp weight on coolant temp
    ref_temp_C: 20.0             // reference temperature for expansion (°C)
  }),

  // §4 Structural web load + safety factor — EST (basis fitted).
  structural: Object.freeze({
    web_area_min_mm2: 200,       // floor on main-web area
    web_spacing_factor: 0.17,    // web-area factor on bore spacing
    web_bore_factor: 0.65,       // web-area factor on main bore
    bolt_factor_6bolt: 0.76,     // 6-bolt cross-bolted mains
    bolt_factor_4bolt: 0.88,     // 4-bolt mains
    bolt_factor_2bolt: 1.05,     // 2-bolt mains (default)
    web_stress_factor: 1.45,     // fitted web-stress factor
    stress_min_MPa: 1.0,         // denominator floor for the safety factor
    deck_defl_factor: 18         // fitted deck-deflection factor
  }),

  // §5 PHASE 1 groups — EST, every value copied verbatim from the Phase 1
  // file (hm_block_foundation_phase1_0_ohkp.html, md5 a0bdc719), graded EST
  // (diff report §4.2 rule 1: the file cites NO source for any of these).
  // The OLD groups above are NOT removed and NOT renamed: the old block
  // core still uses them until Part 2 rewrites it. The Phase 1 groups are
  // the re-base target for the Part 2 core rewrite (stepPhysicsWorld
  // lines 2003-2348 + MOUNT_SPECS 714-718 + drill solver 1610-1670).
  phase1: Object.freeze({
    grade: "EST", // every leaf below: Phase 1 author's value, no source

    // Mounts — MOUNT_SPECS (Phase 1 lines 714-718) + mount-step literals
    // (stepPhysicsWorld lines 2040-2096). k/c per type, spring approach,
    // one-mount tilt/sag, fall/restitution, magnetic snap distance.
    mounts: Object.freeze({
      rubber: Object.freeze({ k_Nmm: 420, c_Ns_mm: 18, color: "#1c212b" }),
      poly: Object.freeze({ k_Nmm: 1200, c_Ns_mm: 32, color: "#b45309" }),
      solid: Object.freeze({ k_Nmm: 4500, c_Ns_mm: 65, color: "#cbd5e1" }),
      spring_rate: 95,            // ay = (targetY - y) * 95 - vel * 14
      spring_damping: 14,
      one_mount_tilt_rad: 0.34,   // tilt target toward the unsupported side
      one_mount_sag_mm: 38,       // crank-Y sag with one mount bolted
      one_mount_spring_rate: 60,  // one-mount approach: ((tgtY-y)*60 - vel*10)*dt
      one_mount_damping: 10,
      one_mount_roll_rate: 6,     // rotation.x approach rate, one mount
      roll_approach_rate: 16,     // rotation.x approach rate, two mounts
      roll_decay_rate: 10,        // rotation.z decay rate, two mounts
      fall_roll_rate: 4,          // rotation.x approach rate, free fall
      fall_roll_factor: 0.002,    // fall roll target = clamp(cgZ * 0.002, ...)
      fall_roll_max_rad: 0.15,
      fall_vel_threshold_mm_s: 35, // bounce only if vel.y < -35 mm/s
      fall_vel_damp: 0.85,        // vel.x/z *= 0.85 on floor impact
      floor_rest_tol_mm: 0.5,     // grounded when y <= minBlockY + 0.5
      air_drag_max: 0.4,          // fall drag = 1 - min(0.4, rho * 0.05 * dt)
      air_drag_factor: 0.05,
      mount_frac_center: 0.5,     // fracR = clamp(0.5 + cgZ/spanZ, 0.1, 0.9)
      mount_frac_min: 0.1,
      mount_frac_max: 0.9,
      mount_span_fallback_mm: 180, // spanZ fallback when mounts coincide
      torque_pulse_factor: 0.015, // firing torque-pulse vibration scale
      torque_pulse_ref_k_Nmm: 420, // (420 / k) — rubber k as reference
      torque_pulse_peak_ref_bar: 180, // (peak / 180)
      torque_pulse_rpm_min: 80,   // pulse only above 80 rpm
      torque_pulse_pi: 3.14,      // Phase 1 uses 3.14, not Math.PI, verbatim
      loose_vel_threshold_mm_s: 30, // loose-part bounce only if vel.y < -30
      loose_cap_vel_damp: 0.82,   // cap vel.x/z *= 0.82 on floor impact
      loose_cap_rot_decay: 0.75,  // cap rotVel *= 0.75 on floor impact
      loose_vel_damp: 0.84,       // liner / mount vel.x/z *= 0.84
      bounce_block: 0.22,         // block restitution on floor impact
      bounce_cap: 0.28,           // main-cap restitution
      bounce_liner_mount: 0.25,   // liner / mount restitution
      snap_distance_mm: 32        // magnetic socket snap radius
    }),

    // Drill solver — evaluateDrillCandidate (Phase 1 lines 1610-1670):
    // the 5 guards' margins + thread/depth/torque defaults.
    drill: Object.freeze({
      edge_factor: 1.15,          // edgeMin = d * 1.15; X-edge uses * 0.6
      edge_x_factor: 0.6,
      bore_margin_mm: 3.5,        // bore breach: dist < boreR + r + 3.5
      jacket_margin_mm: 1.5,      // water-jacket breach: rOut + r + 1.5
      oil_margin_mm: 2.5,         // oil-gallery breach: op.r + r + 2.5
      pitch_factor: 2.2,          // hole-to-hole pitch: max(d, d2) * 2.2
      bore_y_tol_mm: 2,           // bore guard samples y in [baseY-2, topY+2]
      sample_points: 5,           // guards sampled at 5 points along axis
      thread_default_mm: 10,      // M10 default (M6/M8/M10/M12/M14)
      depth_default_mm: 24,       // depth 8-65 mm
      depth_min_mm: 8,
      depth_max_mm: 65,
      torque_default_Nm: 65,      // torque 10-180 Nm
      torque_min_Nm: 10,
      torque_max_Nm: 180,
      log_keep: 16                // drill log keeps the last 16 entries
    }),

    // Structural — Phase 1 stress/damage (lines 2180-2226). Hoop is Lamé;
    // web uses webThick (not spacing); SF = yield / max(hoop*0.65,
    // web+thermal). Damage rates + crash thresholds.
    structural: Object.freeze({
      web_area_min_mm2: 140,      // floor on main-web area (old core: 200)
      web_bore_factor: 0.65,      // web area = webThick * (mainBore*0.65) * 2
      web_stress_factor: 1.65,    // fitted web-stress factor (old: 1.45)
      bolt_factor_6bolt: 0.76,
      bolt_factor_4bolt: 0.90,    // Phase 1: 0.90 (old core: 0.88)
      bolt_factor_2bolt: 1.15,    // Phase 1: 1.15 (old core: 1.05)
      rib_factor_on: 0.82,        // sideRibs true: web stress * 0.82
      rib_factor_off: 1.08,       // sideRibs false: web stress * 1.08
      wall_factor_floor: 0.72,    // wall mult = max(0.72, 10 / wallThick)
      wall_factor_ref_mm: 10,
      wall_factor_min_mm: 4,      // wall mult uses max(4, wallThick)
      liner_dry_extra_mm: 4.5,    // dry sleeve: rOut = rIn + linerThick + 4.5
      cap_unbolted_penalty: 1.85, // web stress * 1.85 if a cap is unbolted
      damage_rpm_min: 50,         // damage accrues only above 50 rpm
      damage_pct_crack_cap: 95,   // CRACKING branch caps damage at 95%
      repair_peak_clamp_bar: 130, // repair clamps peak > 130 back to 95
      repair_peak_reset_bar: 95,
      overboost_rpm: 5400,        // Overboost Test: rpm 5400, peak 235 bar
      overboost_peak_bar: 235,
      fracture_lines_max: 7,      // fracture cracks = ceil(severity * 7)
      fracture_color_threshold: 0.7, // crack colour red above 0.7, amber below
      deck_mult_open: 1.38,       // Lamé hoop deck multiplier, open deck
      deck_mult_semi: 1.15,       // semi-closed deck
      deck_mult_closed: 0.92,     // closed deck
      hoop_sf_weight: 0.65,       // SF uses max(hoop * 0.65, web + thermal)
      thermal_cte_ref: 11.0,      // thermal stress |cte - 11.0| * 0.08 * ...
      thermal_factor: 0.08,
      thermal_temp_ref_C: 80,
      damage_rate_low_per_s: 12,  // SF < 1.05: damage +12%/s (CRACKING)
      damage_rate_high_per_s: 55, // SF < 0.78: damage +55%/s
      threshold_high_stress: 1.50,
      threshold_cracking: 1.05,
      threshold_severe: 0.78,
      threshold_crash: 0.60,      // crash at damage 100% or SF < 0.60
      damage_pct_crash: 100,
      damaged_above_pct: 15       // status DAMAGED when damage > 15%
    }),

    // Fluids — Phase 1 flow/pressure/leak laws (lines 2230-2236). Base
    // and per-cyl factors differ from the old core (3.6/1.15 -> 3.5/1.1,
    // 1.95 -> 1.9, coolant 3.8 -> 3.5, floor 0.5 -> 0.4); the squirter
    // factor and the Hagen-Poiseuille rear drop are DELETED in Phase 1.
    fluids: Object.freeze({
      oil_flow_min_Lmin: 0.1,     // floor on oil flow (Phase 1 max(0.1, ...))
      oil_flow_base: 3.5,         // (rpm/1000) * (3.5 + cyl * 1.1)
      oil_flow_per_cyl: 1.1,
      oil_press_scale: 1.9,       // (rpm/900) * 1.9 * (mu/0.010)^0.45
      oil_press_rpm_ref: 900,
      oil_press_visc_ref_PaS: 0.010,
      oil_press_visc_exp: 0.45,
      oil_press_min_bar: 0.8,
      oil_press_max_bar: 5.2,
      oil_press_idle_rpm: 50,     // below 50 rpm oil pressure reads 0
      oil_rear_drop_per_Lmin: 0.012, // rear = front - oilQ * 0.012
      coolant_flow_base: 12,      // (rpm/1000) * (12 + cyl * 3.5)
      coolant_flow_per_cyl: 3.5,
      coolant_flow_min_Lmin: 0.4,
      liner_temp_base_C: 22,      // linerTemp = coolant + 22 + (peak/200)*48
      liner_temp_peak_scale: 48,
      liner_temp_peak_ref_bar: 200,
      leak_factor: 2.8,           // wet liner + seals off: press*2.8*cyl L/min
      leak_press_min_bar: 0.1,
      flow_particle_oil: 0.45,    // flow factors (old: 0.42 / 0.36)
      flow_particle_water: 0.38
    }),

    // World / pedestals — worldEnv (lines 756-764) + rebuildPedestals
    // (line 984) + nominal crank height (line 1416).
    world: Object.freeze({
      gravity_ms2: 9.81,          // Phase 1 slider default (world.js: 9.80665)
      atm_kPa: 101.325,           // STANDARD default
      ambient_C: 28,
      floorY: 0,
      pedestalH_default: 155,
      pedestal_top_min_mm: 120,   // pedTopY = max(120, skirtDepth + 76)
      pedestal_top_skirt_add_mm: 76,
      nominal_crank_offset_mm: 19, // nominalCrankY = pedTopY + 19
      air_density_default: 1.17,  // structState rhoAir boot value
      gas_R_J_kg_K: 287.058       // Phase 1 ideal-gas R (world.js: 287.05)
    }),

    // Sim inputs — simInput defaults (Phase 1 lines 766-772). Note: NO
    // load_pct in Phase 1 (deleted); peak renamed peak_press_bar; new
    // coolant_press_bar input.
    sim_input: Object.freeze({
      rpm: 2200,
      peak_press_bar: 95,
      coolant_press_bar: 1.2,
      coolant_temp_C: 86,
      oil_temp_C: 94
    }),

    // Teeth solver — Part 3 (connection tool chain). EST: the only
    // threshold the solver needs is the minimum meshable tooth count
    // (task rule: integer teeth >= 6); there is no module, no pitch and
    // no max-teeth rule in Phase 1, so none is invented here — the
    // module is GAP (null) in the solver result and the center-distance
    // check is reported, not verified against a module.
    teeth: Object.freeze({
      min_teeth: 6
    }),

    // Builder — Part 4 (history / copy-paste / timing plate / oil
    // cooler). EST: no source in Phase 1 for any of these — the Phase 1
    // file has no undo stack, no copy/paste, no timing plate and no oil
    // cooler socket; every value below is the Part 4 author's choice,
    // graded EST, changeable in this file.
    builder: Object.freeze({
      history_limit: 50,         // undo stack bound (entries)
      copy_offset_mm: 60,        // paste offset on the grid (+X and +Z)
      plate_teeth: 36,           // timing gear plate gear teeth (EST)
      plate_thickness_mm: 11,    // plate thickness (matches the front timing face, 11 mm)
      oil_cooler_size_mm: Object.freeze({ x: 60, y: 40, z: 30 }) // cooler box (EST)
    })
  })
});

// Default input packet the app hands to the core at boot. Same object shape
// as the basis constructor defaults, minus ambient_C (world-supplied).
export const DEFAULT_BLOCK_INPUT = BLOCK_PHYSICS_PARAMS.default_input;
