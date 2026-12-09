// src/ui/readouts.js — static readouts, form sync, physics sliders, live telemetry (basis §5/§6, verbatim).
// updateAllStaticReadouts / syncFormFromConfig / readConfigFromForm come
// from basis §6. syncPhysicsSlidersFromInput and updateLiveTelemetryUI were
// methods of HMBlockPhysicsCore in the basis — they are DOM code, so they
// live here now; main.js calls them after every physics step.

import * as THREE from "three";
import { el } from "../utils.js";
import { appState } from "../state.js";
import { computeMountTilt } from "../physics/mounts.js";

export function updateAllStaticReadouts() {
  const cfg = appState.activeConfig;
  const mr = appState.buildState.massReport;

  // Bounding box & triangle stats
  let tris = 0;
  const box = new THREE.Box3();
  appState.blockRoot.traverse(c => {
    if (c.isMesh && !c.userData.__edge && c.geometry?.attributes?.position) {
      tris += c.geometry.index ? (c.geometry.index.count / 3) : (c.geometry.attributes.position.count / 3);
      box.expandByObject(c);
    }
  });
  const sz = box.isEmpty() ? new THREE.Vector3() : box.getSize(new THREE.Vector3());
  el("hudMass").textContent = `${mr.dry_mass_kg.toFixed(1)} kg`;
  el("hudTris").textContent = Math.round(tris).toLocaleString();
  el("hudBbox").textContent = `${sz.x.toFixed(0)}×${sz.y.toFixed(0)}×${sz.z.toFixed(0)} mm`;
  el("dispBadge").textContent = `${mr.displacement_L.toFixed(2)} L`;

  // Cam & Balancer badges
  el("camStatusBadge").textContent = cfg.inBlockCam === "enabled" ? `OHV (${cfg.camY},${cfg.camZ})` : "N/A";
  el("camStatusBadge").className = `badge ${cfg.inBlockCam === "enabled" ? "badge-cyan" : "badge-muted"}`;
  el("balStatusBadge").textContent = cfg.balancerMode === "na" ? "N/A" : cfg.balancerMode.toUpperCase();
  el("balStatusBadge").className = `badge ${cfg.balancerMode === "na" ? "badge-muted" : "badge-orange"}`;
  el("camFieldsBox").style.display = cfg.inBlockCam === "enabled" ? "block" : "none";
  el("balFieldsBox").style.display = cfg.balancerMode !== "na" ? "block" : "none";
  el("bal2Group").style.display = cfg.balancerMode === "dual" ? "block" : "none";
  el("rowBankAngle").style.display = cfg.layout === "v_angle" ? "grid" : "none";
  el("rowBankOffset").style.display = cfg.layout !== "inline" ? "grid" : "none";

  // Clearances
  const allOk = appState.buildState.clearances.every(c => c.ok);
  el("vpHealthBadge").textContent = allOk ? "FOUNDATION VALID" : "CLEARANCE WARN";
  el("vpHealthBadge").className = `badge ${allOk ? "badge-green" : "badge-orange"}`;
  el("auxClearanceHost").innerHTML = appState.buildState.clearances.map(c =>
    `<div class="val-item ${c.ok ? "pass" : "warn"}"><strong>${c.ok ? "✓" : "⚠"} ${c.title}</strong><div class="mono" style="font-size:9.5px;color:var(--text-sec);">${c.detail}</div></div>`
  ).join("");

  // Metal Physics & Mass tab
  const m = mr.material;
  el("matCodeBadge").textContent = m.code;
  el("metalPropsBox").textContent =
    `ALLOY        : ${m.name}\n` +
    `DENSITY (ρ)  : ${m.density_g_cm3.toFixed(2)} g/cm³\n` +
    `YOUNGS (E)   : ${m.youngs_GPa} GPa | YIELD: ${m.yield_MPa} MPa\n` +
    `THERMAL (k)  : ${m.thermal_k_WmK} W/m·K\n` +
    `CTE (α)      : ${m.cte_ppm_K} ×10⁻⁶ /°C`;

  el("mass_dry").textContent = `${mr.dry_mass_kg.toFixed(2)} kg`;
  el("mass_wet").textContent = `${mr.wet_mass_kg.toFixed(2)} kg`;
  el("vol_water").textContent = `${mr.water_jacket_L.toFixed(2)} L`;
  el("vol_oil").textContent = `${mr.oil_gallery_mL.toFixed(0)} mL`;
  el("massBreakdownBox").textContent =
    `DISPLACEMENT : ${mr.displacement_L.toFixed(3)} L (${cfg.cylCount} Cyl ${cfg.layout.toUpperCase()})\n` +
    `CASTING      : ${mr.breakdown_kg.casting.toFixed(2)} kg (${m.code})\n` +
    `CYL LINERS   : ${mr.breakdown_kg.liners.toFixed(2)} kg (Steel/Iron)\n` +
    `MAIN CAPS    : ${mr.breakdown_kg.main_caps.toFixed(2)} kg (Forged Steel)\n` +
    `BOLTS/PLUGS  : ${mr.breakdown_kg.bolts_plugs.toFixed(2)} kg\n` +
    `CG (OPT-A)   : (${mr.cg_mm.join(", ")}) mm\n` +
    `INERTIA Ixx  : ${mr.inertia_kg_m2.Ixx} kg·m²\n` +
    `INERTIA Iyy  : ${mr.inertia_kg_m2.Iyy} kg·m²\n` +
    `INERTIA Izz  : ${mr.inertia_kg_m2.Izz} kg·m²`;

  el("hardpointsBox").textContent = JSON.stringify(appState.buildState.hardpoints, null, 2);
  el("cfgJsonEditor").value = JSON.stringify(cfg, null, 2);
  el("backendInJson").value = JSON.stringify(appState.physicsCore.input, null, 2);
}


