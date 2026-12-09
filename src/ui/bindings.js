// src/ui/bindings.js — all UI event wiring (basis §6, verbatim except the seams).
// initUI(deps) wires: cfg_* inputs -> rebuild, mirror balancer, layer
// toggles, view mode, preset grid, config JSON editor/import/export,
// physics sliders, backend push/pull, topbar tools, camera presets, panel
// tabs, mobile dock, mount-type selector + world preset (Part 3).
// deps: { rebuild(cfgInput), driveAndTelemetry(dt) } — supplied by main.js.
// The basis called buildEngineBlockFoundation() directly; here it goes
// through deps.rebuild() so readouts + physics + animation run after build.
// The external bridge lives in src/ui/bridge.js (HMFoundationEnv, merged
// in Part 3) — nothing here publishes a window bridge anymore.

import { el } from "../utils.js";
import { appState } from "../state.js";
import { syncFormFromConfig, readConfigFromForm, syncPhysicsSlidersFromInput, syncWorldUI } from "./readouts.js";
import { createWorld, worldToInput } from "../environment/world.js";
import { BLOCK_PHYSICS_PARAMS } from "../physics/parameters.js";
import { withMountType } from "../physics/mounts.js";
import { showToast } from "./toast.js";
import { focusBlock, applyWireframe, applyEdges } from "../three/view-tools.js";
import { triggerDownload, exportBlockGlb, exportBlockStl, exportFoundationManifest } from "../three/export.js";
import { parseRealEngineConfigJson } from "../config/parse.js";
import { REAL_ENGINE_PRESETS } from "../config/presets.js";
import { pushHistory } from "../builder/history.js";
import { syncUndoRedoButtons } from "./history-ui.js";
import { undoWorkbenchHistory, redoWorkbenchHistory } from "./drill.js";

