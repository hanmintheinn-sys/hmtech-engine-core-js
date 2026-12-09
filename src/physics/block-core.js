// src/physics/block-core.js — HMBlockPhysicsCore, PHASE 1 REWRITE (Part 2).
// Pure port of the Phase 1 stepPhysicsWorld
// (hm_block_foundation_phase1_0_ohkp.html lines 2003-2348), split into
// its three steps — fluids/leak (here), stress/damage (structural.js),
// rigid-body/mounts (mounts.js) — plus the drill-solver tables it does
// NOT own (drill-solver.js) and the packet it does NOT own
// (output-packet.js).
//
// NO-PARAMETERS RULE (Han, 2026-12-09, binding): this file contains NO
// parameters — no defaults, no coefficients, no fitted constants. ONLY
// global maths lives here: Math.*, unit conversions (mm->m, L->m³,
// bar->Pa, %->fraction), 0/1 guards, Math.PI, and output rounding. EVERY
// tunable number lives in src/physics/parameters.js (phase1 group, EST)
// and is handed in through setContext({ params }); the core NEVER imports
// that file. Fluid properties come from the environment
// (src/environment/fluids.js); ambient conditions come from the physics
// world (src/environment/world.js) via the input packet + setContext.
//
// Input packet (Phase 1 simInput, lines 766-772): {rpm, peak_press_bar,
// coolant_press_bar, coolant_temp_C, oil_temp_C, ambient_C}. The old
// packet (load_pct / combustion_peak_bar / coolant_inlet_C) is DELETED —
// the old core's 16-number parity set is VOID (diff report Appendix A).
// peak_press_bar is an INPUT — the engine core that computes it does not
// exist yet (see src/physics/engine-core.js, STUB).
//
// Outputs DELETED in Phase 1 (never computed, never faked): heat
// rejection, coolant outlet temp, deck/skirt temps, deck expansion /
// deflection, Reynolds number, mass/CG/inertia (the builder owns those).
// The core keeps the basis JSON contract shape (fluid_state /
// thermal_state / structural_state) with Phase 1 fields, plus mount_state.

import { oilViscosityPaS } from "../environment/fluids.js";
import {
  computeStructural, createStructuralState, stepDamage,
  repairStructure, applyOverboost
} from "./structural.js";
import { stepMountBody, computeMountLoads, createMountBody } from "./mounts.js";

export class HMBlockPhysicsCore {
  constructor(context = {}) {
    this.input = {};
    this.output = {};
    this._t = 0;
    this._config = null;
    this._massReport = null;
    this._material = null;
    this._params = null;
    this._world = null;
    this._worldState = null;
    this._mountState = null; // live (main.js) or internal (builder path)
    this._blockMeta = null;
    this._struct = createStructuralState();
    if (context.config || context.massReport || context.params || context.input) this.setContext(context);
    if (context.input) Object.assign(this.input, context.input);
  }

  // Context the core needs: the active (sanitized) config, the builder's
  // mass report (displacement_L, dry mass, CG), the alloy record, the
  // block-physics parameters, the physics world, and — for the workbench
  // — the registry + the live mount state + the block meta. setContext
  // MERGES: a later call with only { world } (bench world switch) must
  // not wipe the config. A mountState passed here is used live; without
  // one the core builds an internal mount state from the block meta
  // (builder path: both mounts bolted, liner seated).
  setContext({ config, massReport, material, params, world, worldState, mountState, blockMeta }) {
    if (config) this._config = config;
    if (massReport) this._massReport = massReport;
    if (material) this._material = material;
    if (params) this._params = params;
    if (world) this._world = world;
    if (worldState) this._worldState = worldState;
    if (blockMeta) this._blockMeta = blockMeta;
    if (mountState) {
      this._mountState = mountState;
    } else if (blockMeta && this._config && this._mountState?.blockMeta !== blockMeta) {
      this._mountState = {
        body: createMountBody({
          nominalCrankY: blockMeta.nominalCrankY,
          localBottomY: -this._config.skirtDepth
        }),
        boltedMounts: blockMeta.mountSockets.map((s) => ({ side: s.localPos.z < 0 ? -1 : 1, z: s.localPos.z })),
        boltedCaps: blockMeta.capSockets.length,
        hasSeatedWetLiner: true,
        blockMeta
      };
    }
    return this;
  }

  get time() { return this._t; }
  getMountState() { return this._mountState; }
  getStructuralState() { return { ...this._struct }; }

  pushInput(patch) {
    if (!patch || typeof patch !== "object") return this.output;
    Object.assign(this.input, patch);
    return this.step();
  }

  getLastOutput() { return structuredClone(this.output); }

  // Overboost test (Phase 1 button): rpm 5400, peak 235 bar, then step.
  overboost() {
    Object.assign(this.input, applyOverboost(this._params.phase1));
    return this.step();
  }

