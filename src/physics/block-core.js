// src/physics/block-core.js — HMBlockPhysicsCore, PURE (basis §5, formulas verbatim).
// PURE: no DOM, no THREE, no app state. The constructor / setContext receives
// {config, massReport, material}; pushInput(payload) / getLastOutput() keep
// the basis JSON contract. The DOM slider sync, the 3D animation driver and
// the live-telemetry UI that the basis called from inside step() now live in
// src/ui/readouts.js and src/animation/flow.js; main.js calls them after step().
// Input packet (basis): {rpm, load_pct, combustion_peak_bar, coolant_inlet_C,
// oil_temp_C, ambient_C, thermal_exagg, vibration_on}.
// NOTE: combustion_peak_bar is an INPUT — the engine core that computes it
// does not exist yet (see src/physics/engine-core.js, STUB).
// NOTE: input.ambient_C is carried in the packet but step() never consumes it
// (basis behaviour, kept).

import { clamp } from "../utils.js";
import { METAL_MATERIALS } from "../materials/index.js";
import { oilViscosityPaS, OIL_DENSITY_KG_M3, COOLANT_DENSITY_KG_L, COOLANT_CP_J_KG_K } from "../environment/fluids.js";

export class HMBlockPhysicsCore {
  constructor(context = {}) {
    this.input = {
      rpm: 2200,
      load_pct: 65,
      combustion_peak_bar: 115,
      coolant_inlet_C: 82,
      oil_temp_C: 95,
      ambient_C: 28,
      thermal_exagg: 0,
      vibration_on: true
    };
    this.output = {};
    this._t = 0;
    this._config = null;
    this._massReport = null;
    this._material = null;
    if (context.config || context.massReport) this.setContext(context);
  }

  // Context the core needs: the active (sanitized) config, the builder's
  // mass report (displacement_L, masses, CG, inertia) and the alloy record.
  // Called by main.js rebuild() after every block build.
  setContext({ config, massReport, material }) {
    if (config) this._config = config;
    if (massReport) this._massReport = massReport;
    if (material) this._material = material;
    return this;
  }

  get time() { return this._t; }

  pushInput(patch) {
    if (!patch || typeof patch !== "object") return this.output;
    Object.assign(this.input, patch);
    return this.step(0.016);
  }

  getLastOutput() { return structuredClone(this.output); }

step(dt) {
  this._t += dt;
  const cfg = this._config;
  const mr = this._massReport;
  if (!cfg || !mr) return this.output; // no context yet (e.g. before first build)
  const mat = this._material || METAL_MATERIALS[cfg.material];

  const rpm = Math.max(0, Number(this.input.rpm) || 0);
  const load = clamp(Number(this.input.load_pct) || 0, 0, 100) / 100;
  const pPeakBar = Math.max(1, Number(this.input.combustion_peak_bar) || 15);
  const tCoolIn = Number(this.input.coolant_inlet_C) || 82;
  const tOil = Number(this.input.oil_temp_C) || 95;

  // 1. Oil Circuit Hydraulics (Vogel-type 5W-30 viscosity + Hagen-Poiseuille gallery ΔP)
  const mu_oil_PaS = oilViscosityPaS(tOil); // ~0.008-0.014 Pa.s at 90-100C (Vogel, see src/environment/fluids.js) // ~0.008–0.014 Pa.s at 90-100C
  const oilFlowLmin = Math.max(0.1, (rpm / 1000) * (3.6 + cfg.cylCount * 1.15) * (cfg.oilSquirters ? 1.18 : 1.0));
  const rawOilP = (rpm / 900) * 1.95 * Math.pow(mu_oil_PaS / 0.010, 0.45);
  const oilPressFrontBar = rpm < 50 ? 0 : Math.min(5.2, Math.max(0.8, rawOilP));
  const Q_oil_m3s = (oilFlowLmin / 1000) / 60;
  const d_m = cfg.oilMainD * 0.001;
  const L_m = (cfg.cylCount * cfg.boreSpacing * 0.001) / (cfg.layout === "inline" ? 1 : 2);
  const dp_Pa = (128 * mu_oil_PaS * L_m * Q_oil_m3s) / (Math.PI * Math.pow(d_m, 4));
  const oilPressRearBar = Math.max(0, oilPressFrontBar - (dp_Pa / 1e5) * 4.5);
  const v_oil_ms = Q_oil_m3s / (Math.PI * (d_m * 0.5) ** 2);
  const Re_oil = (OIL_DENSITY_KG_M3 * v_oil_ms * d_m) / Math.max(1e-4, mu_oil_PaS);

  // 2. Coolant Circuit & Thermal Conduction across Cylinder Liner
  const coolantFlowLmin = Math.max(0.5, (rpm / 1000) * (12.0 + cfg.cylCount * 3.8));
  const mDotCoolKgS = (coolantFlowLmin * COOLANT_DENSITY_KG_L) / 60;
  const heatRejectedKw = Math.max(0.5, mr.displacement_L * (rpm / 3000) * (0.25 + 0.75 * load) * 28.0); // EST: heat-rejection scale, basis fitted value
  const dT_cool = (heatRejectedKw * 1000) / Math.max(120, mDotCoolKgS * COOLANT_CP_J_KG_K);
  const coolantOutC = tCoolIn + dT_cool;

  // Liner & Deck temperatures based on alloy thermal conductivity k
  const wallRth = (cfg.linerThick * 0.001) / 48 + (cfg.wallThick * 0.001) / mat.thermal_k_WmK;
  const areaLinerM2 = cfg.cylCount * Math.PI * (cfg.bore * 0.001) * (cfg.stroke * 0.001);
  const qFlux = (heatRejectedKw * 1000) / Math.max(0.01, areaLinerM2);
  const linerTempC = coolantOutC + qFlux * wallRth * 0.42 /* EST */ + 18 * load; // EST: fitted liner-temp factors
  const deckTempC = linerTempC + 16 * load /* EST */ + (cfg.deckStyle === "open_deck" ? -4 : 6);
  const skirtTempC = tOil * 0.85 + tCoolIn * 0.15;

  // 3. Real Metal Thermal Expansion (CTE)
  const dT_liner = linerTempC - 20.0;
  const boreExpUm = cfg.bore * (mat.cte_ppm_K * 1e-6) * dT_liner * 1000; // micrometers
  const deckExpUm = cfg.deckHeight * (mat.cte_ppm_K * 1e-6) * (deckTempC - 20.0) * 1000;

  // 4. Structural Main Bearing Web Load & Safety Factor
  const peakForceKN = (pPeakBar * 1e5) * (Math.PI * (cfg.bore * 0.0005) ** 2) / 1000;
  const webAreaMm2 = Math.max(200, (cfg.boreSpacing * 0.17) * (cfg.mainBore * 0.65) * 2);
  const boltFactor = cfg.mainBoltStyle === "6bolt_cross" ? 0.76 : (cfg.mainBoltStyle === "4bolt" ? 0.88 : 1.05);
  const webStressMPa = ((peakForceKN * 1000) / webAreaMm2) * 1.45 /* EST */ * boltFactor; // EST: web-stress factor
  const safetyFactor = mat.yield_MPa / Math.max(1.0, webStressMPa);
  const deckDeflUm = (peakForceKN * 1000 * (cfg.deckHeight * 0.001)) / (Math.max(1, webAreaMm2) * mat.youngs_GPa) * 18; // EST: deck-deflection factor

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