export function syncFormFromConfig(cfg) {
  for (const [k, v] of Object.entries(cfg)) {
    const inp = el(`cfg_${k}`);
    if (!inp) continue;
    if (inp.type === "checkbox") inp.checked = Boolean(v);
    else inp.value = String(v);
  }
}


export function readConfigFromForm() {
  const next = structuredClone(appState.activeConfig);
  for (const k of Object.keys(next)) {
    const inp = el(`cfg_${k}`);
    if (!inp) continue;
    if (inp.type === "checkbox") next[k] = inp.checked;
    else if (inp.type === "number") next[k] = Number(inp.value);
    else next[k] = inp.value;
  }
  return next;
}


export function syncPhysicsSlidersFromInput(input) {
  const set = (id, v) => { const n = el(id); if (n && document.activeElement !== n) n.value = String(v ?? ""); };
  const lbl = (id, text) => { const n = el(id); if (n) n.textContent = text; };
  set("in_rpm", input.rpm); lbl("lbl_rpm", String(Math.round(input.rpm ?? 0)));
  set("in_cpress", input.coolant_press_bar); lbl("lbl_cpress", `${Number(input.coolant_press_bar ?? 0).toFixed(1)} bar`);
  set("in_pmax", input.peak_press_bar); lbl("lbl_pmax", `${Math.round(input.peak_press_bar ?? 0)} bar`);
  set("in_tcool", input.coolant_temp_C); lbl("lbl_tcool", `${Math.round(input.coolant_temp_C ?? 0)} °C`);
  set("in_toil", input.oil_temp_C); lbl("lbl_toil", `${Math.round(input.oil_temp_C ?? 0)} °C`);
}

export function syncWorldUI() {
  const w = appState.world;
  if (!w) return;
  el("worldBadge").textContent = `WORLD ${w.preset} · ${w.ambient_C}°C · ${w.ambient_kPa} kPa`;
  el("worldPresetBadge").textContent = w.preset;
  if (el("worldPresetSel")) el("worldPresetSel").value = w.preset;
  if (el("env_mountType")) el("env_mountType").value = w.mountType;
  el("worldAmbient").textContent = `${w.ambient_C} °C`;
  el("worldPress").textContent = `${w.ambient_kPa} kPa`;
  el("worldDensity").textContent = `${w.air_density_kg_m3} kg/m³`;
  el("worldGravity").textContent = `${w.gravity_m_s2.toFixed(2)} m/s²`;
  el("worldHumidity").textContent = w.humidity_pct === null ? "GAP" : `${w.humidity_pct} %`;
}