  // Repair + reset (Phase 1 repairAndResetStructure): damage/crash
  // cleared, peak clamped, body re-seated, mounts + caps re-bolted,
  // then one fresh step so the output is current.
  repairStructure() {
    repairStructure(this._struct, {
      input: this.input,
      mountState: this._mountState,
      blockMeta: this._blockMeta,
      params: this._params.phase1
    });
    return this.step(0.016);
  }

  step(dt, nowMs) {
    const cfg = this._config;
    const mr = this._massReport;
    const mat = this._material;
    const P = this._params;
    if (!cfg || !mat || !P) return this.output; // no context yet
    const P1 = P.phase1;
    const dt_s = dt == null ? P.step.default_dt_s : dt;
    this._t += dt_s;
    const now = nowMs ?? (typeof performance !== "undefined" ? performance.now() : this._t * 1000);

    // --- Inputs (Phase 1 packet names; fallbacks only when blank) ---
    const rpm = Math.max(0, Number(this.input.rpm) || 0);
    const pPeakBar = Math.max(1, Number(this.input.peak_press_bar) || P.input_fallback.peak_press_bar);
    const pCoolBar = Number(this.input.coolant_press_bar) || P.input_fallback.coolant_press_bar;
    const tCool = Number(this.input.coolant_temp_C) || P.input_fallback.coolant_temp_C;
    const tOil = Number(this.input.oil_temp_C) || P.input_fallback.oil_temp_C;
    const ambient_C = Number(this.input.ambient_C) || this._world?.ambient_C || P1.world.ambient_C;
    const atm_kPa = this._world?.ambient_kPa ?? P1.world.atm_kPa;
    const gravity = this._world?.gravity_m_s2 ?? P1.world.gravity_ms2;
    const mountType = this._world?.mountType ?? "rubber";

    // --- Air density, ideal gas (Phase 1 line 2005) ---
    const rhoAir = (atm_kPa * 1000) / (P1.world.gas_R_J_kg_K * (ambient_C + 273.15));

    // --- 1. Fluids + leak (Phase 1 lines 2229-2237) ---
    const F = P1.fluids;
    const mu_oil_PaS = oilViscosityPaS(tOil);
    const oilFlowLmin = Math.max(F.oil_flow_min_Lmin, (rpm / 1000) * (F.oil_flow_base + cfg.cylCount * F.oil_flow_per_cyl));
    const oilPressFrontBar = rpm < F.oil_press_idle_rpm ? 0
      : Math.min(F.oil_press_max_bar, Math.max(F.oil_press_min_bar,
        (rpm / F.oil_press_rpm_ref) * F.oil_press_scale * Math.pow(mu_oil_PaS / F.oil_press_visc_ref_PaS, F.oil_press_visc_exp)));
    const oilPressRearBar = Math.max(0, oilPressFrontBar - (oilFlowLmin * F.oil_rear_drop_per_Lmin));
    const coolantFlowLmin = Math.max(F.coolant_flow_min_Lmin, (rpm / 1000) * (F.coolant_flow_base + cfg.cylCount * F.coolant_flow_per_cyl));
    const hasSeatedWetLiner = this._mountState ? this._mountState.hasSeatedWetLiner : Boolean(this._blockMeta);
    const isLeakingCoolant = (cfg.linerType === "wet_liner" && !cfg.linerSeals && hasSeatedWetLiner && pCoolBar > F.leak_press_min_bar)
      || this._struct.crashed;
    const coolantLeakLmin = isLeakingCoolant ? (pCoolBar * F.leak_factor * cfg.cylCount) : 0;

    // --- 2. Structure + damage (Phase 1 lines 2176-2226) ---
    const expectedCaps = this._blockMeta ? this._blockMeta.capSockets.length : 0;
    const boltedCaps = this._mountState ? this._mountState.boltedCaps : expectedCaps;
    const st = computeStructural({
      bore_mm: cfg.bore, linerThick_mm: cfg.linerThick, wallThick_mm: cfg.wallThick,
      webThick_mm: cfg.webThick, mainBore_mm: cfg.mainBore,
      deckStyle: cfg.deckStyle, sideRibs: cfg.sideRibs, mainBoltStyle: cfg.mainBoltStyle,
      linerType: cfg.linerType, yield_MPa: mat.yield_MPa, cte_ppm: mat.cte_ppm_K,
      peak_press_bar: pPeakBar, coolant_temp_C: tCool, ambient_C,
      boltedCaps, expectedCaps, params: P1
    });
    stepDamage(this._struct, {
      safetyFactor: st.safetyFactor, maxStress_MPa: st.maxStress_MPa, rpm, dt: dt_s,
      alloyName: mat.name, yield_MPa: mat.yield_MPa,
      boltedCaps, expectedCaps, params: P1, mountState: this._mountState
    });

    // --- 3. Rigid body + mounts (Phase 1 lines 2024-2096) ---
    let mountOut = {
      mount_type: mountType, mountFL_N: null, mountFR_N: null,
      deflL_mm: null, deflR_mm: null, deflection_mm: null,
      bolted_mounts: this._mountState ? this._mountState.boltedMounts.length : 0,
      grounded: null, body_y_mm: null, body_roll_rad: null
    };
    if (this._mountState && this._blockMeta && mr && Number.isFinite(mr.dry_mass_kg)) {
      const bm = this._blockMeta;
      const zs = bm.mountSockets.map((s) => s.localPos.z);
      const spanZ = zs.length >= 2 ? Math.abs(Math.max(...zs) - Math.min(...zs)) : null;
      const m = stepMountBody({
        body: this._mountState.body,
        boltedMounts: this._mountState.boltedMounts,
        mountType, massKg: mr.dry_mass_kg, cgZmm: mr.cg_mm ? mr.cg_mm[2] : 0,
        spanZmm: spanZ, nominalCrankY: bm.nominalCrankY,
        floorY: P1.world.floorY, gravity_m_s2: gravity, rhoAir,
        rpm, peak_press_bar: pPeakBar, cylCount: cfg.cylCount,
        crashed: this._struct.crashed, dt: dt_s, nowMs: now,
        params: P1.mounts
      });
      mountOut = {
        ...mountOut,
        mountFL_N: m.mountFL_N, mountFR_N: m.mountFR_N,
        deflL_mm: m.deflL_mm, deflR_mm: m.deflR_mm, deflection_mm: m.deflection_mm,
        bolted_mounts: m.bolted_mounts, grounded: m.grounded,
        body_y_mm: this._mountState.body.position.y,
        body_roll_rad: this._mountState.body.rotation.x
      };
    } else if (mr && Number.isFinite(mr.dry_mass_kg)) {
      // No block meta (bench path): static load split only, no body.
      const loads = computeMountLoads({
        massKg: mr.dry_mass_kg, cgZmm: mr.cg_mm ? mr.cg_mm[2] : 0,
        spanZmm: null, mountType, gravity_m_s2: gravity, params: P1.mounts
      });
      mountOut = {
        ...mountOut,
        mountFL_N: loads.mountFL_N, mountFR_N: loads.mountFR_N,
        deflL_mm: loads.deflL_mm, deflR_mm: loads.deflR_mm,
        deflection_mm: loads.deflection_mm, bolted_mounts: 2
      };
    }

    this.output = {
      timestamp_ms: Math.round(typeof performance !== "undefined" ? performance.now() : this._t * 1000),
      engine_name: cfg.engine_name,
      air_density_kg_m3: Number(rhoAir.toFixed(3)),
      fluid_state: {
        oil_pressure_front_bar: Number(oilPressFrontBar.toFixed(2)),
        oil_pressure_rear_bar: Number(oilPressRearBar.toFixed(2)),
        oil_flow_Lmin: Number(oilFlowLmin.toFixed(2)),
        oil_viscosity_mPas: Number((mu_oil_PaS * 1000).toFixed(2)),
        coolant_flow_Lmin: Number(coolantFlowLmin.toFixed(2)),
        coolant_press_bar: Number(pCoolBar.toFixed(1)),
        coolant_temp_C: Number(tCool.toFixed(1)),
        oil_temp_C: Number(tOil.toFixed(1)),
        coolant_leak_Lmin: Number(coolantLeakLmin.toFixed(2))
      },
      thermal_state: {
        liner_temp_C: Number(st.linerTemp_C.toFixed(1)),
        bore_expansion_um: Number(st.boreExp_um.toFixed(1))
      },
      structural_state: {
        peak_firing_force_kN: Number(st.peakForce_kN.toFixed(1)),
        main_web_stress_MPa: Number(st.webStress_MPa.toFixed(1)),
        web_stress_MPa: Number(st.webStress_MPa.toFixed(1)),
        hoop_stress_MPa: Number(st.hoopStress_MPa.toFixed(1)),
        max_stress_MPa: Number(st.maxStress_MPa.toFixed(1)),
        safety_factor: Number(st.safetyFactor.toFixed(2)),
        status: this._struct.status,
        damage_pct: Number(this._struct.damagePct.toFixed(1)),
        crashed: this._struct.crashed,
        crash_reason: this._struct.crashReason
      },
      mount_state: {
        mount_type: mountOut.mount_type,
        mountFL_N: mountOut.mountFL_N === null ? null : Number(mountOut.mountFL_N.toFixed(1)),
        mountFR_N: mountOut.mountFR_N === null ? null : Number(mountOut.mountFR_N.toFixed(1)),
        deflL_mm: mountOut.deflL_mm === null ? null : Number(mountOut.deflL_mm.toFixed(3)),
        deflR_mm: mountOut.deflR_mm === null ? null : Number(mountOut.deflR_mm.toFixed(3)),
        deflection_mm: mountOut.deflection_mm === null ? null : Number(mountOut.deflection_mm.toFixed(3)),
        bolted_mounts: mountOut.bolted_mounts,
        grounded: mountOut.grounded,
        body_y_mm: mountOut.body_y_mm === null ? null : Number(mountOut.body_y_mm.toFixed(2)),
        body_roll_rad: mountOut.body_roll_rad === null ? null : Number(mountOut.body_roll_rad.toFixed(4))
      }
    };

    return this.output;
  }
}
