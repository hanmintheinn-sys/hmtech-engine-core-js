// src/bench.js — HM Bench page boot + wiring (bench.html).
// The bench is where the engine runs INSIDE the physics world/sandbox:
// world -> input packet -> block core -> live physics + SI sockets.
// No THREE here: the bench is physics, not 3D (the 3D lives in the
// workbench). No parameters live here either — the core receives them via
// setContext, the world supplies ambient, and sockets carry SI only.
//
// Mass / CG / inertia are the BUILDER's (workbench, from mesh volumes).
// This page computes displacement from the config by pure maths
// (cylinders × π/4 × bore² × stroke) and leaves the mass fields null —
// never invented. The bench does not display mass.

import { el } from "./utils.js";
import { HMBlockPhysicsCore } from "./physics/block-core.js";
import { BLOCK_PHYSICS_PARAMS, DEFAULT_BLOCK_INPUT } from "./physics/parameters.js";
import { createWorld, worldToInput } from "./environment/world.js";
import { blockSocketsFromOutput } from "./physics/sockets.js";
import { REAL_ENGINE_PRESETS } from "./config/presets.js";
import { sanitizeConfig } from "./config/sanitize.js";
import { METAL_MATERIALS } from "./materials/index.js";

// Displacement (L) from config — pure maths, no builder, no THREE.
// Volume in m³ (bore/stroke in m) × 1000 = litres. A missing ×1000 here
// silently shrinks displacement 1000× (0.003 L for 1KD) and with it the
// heat-rejection, coolant ΔT and liner/deck temperatures — caught by the
// live browser check 2026-12-09 (bench showed heat 0.5 kW, ΔT +0.1 °C).
function displacement_L(cfg) {
  return (cfg.cylCount * Math.PI * Math.pow(cfg.bore / 1000, 2) * (cfg.stroke / 1000)) / 4 * 1000;
}

let world = createWorld(); // Phase 1 world default: STANDARD 101.325 kPa (AUNGPAN stays a preset only)
// Default engine is Phase 1's generic config — Custom_Foundation_1Cyl
// 84x86 (Twin-independence: no Twin values on this page).
const DEFAULT_PRESET = REAL_ENGINE_PRESETS.find((p) => p.key === "custom_foundation_1cyl");
let config = sanitizeConfig(DEFAULT_PRESET.config);
let simRunning = true;

const core = new HMBlockPhysicsCore({
  params: BLOCK_PHYSICS_PARAMS,
  input: { ...DEFAULT_BLOCK_INPUT, ...worldToInput(world) }
});

function applyConfig(cfg) {
  config = sanitizeConfig(cfg);
  core.setContext({
    config,
    massReport: {
      displacement_L: displacement_L(config),
      dry_mass_kg: null, wet_mass_kg: null, cg_mm: null, inertia_kg_m2: null
    },
    material: METAL_MATERIALS[config.material],
    params: BLOCK_PHYSICS_PARAMS,
    world
  });
  el("benchEngineBadge").textContent = config.engine_name.replace(/_/g, " ").slice(0, 18);
  el("benchDisp").textContent = `${displacement_L(config).toFixed(3)} L`;
  stepAndRender(0.016);
}

function renderWorld() {
  el("statusWorld").textContent = world.preset;
  el("worldBadge").textContent = world.preset;
  el("benchWorldSel").value = world.preset;
  el("benchWorldAmbient").textContent = `${world.ambient_C} °C`;
  el("benchWorldPress").textContent = `${world.ambient_kPa} kPa`;
  el("benchWorldDensity").textContent = `${world.air_density_kg_m3} kg/m³`;
  el("benchWorldGravity").textContent = `${world.gravity_m_s2.toFixed(2)} m/s²`;
  el("benchWorldHumidity").textContent = world.humidity_pct === null ? "GAP" : `${world.humidity_pct} %`;
  el("benchWorldIn").textContent = `${core.input.ambient_C} °C`;
}

