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
  // Default operating input packet (basis defaults, carried over verbatim).
  // ambient_C is NOT here: ambient comes from the physics world (see
  // src/environment/world.js) and main.js fills it into the packet.
  default_input: Object.freeze({
    rpm: 2200,
    load_pct: 65,
    combustion_peak_bar: 115,
    coolant_inlet_C: 82,
    oil_temp_C: 95,
    thermal_exagg: 0,
    vibration_on: true
  }),

  // Fallbacks used only when an input field is missing/blank (basis behaviour).
  input_fallback: Object.freeze({
    combustion_peak_bar: 15,
    coolant_inlet_C: 82,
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
  })
});

// Default input packet the app hands to the core at boot. Same object shape
// as the basis constructor defaults, minus ambient_C (world-supplied).
export const DEFAULT_BLOCK_INPUT = BLOCK_PHYSICS_PARAMS.default_input;
