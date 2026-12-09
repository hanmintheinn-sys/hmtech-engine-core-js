// src/main.js — app wiring + boot (1KD-FTV default, X-Ray Flow view).
// Wiring: createViewport -> physics core -> cutaway/caliper -> UI bindings
// -> rebuild(1KD) -> focus -> render loop. The render loop pauses the
// physics step when the tab is hidden (document.hidden, basis behaviour).
// rebuild() is the single post-build sequence the basis did at the end of
// buildEngineBlockFoundation: static readouts + physics step + animation +
// telemetry. Home deep-links (workbench.html#tabPhysics etc.) activate the
// matching panel tab at boot.

import { el, clamp } from "./utils.js";
import { appState } from "./state.js";
import { METAL_MATERIALS } from "./materials/index.js";
import { createViewport } from "./three/scene.js";
import { initCutaway } from "./three/cutaway.js";
import { initCaliper } from "./three/caliper.js";
import { initPicker, reapplyPartScales } from "./three/pick.js";
import { focusBlock } from "./three/view-tools.js";
import { buildEngineBlockFoundation } from "./geometry/block-builder.js";
import { HMBlockPhysicsCore } from "./physics/block-core.js";
import { BLOCK_PHYSICS_PARAMS, DEFAULT_BLOCK_INPUT } from "./physics/parameters.js";
import { createWorld, worldToInput } from "./environment/world.js";
import { drive3DAnimation } from "./animation/flow.js";
import { updateAllStaticReadouts, syncFormFromConfig, updateLiveTelemetryUI, syncWorldUI, syncMountUI } from "./ui/readouts.js";
import { applyMountTilt } from "./three/tilt.js";
import { initUI } from "./ui/bindings.js";
import { showToast } from "./ui/toast.js";

function driveAndTelemetry(dt = 0.016) {
  const core = appState.physicsCore;
  const output = core.getLastOutput();
  drive3DAnimation({ dt, time: core.time, output, input: core.input });
  updateLiveTelemetryUI(output, core.input);
}

function rebuild(cfgInput) {
  const st = buildEngineBlockFoundation(cfgInput);
  appState.physicsCore.setContext({
    config: appState.activeConfig,
    massReport: st.massReport,
    material: METAL_MATERIALS[appState.activeConfig.material],
    params: BLOCK_PHYSICS_PARAMS
  });
  updateAllStaticReadouts();
  reapplyPartScales(); // stored part scales survive the rebuild (by name)
  syncMountUI(); // mounts + gravity moment + heavy side for the new build
  applyMountTilt(appState.tilt.angleDeg); // re-apply the test angle about the new axis
  appState.physicsCore.step(0.016);
  driveAndTelemetry(0.016);
  return st;
}

const HASH_TABS = {
  tabArch: ["left-tab", "arch", "left"], tabAux: ["left-tab", "aux", "left"],
  tabFluid: ["left-tab", "fluid", "left"], tabPresets: ["left-tab", "presets", "left"],
  tabPhysics: ["right-tab", "physics", "right"], tabMetal: ["right-tab", "metal", "right"],
  tabBackend: ["right-tab", "backend", "right"], tabExport: ["right-tab", "export", "right"],
  tabPart: ["right-tab", "part", "right"]
};
function activateHashTab() {
  const entry = HASH_TABS[(location.hash || "").slice(1)];
  if (!entry) return;
  const [attr, key, side] = entry;
  const btn = document.querySelector(`[data-${attr}="${key}"]`);
  if (btn) btn.click();
  if (side === "left") el("panelLeft").classList.add("mob-open");
  else el("panelRight").classList.add("mob-open");
}

let lastMs = performance.now();
function renderLoop(now) {
  requestAnimationFrame(renderLoop);
  const dt = clamp((now - lastMs) / 1000, 0.001, 0.05);
  lastMs = now;
  if (appState.uiState.simRunning && !document.hidden) {
    appState.physicsCore.step(dt);
    driveAndTelemetry(dt);
  }
  appState.orbit.update();
  appState.renderer.render(appState.scene, appState.camera);
}

// Boot with Toyota 1KD-FTV 3.0L CRDi I4 (Closed Deck, Dual Balancers, Oil Jets, X-Ray Flow View)
// The physics world (sandbox) is AUNGPAN by default; its ambient fills the
// core's input packet across the world boundary. The core holds no
// parameters of its own — BLOCK_PHYSICS_PARAMS is handed in via setContext.
appState.world = createWorld("AUNGPAN");
createViewport();
appState.physicsCore = new HMBlockPhysicsCore({
  params: BLOCK_PHYSICS_PARAMS,
  input: { ...DEFAULT_BLOCK_INPUT, ...worldToInput(appState.world) }
});
initCutaway();
initCaliper();
initPicker(); // click a part / joint / socket on the 3D model -> inspector
initUI({ rebuild, driveAndTelemetry });
syncFormFromConfig(appState.activeConfig);
rebuild(appState.activeConfig);
syncWorldUI();
focusBlock();
activateHashTab();
new ResizeObserver(() => {
  const host = el("viewportHost");
  const w = host.clientWidth || 300, h = host.clientHeight || 300;
  appState.camera.aspect = w / h; appState.camera.updateProjectionMatrix(); appState.renderer.setSize(w, h);
}).observe(el("viewportHost"));
requestAnimationFrame(renderLoop);
showToast(`HM Engine Block Foundation Pro Ready — ${appState.activeConfig.engine_name} X-Ray Flow Active`);
