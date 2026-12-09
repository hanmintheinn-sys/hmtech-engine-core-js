// src/physics/block-core.js — HMBlockPhysicsCore, PURE (basis §5, formulas verbatim).
// NO-PARAMETERS RULE (Han, 2026-12-09, binding): this file contains NO
// parameters — no defaults, no coefficients, no fitted constants. ONLY
// global maths lives here: Math.*, unit conversions (mm->m, L->m³, bar->Pa,
// %->fraction), 0/1 guards, the Hagen-Poiseuille constant 128, Math.PI, and
// output rounding. EVERY tunable number lives in src/physics/parameters.js
// and is handed in through setContext({ params }); the core NEVER imports
// that file. Fluid properties (oil viscosity, densities, cp) come from the
// environment (src/environment/fluids.js) — the core consumes them across
// the environment boundary, never defines them. Ambient conditions come
// from the physics world (src/environment/world.js) via the input packet.
// The constructor / setContext receives {config, massReport, material,
// params}; pushInput(payload) / getLastOutput() keep the basis JSON contract.
// The DOM slider sync, the 3D animation driver and the live-telemetry UI
// that the basis called from inside step() now live in src/ui/readouts.js
// and src/animation/flow.js; main.js calls them after step().
// Input packet (basis): {rpm, load_pct, combustion_peak_bar, coolant_inlet_C,
// oil_temp_C, ambient_C, thermal_exagg, vibration_on}.
// NOTE: combustion_peak_bar is an INPUT — the engine core that computes it
// does not exist yet (see src/physics/engine-core.js, STUB).
// NOTE: input.ambient_C is carried in the packet (filled from the world by
// main.js) but step() never consumes it (basis behaviour, kept).

import { clamp } from "../utils.js";
import { oilViscosityPaS, OIL_DENSITY_KG_M3, COOLANT_DENSITY_KG_L, COOLANT_CP_J_KG_K } from "../environment/fluids.js";

export class HMBlockPhysicsCore {
  constructor(context = {}) {
    this.input = {};
    this.output = {};
    this._t = 0;
    this._config = null;
    this._massReport = null;
    this._material = null;
    this._params = null;
    if (context.config || context.massReport || context.params || context.input) this.setContext(context);
    if (context.input) Object.assign(this.input, context.input);
  }

  // Context the core needs: the active (sanitized) config, the builder's
  // mass report (displacement_L, masses, CG, inertia), the alloy record,
  // and the block-physics parameters (src/physics/parameters.js).
  // Called by main.js rebuild() after every block build. The core holds
  // no parameter of its own — everything tunable arrives here.
  setContext({ config, massReport, material, params }) {
    if (config) this._config = config;
    if (massReport) this._massReport = massReport;
    if (material) this._material = material;
    if (params) this._params = params;
    return this;
  }

  get time() { return this._t; }

  pushInput(patch) {
    if (!patch || typeof patch !== "object") return this.output;
    Object.assign(this.input, patch);
    return this.step();
  }