// Mounts & tilt (static moment + heavy side). Values from the live build + world gravity.
export function syncMountUI() {
  const st = appState.buildState;
  const mr = st?.massReport;
  const mounts = st?.mounts || [];
  const w = appState.world;
  if (!mr || mounts.length < 2 || !w) return;
  let bolts = 0;
  appState.blockRoot?.traverse((c) => {
    if (c.isMesh && typeof c.name === "string" && c.name.startsWith("EngineMount_Bolt_")) bolts++;
  });
  el("mountCount").textContent = `${mounts.length} / ${bolts}`;
  el("mountG").textContent = `g ${w.gravity_m_s2.toFixed(2)}`;
  const t = computeMountTilt({
    mass_kg: mr.dry_mass_kg, cg_mm: mr.cg_mm,
    mountA_mm: mounts[0].pos, mountB_mm: mounts[1].pos,
    gravity_m_s2: w.gravity_m_s2
  });
  if (!t) return;
  const A = mounts[0].pos;
  el("mountAxis").textContent = t.axisIsZ ? `Z @ x ${A[0].toFixed(1)}, y ${A[1].toFixed(1)}` : "—";
  el("mountCgOff").textContent = `${t.cgOffsetMm} mm`;
  el("mountMoment").textContent = `${Math.abs(t.moment_Nm).toFixed(2)} N·m`;
  el("mountHeavy").textContent =
    t.heavySide === "-X" ? "-X Bell" : t.heavySide === "+X" ? "+X Front" : "—";
  appState.tilt.moment_Nm = Math.abs(t.moment_Nm);
  appState.tilt.heavySide = t.heavySide;
}

export function updateLiveTelemetryUI(output, input) {
  const fs = output.fluid_state, ts = output.thermal_state, ss = output.structural_state;
  el("out_oilP").textContent = `${fs.oil_pressure_front_bar} / ${fs.oil_pressure_rear_bar} bar`;
  el("out_oilQ").textContent = `${fs.oil_flow_Lmin} L/min • ${fs.oil_viscosity_mPas}cP`;
  el("out_watQ").textContent = fs.coolant_leak_Lmin > 0
    ? `LEAK ${fs.coolant_leak_Lmin} L/min` : `${fs.coolant_flow_Lmin} L/min @ ${fs.coolant_press_bar} bar`;
  el("out_temp").textContent = `${ts.liner_temp_C}°C`;
  el("out_exp").textContent = `+${ts.bore_expansion_um} µm`;
  el("out_sf").textContent = `${ss.peak_firing_force_kN} kN • SF ${ss.safety_factor}`;
  el("out_sf").style.color = ss.safety_factor >= 2.0 ? "var(--green)" : (ss.safety_factor >= 1.3 ? "var(--orange)" : "#f87171");

  el("hudLiveFlow").textContent =
    `OIL: ${fs.oil_pressure_front_bar}→${fs.oil_pressure_rear_bar} bar (${fs.oil_flow_Lmin} L/min) | WATER: ${fs.coolant_flow_Lmin} L/min @ ${fs.coolant_press_bar} bar${fs.coolant_leak_Lmin > 0 ? " [SEAL LEAK]" : ""} | BORE ΔD: +${ts.bore_expansion_um} µm | SF: ${ss.safety_factor}`;

  el("physDetailBox").textContent = [
    `HOOP STRESS   : ${ss.hoop_stress_MPa} MPa | WEB: ${ss.web_stress_MPa} MPa | MAX: ${ss.max_stress_MPa} MPa`,
    `STATUS        : ${ss.status} | DAMAGE: ${ss.damage_pct}%${ss.crashed ? ` | ${ss.crash_reason}` : ""}`,
    `LINER TEMP    : ${ts.liner_temp_C} °C | COOLANT LEAK: ${fs.coolant_leak_Lmin} L/min`
  ].join("\n");

  if (el("tabBackend").classList.contains("active")) {
    el("backendOutJson").textContent = JSON.stringify(output, null, 2);
  }
}