function renderSockets() {
  const socks = blockSocketsFromOutput(core.getLastOutput(), core.input);
  const oil = socks.oil_gallery.quantities;
  const cool = socks.coolant_jacket.quantities;
  el("sockOilPart").textContent = socks.oil_gallery.part;
  el("sockOilQ").innerHTML =
    `pressure <b>${oil.pressure_Pa.toLocaleString()} Pa</b> · ` +
    `mass flow <b>${oil.mass_flow_kg_s.toFixed(4)} kg/s</b> · ` +
    `temperature <b>${oil.temperature_K.toFixed(2)} K</b>`;
  el("sockCoolPart").textContent = socks.coolant_jacket.part;
  el("sockCoolQ").innerHTML =
    `pressure <b>${cool.pressure_Pa === null ? "GAP" : cool.pressure_Pa.toLocaleString() + " Pa"}</b> · ` +
    `mass flow <b>${cool.mass_flow_kg_s.toFixed(4)} kg/s</b> · ` +
    `temperature <b>${cool.temperature_K.toFixed(2)} K</b>`;
  const drive = socks.cylinder_drive.quantities;
  el("sockDriveQ").textContent =
    `torque ${drive.torque_Nm ?? "—"} · angle ${drive.angle_rad ?? "—"} · speed ${drive.speed_rad_s ?? "—"} (awaits the engine core, STUB)`;
}

function renderPhysics() {
  const out = core.getLastOutput();
  if (!out.fluid_state) return;
  const fs = out.fluid_state, ts = out.thermal_state, ss = out.structural_state;
  el("benchOilP").textContent = `${fs.oil_pressure_front_bar} / ${fs.oil_pressure_rear_bar} bar`;
  el("benchOilQ").textContent = `${fs.oil_flow_Lmin} L/min • ${fs.oil_viscosity_mPas} cP`;
  el("benchWatQ").textContent = fs.coolant_leak_Lmin > 0
    ? `LEAK ${fs.coolant_leak_Lmin} L/min` : `${fs.coolant_flow_Lmin} L/min @ ${fs.coolant_press_bar} bar`;
  el("benchTemp").textContent = `${core.input.coolant_temp_C}° / ${core.input.oil_temp_C} °C`;
  el("benchExp").textContent = `+${ts.bore_expansion_um} µm`;
  el("benchSf").textContent = `${ss.peak_firing_force_kN} kN • SF ${ss.safety_factor}`;
  // Heat rejected / Reynolds / deck temps are DELETED in Phase 1 —
  // this card now shows structural status + damage instead.
  el("benchHeat").textContent = `${ss.status} • ${ss.damage_pct}% dmg`;
  renderSockets();
}

function stepAndRender(dt) {
  core.step(dt);
  renderPhysics();
}

// --- Wiring ---
el("benchEngineSel").innerHTML = REAL_ENGINE_PRESETS.map(
  (p) => `<option value="${p.key}">${p.label} — ${p.sub}</option>`
).join("");
el("benchEngineSel").value = DEFAULT_PRESET.key;
el("benchEngineSel").addEventListener("change", (e) => {
  const p = REAL_ENGINE_PRESETS.find((x) => x.key === e.target.value);
  if (p) applyConfig(p.config);
});

el("benchWorldSel").addEventListener("change", (e) => {
  world = createWorld(e.target.value);
  core.setContext({ world });
  core.pushInput(worldToInput(world));
  renderWorld();
  renderPhysics();
});

// Phase 1 simInput sliders — no load_pct, no vibration toggle.
[["benchInRpm", "rpm", "benchLblRpm", (v) => `${Math.round(v)}`],
 ["benchInPmax", "peak_press_bar", "benchLblPmax", (v) => `${Math.round(v)} bar`],
 ["benchInCpress", "coolant_press_bar", "benchLblCpress", (v) => `${Number(v).toFixed(1)} bar`],
 ["benchInTcool", "coolant_temp_C", "benchLblTcool", (v) => `${Math.round(v)} °C`],
 ["benchInToil", "oil_temp_C", "benchLblToil", (v) => `${Math.round(v)} °C`]].forEach(([domId, key, lblId, fmt]) => {
  el(domId).addEventListener("input", (e) => {
    core.input[key] = Number(e.target.value);
    el(lblId).textContent = fmt(core.input[key]);
    if (!simRunning) stepAndRender(0.016);
  });
});

el("benchRunBtn").addEventListener("click", () => {
  simRunning = !simRunning;
  el("benchRunBtn").textContent = simRunning ? "⏸ Sim: ON" : "▶ Sim: OFF";
  el("benchRunBtn").classList.toggle("active", simRunning);
});

// Boot: world -> core -> first step -> render. rAF loop pauses when hidden.
applyConfig(config);
renderWorld();
let lastMs = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(Math.max((now - lastMs) / 1000, 0.001), 0.05);
  lastMs = now;
  if (simRunning && !document.hidden) stepAndRender(dt);
}
requestAnimationFrame(loop);