  getLastOutput() { return structuredClone(this.output); }

step(dt) {
  const cfg = this._config;
  const mr = this._massReport;
  const mat = this._material;
  const P = this._params;
  if (!cfg || !mr || !mat || !P) return this.output; // no context yet (e.g. before first build, or no parameters supplied)
  const dt_s = dt == null ? P.step.default_dt_s : dt;
  this._t += dt_s;

  const rpm = Math.max(0, Number(this.input.rpm) || 0);
  const load = clamp(Number(this.input.load_pct) || 0, 0, 100) / 100;
  const pPeakBar = Math.max(1, Number(this.input.combustion_peak_bar) || P.input_fallback.combustion_peak_bar);
  const tCoolIn = Number(this.input.coolant_inlet_C) || P.input_fallback.coolant_inlet_C;
  const tOil = Number(this.input.oil_temp_C) || P.input_fallback.oil_temp_C;

  // 1. Oil Circuit Hydraulics (Vogel-type 5W-30 viscosity + Hagen-Poiseuille gallery ΔP)
  const mu_oil_PaS = oilViscosityPaS(tOil); // ~0.008-0.014 Pa.s at 90-100C (Vogel, see src/environment/fluids.js)
  const oilFlowLmin = Math.max(P.oil.flow_min_Lmin, (rpm / 1000) * (P.oil.flow_base + cfg.cylCount * P.oil.flow_per_cyl) * (cfg.oilSquirters ? P.oil.flow_squirter_factor : 1.0));
  const rawOilP = (rpm / P.oil.press_rpm_ref) * P.oil.press_scale * Math.pow(mu_oil_PaS / P.oil.press_visc_ref_PaS, P.oil.press_visc_exp);
  const oilPressFrontBar = rpm < P.oil.press_idle_rpm ? 0 : Math.min(P.oil.press_max_bar, Math.max(P.oil.press_min_bar, rawOilP));
  const Q_oil_m3s = (oilFlowLmin / 1000) / 60;
  const d_m = cfg.oilMainD * 0.001;
  const L_m = (cfg.cylCount * cfg.boreSpacing * 0.001) / (cfg.layout === "inline" ? 1 : 2);
  const dp_Pa = (128 * mu_oil_PaS * L_m * Q_oil_m3s) / (Math.PI * Math.pow(d_m, 4));
  const oilPressRearBar = Math.max(0, oilPressFrontBar - (dp_Pa / 1e5) * P.oil.rear_drop_factor);
  const v_oil_ms = Q_oil_m3s / (Math.PI * (d_m * 0.5) ** 2);
  const Re_oil = (OIL_DENSITY_KG_M3 * v_oil_ms * d_m) / Math.max(P.oil.reynolds_mu_floor_PaS, mu_oil_PaS);

  // 2. Coolant Circuit & Thermal Conduction across Cylinder Liner
  const coolantFlowLmin = Math.max(P.coolant.flow_min_Lmin, (rpm / 1000) * (P.coolant.flow_base + cfg.cylCount * P.coolant.flow_per_cyl));
  const mDotCoolKgS = (coolantFlowLmin * COOLANT_DENSITY_KG_L) / 60;
  const heatRejectedKw = Math.max(P.coolant.heat_min_kW, mr.displacement_L * (rpm / P.coolant.heat_rpm_ref) * (P.coolant.heat_load_base + P.coolant.heat_load_slope * load) * P.coolant.heat_scale_kW_per_L);
  const dT_cool = (heatRejectedKw * 1000) / Math.max(P.coolant.dt_capacity_floor_W_per_K, mDotCoolKgS * COOLANT_CP_J_KG_K);
  const coolantOutC = tCoolIn + dT_cool;

  // Liner & Deck temperatures based on alloy thermal conductivity k
  const wallRth = (cfg.linerThick * 0.001) / P.thermal.liner_k_WmK + (cfg.wallThick * 0.001) / mat.thermal_k_WmK;
  const areaLinerM2 = cfg.cylCount * Math.PI * (cfg.bore * 0.001) * (cfg.stroke * 0.001);
  const qFlux = (heatRejectedKw * 1000) / Math.max(P.thermal.area_min_m2, areaLinerM2);
  const linerTempC = coolantOutC + qFlux * wallRth * P.thermal.liner_factor + P.thermal.liner_load_C * load;
  const deckTempC = linerTempC + P.thermal.deck_load_C * load + (cfg.deckStyle === "open_deck" ? P.thermal.deck_open_C : P.thermal.deck_closed_C);
  const skirtTempC = tOil * P.thermal.skirt_oil_w + tCoolIn * P.thermal.skirt_cool_w;

  // 3. Real Metal Thermal Expansion (CTE)
  const dT_liner = linerTempC - P.thermal.ref_temp_C;
  const boreExpUm = cfg.bore * (mat.cte_ppm_K * 1e-6) * dT_liner * 1000; // micrometers
  const deckExpUm = cfg.deckHeight * (mat.cte_ppm_K * 1e-6) * (deckTempC - P.thermal.ref_temp_C) * 1000;

  // 4. Structural Main Bearing Web Load & Safety Factor
  const peakForceKN = (pPeakBar * 1e5) * (Math.PI * (cfg.bore * 0.0005) ** 2) / 1000;
  const webAreaMm2 = Math.max(P.structural.web_area_min_mm2, (cfg.boreSpacing * P.structural.web_spacing_factor) * (cfg.mainBore * P.structural.web_bore_factor) * 2);
  const boltFactor = cfg.mainBoltStyle === "6bolt_cross" ? P.structural.bolt_factor_6bolt : (cfg.mainBoltStyle === "4bolt" ? P.structural.bolt_factor_4bolt : P.structural.bolt_factor_2bolt);
  const webStressMPa = ((peakForceKN * 1000) / webAreaMm2) * P.structural.web_stress_factor * boltFactor;
  const safetyFactor = mat.yield_MPa / Math.max(P.structural.stress_min_MPa, webStressMPa);
  const deckDeflUm = (peakForceKN * 1000 * (cfg.deckHeight * 0.001)) / (Math.max(1, webAreaMm2) * mat.youngs_GPa) * P.structural.deck_defl_factor;

  this.output = {
    timestamp_ms: Math.round(performance.now()),
    engine_name: cfg.engine_name,
    mass_and_inertia: {
      dry_mass_kg: mr.dry_mass_kg,
      wet_mass_kg: mr.wet_mass_kg,
      cg_mm: mr.cg_mm,
      inertia_kg_m2: mr.inertia_kg_m2
    },
    fluid_state: {
      oil_pressure_front_bar: Number(oilPressFrontBar.toFixed(2)),
      oil_pressure_rear_bar: Number(oilPressRearBar.toFixed(2)),
      oil_flow_Lmin: Number(oilFlowLmin.toFixed(1)),
      oil_viscosity_mPas: Number((mu_oil_PaS * 1000).toFixed(2)),
      reynolds_oil: Math.round(Re_oil),
      coolant_flow_Lmin: Number(coolantFlowLmin.toFixed(1)),
      coolant_inlet_C: Number(tCoolIn.toFixed(1)),
      coolant_outlet_C: Number(coolantOutC.toFixed(1)),
      heat_rejected_kW: Number(heatRejectedKw.toFixed(1))
    },
    thermal_state: {
      liner_temp_C: Number(linerTempC.toFixed(1)),
      deck_temp_C: Number(deckTempC.toFixed(1)),
      skirt_temp_C: Number(skirtTempC.toFixed(1)),
      bore_expansion_um: Number(boreExpUm.toFixed(1)),
      deck_expansion_um: Number(deckExpUm.toFixed(1))
    },
    structural_state: {
      peak_firing_force_kN: Number(peakForceKN.toFixed(1)),
      main_web_stress_MPa: Number(webStressMPa.toFixed(1)),
      deck_deflection_um: Number(deckDeflUm.toFixed(2)),
      safety_factor: Number(safetyFactor.toFixed(2))
    }
  };

  return this.output;
  }
}