export function initUI(deps) {
// Bind all cfg_* inputs to live rebuild
document.querySelectorAll('[id^="cfg_"]').forEach(inp => {
  inp.addEventListener("change", () => {
    const next = readConfigFromForm();
    deps.rebuild(next);
    syncFormFromConfig(appState.activeConfig);
  });
});

el("btnMirrorBal").addEventListener("click", () => {
  appState.activeConfig.bal2Y = appState.activeConfig.bal1Y;
  appState.activeConfig.bal2Z = -appState.activeConfig.bal1Z;
  syncFormFromConfig(appState.activeConfig);
  deps.rebuild(appState.activeConfig);
  showToast("Mirrored Balancer #2 symmetric to Balancer #1");
});

// Layer visibility toggles
["casting", "liners", "caps", "bolts", "water", "oil", "flow", "hardpoints"].forEach(ln => {
  el(`vis_${ln}`).addEventListener("change", e => {
    appState.uiState.layers[ln] = e.target.checked;
    if (appState.buildState.layers[ln]) appState.buildState.layers[ln].visible = e.target.checked;
  });
});

// View mode (Solid / X-Ray / Glass Shell)
function applyCastingAppearance() {
  const isTrans = appState.uiState.viewMode !== "solid";
  const op = appState.uiState.viewMode === "glass" ? 0.12 : (appState.uiState.viewMode === "xray" ? appState.uiState.castingOpacity : 1.0);
  appState.buildState.castingMaterials.forEach((m, i) => {
    m.transparent = isTrans;
    m.opacity = i === 0 ? op : Math.min(1.0, op + 0.18);
    m.depthWrite = !isTrans;
    m.needsUpdate = true;
  });
}
el("viewModeSel").addEventListener("change", e => { appState.uiState.viewMode = e.target.value; applyCastingAppearance(); });
el("castOpacSlider").addEventListener("input", e => {
  appState.uiState.castingOpacity = Number(e.target.value);
  el("castOpacVal").textContent = appState.uiState.castingOpacity.toFixed(2);
  if (appState.uiState.viewMode === "solid") { appState.uiState.viewMode = "xray"; el("viewModeSel").value = "xray"; }
  applyCastingAppearance();
});
el("flowSizeSlider").addEventListener("input", e => { appState.uiState.flowParticleSize = Number(e.target.value); });

// Real Engine Presets Grid
el("realPresetGrid").innerHTML = REAL_ENGINE_PRESETS.map(p =>
  `<button class="preset-btn" data-preset="${p.key}"><strong>${p.label}</strong><span>${p.sub}</span></button>`
).join("");
el("realPresetGrid").addEventListener("click", e => {
  const b = e.target.closest("[data-preset]"); if (!b) return;
  const p = REAL_ENGINE_PRESETS.find(x => x.key === b.dataset.preset);
  if (!p) return;
  syncFormFromConfig(p.config);
  deps.rebuild(p.config);
  focusBlock();
  showToast(`Loaded Real Engine Preset: ${p.label}`);
});

// Real Engine Config JSON Reader (supports both flat block config and nested HMTECH 02_config / Twin formats!)
el("btnApplyCfgJson").addEventListener("click", () => {
  try {
    const parsed = parseRealEngineConfigJson(JSON.parse(el("cfgJsonEditor").value));
    syncFormFromConfig(parsed);
    deps.rebuild(parsed);
    focusBlock();
    showToast(`Applied Engine Config: ${appState.activeConfig.engine_name}`);
  } catch (err) { showToast(`Config JSON Error: ${err.message}`); }
});
el("btnSyncCfgJson").addEventListener("click", () => { el("cfgJsonEditor").value = JSON.stringify(appState.activeConfig, null, 2); });
el("btnImportCfgFile").addEventListener("click", () => { el("hiddenCfgInput").value = ""; el("hiddenCfgInput").click(); });
el("hiddenCfgInput").addEventListener("change", e => {
  const f = e.target.files?.[0]; if (!f) return;
  const r = new FileReader();
  r.onload = ev => {
    try {
      const parsed = parseRealEngineConfigJson(JSON.parse(ev.target.result));
      syncFormFromConfig(parsed);
      deps.rebuild(parsed);
      focusBlock();
      showToast(`Imported Real Engine Config: ${f.name}`);
    } catch (err) { showToast(`Import Error: ${err.message}`); }
  };
  r.readAsText(f);
});
el("btnExportCfgFile").addEventListener("click", () => {
  triggerDownload(new Blob([JSON.stringify(appState.activeConfig, null, 2)], { type: "application/json" }), `${appState.activeConfig.engine_name}_config.json`);
  showToast("Saved real engine config JSON");
});

// Physics input slider bindings (Phase 1 simInput — no load_pct, no
// vibration toggle, no thermal exaggeration; the ids match workbench.html).
[["in_rpm", "rpm"], ["in_cpress", "coolant_press_bar"], ["in_pmax", "peak_press_bar"], ["in_tcool", "coolant_temp_C"], ["in_toil", "oil_temp_C"]].forEach(([domId, key]) => {
  const n = el(domId);
  if (!n) return;
  n.addEventListener("input", e => {
    appState.physicsCore.input[key] = Number(e.target.value);
    syncPhysicsSlidersFromInput(appState.physicsCore.input);
    if (!appState.uiState.simRunning) { appState.physicsCore.step(0.016); deps.driveAndTelemetry(0.016); }
  });
});

// Mount tilt test angle: DELETED in Part 2 — the typed test angle is
// superseded by the live mount step (src/physics/mounts.js), which tilts
// the block from the real weight + mount stiffness when a mount unbolts.

// Physics world / sandbox (the engine runs inside this world — switching
// the world re-fills the core's ambient from the world boundary). The
// preset switch KEEPS the fitted mount type (Part 3): the mount is a
// fitting, not part of the preset. The core's world reference is
// re-pointed (setContext merges) so the new ambient + mount type are
// what the next step actually reads.
el("worldPresetSel").addEventListener("change", e => {
  appState.world = createWorld(e.target.value, appState.world.mountType);
  appState.physicsCore.setContext({ world: appState.world });
  appState.physicsCore.pushInput(worldToInput(appState.world));
  syncWorldUI();
  if (!appState.uiState.simRunning) deps.driveAndTelemetry(0.016);
  showToast(`Physics world: ${appState.world.preset} — ${appState.world.ambient_C}°C, ${appState.world.ambient_kPa} kPa, air ${appState.world.air_density_kg_m3} kg/m³`);
});

// Mount type selector (Part 3): the fitted mount rebuilds the world with
// the same preset (rubber 0.232 mm / poly 0.081 mm / solid 0.022 mm
// deflection at the default reference, Part 2 measured). withMountType
// throws on an unknown type — a bad mount type is a config error, never
// a silent fallback to rubber. Part 4: the change pushes a history
// entry (undo restores the previous fitted mount).
function applyMountType(type) {
  appState.world = withMountType(appState.world, type, BLOCK_PHYSICS_PARAMS.phase1.mounts);
  appState.physicsCore.setContext({ world: appState.world });
  appState.physicsCore.pushInput(worldToInput(appState.world));
  syncWorldUI();
  if (!appState.uiState.simRunning) deps.driveAndTelemetry(0.016);
}
el("env_mountType").addEventListener("change", e => {
  const prev = appState.world.mountType;
  const next = e.target.value;
  if (next === prev) return;
  applyMountType(next);
  if (appState.history) {
    pushHistory(appState.history, `mount ${prev} -> ${next}`,
      () => { applyMountType(prev); el("env_mountType").value = prev; syncUndoRedoButtons(); },
      () => { applyMountType(next); el("env_mountType").value = next; syncUndoRedoButtons(); });
    syncUndoRedoButtons();
  }
});

// Undo / redo keys (Part 4): Ctrl+Z undo, Ctrl+Shift+Z / Ctrl+Y redo.
// Input/select/textarea targets are left alone (typing, not commands).
document.addEventListener("keydown", (e) => {
  if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA")) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); undoWorkbenchHistory(); }
  else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) { e.preventDefault(); redoWorkbenchHistory(); }
});

el("btnPushBackendIn").addEventListener("click", () => {
  try {
    const obj = JSON.parse(el("backendInJson").value);
    appState.physicsCore.pushInput(obj);
    deps.driveAndTelemetry(0.016);
    el("backendOutJson").textContent = JSON.stringify(appState.physicsCore.getLastOutput(), null, 2);
    showToast("Applied backend physics input packet");
  } catch (err) { showToast(`JSON Input Error: ${err.message}`); }
});
el("btnPullBackendIn").addEventListener("click", () => {
  el("backendInJson").value = JSON.stringify(appState.physicsCore.input, null, 2);
  el("backendOutJson").textContent = JSON.stringify(appState.physicsCore.getLastOutput(), null, 2);
});

// Topbar tools: Wireframe, Edges, IBL, Heatmap, Cutaway, Caliper, Focus
el("btnFocusBlock").addEventListener("click", focusBlock);

el("btnTopExportGlb").addEventListener("click", () => exportBlockGlb().catch(e => showToast(e.message)));
el("btnExportGlb").addEventListener("click", () => exportBlockGlb().catch(e => showToast(e.message)));
el("btnExportStl").addEventListener("click", () => { try { exportBlockStl(); } catch (e) { showToast(e.message); } });
el("btnExportFoundationJson").addEventListener("click", exportFoundationManifest);

el("btnRunGate").addEventListener("click", () => {
  const checks = [];
  const mr = appState.buildState.massReport;
  const out = appState.physicsCore.getLastOutput();
  checks.push({ ok: appState.buildState.hardpoints.cylinders.length === appState.activeConfig.cylCount, msg: `Cylinder Hardpoints: ${appState.buildState.hardpoints.cylinders.length}/${appState.activeConfig.cylCount}` });
  checks.push({ ok: mr.dry_mass_kg > 5 && mr.wet_mass_kg > mr.dry_mass_kg, msg: `Metal Mass Physics: Dry ${mr.dry_mass_kg} kg → Wet ${mr.wet_mass_kg} kg` });
  checks.push({ ok: appState.buildState.oilStreams.length >= appState.activeConfig.cylCount && appState.buildState.waterStreams.length >= appState.activeConfig.cylCount, msg: `Live Circuits: ${appState.buildState.oilStreams.length} Oil Pipes, ${appState.buildState.waterStreams.length} Water Streams` });
  checks.push({ ok: out.structural_state.safety_factor > 1.0 && out.thermal_state.bore_expansion_um > 0, msg: `Physics Core: ΔBore +${out.thermal_state.bore_expansion_um} µm, SF ${out.structural_state.safety_factor}` });
  el("gateReportHost").innerHTML = checks.map(c => `<div class="val-item ${c.ok ? "pass" : "fail"} mono">${c.ok ? "✓ PASS" : "✕ FAIL"} — ${c.msg}</div>`).join("");
  showToast(`Block Gate: ${checks.filter(x => x.ok).length}/${checks.length} PASS`);
});

// Camera preset buttons & panel tabs
document.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => {
  const t = appState.orbit.target.clone(), d = Math.max(appState.camera.position.distanceTo(t), 380);
  const map = {
    iso: [t.x+d*0.65, t.y+d*0.48, t.z+d*0.72], front: [t.x+d, t.y, t.z], rear: [t.x-d, t.y, t.z],
    intake: [t.x, t.y, t.z-d], exhaust: [t.x, t.y, t.z+d], top: [t.x, t.y+d, t.z+0.01], bottom: [t.x, t.y-d, t.z+0.01]
  };
  appState.camera.position.set(...map[b.dataset.view]); appState.orbit.update();
}));

const wireTabs = (attr) => document.querySelectorAll(`[data-${attr}]`).forEach(tab => tab.addEventListener("click", () => {
  const k = tab.dataset[attr.replace(/-([a-z])/g, (_, c) => c.toUpperCase())];
  document.querySelectorAll(`[data-${attr}]`).forEach(t => t.classList.toggle("active", t === tab));
  tab.closest("aside").querySelectorAll(".pane-section").forEach(s => s.classList.toggle("active", s.id.toLowerCase() === `tab${k}`.toLowerCase()));
  if (k === "backend") el("backendOutJson").textContent = JSON.stringify(appState.physicsCore.getLastOutput(), null, 2);
}));
wireTabs("left-tab"); wireTabs("right-tab");

document.querySelectorAll("[data-mob]").forEach(b => b.addEventListener("click", () => {
  const t = b.dataset.mob;
  document.querySelectorAll("[data-mob]").forEach(x => x.classList.toggle("active", x === b));
  el("panelLeft").classList.toggle("mob-open", t === "left");
  el("panelRight").classList.toggle("mob-open", t === "right");
}));
}

