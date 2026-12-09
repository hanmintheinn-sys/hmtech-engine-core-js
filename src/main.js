// src/main.js — app wiring + boot (Custom Foundation 1Cyl default, X-Ray Flow view).
// Wiring: createViewport -> physics core -> cutaway/caliper -> UI bindings
// -> rebuild(Custom 1Cyl) -> focus -> render loop. The render loop pauses the
// physics step when the tab is hidden (document.hidden, basis behaviour).
// rebuild() is the single post-build sequence the basis did at the end of
// buildEngineBlockFoundation: static readouts + physics step + animation +
// telemetry. Home deep-links (workbench.html#tabPhysics etc.) activate the
// matching panel tab at boot.

import * as THREE from "three";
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
import { createHistory } from "./builder/history.js";
import { worldState } from "./physics/world-state.js";
import { createWorld, worldToInput } from "./environment/world.js";
import { drive3DAnimation } from "./animation/flow.js";
import { updateAllStaticReadouts, syncFormFromConfig, updateLiveTelemetryUI, syncWorldUI, syncMountUI } from "./ui/readouts.js";
import { initUI } from "./ui/bindings.js";
import { installFoundationBridge } from "./ui/bridge.js";
import { initConnectMode, redrawLinks, syncLinkLines } from "./ui/connect.js";
import { initDrillBolt } from "./ui/drill.js";
import { showToast } from "./ui/toast.js";

function driveAndTelemetry(dt = 0.016) {
  const core = appState.physicsCore;
  const output = core.getLastOutput();
  syncBlockPose(); // floor-relative pose (Part 3) — see below
  syncLinkLines(); // socket-link lines follow the block pose
  drive3DAnimation({ dt, time: core.time, output, input: core.input, params: BLOCK_PHYSICS_PARAMS.phase1 });
  updateLiveTelemetryUI(output, core.input);
}

// FLOOR-RELATIVE POSE (Part 3 — closes the Part 2 pose gap): the
// workbench scene is floor-frame, so blockRoot.position IS the stepped
// body position (crank height above floorY) and rotation.x is the
// stepped roll. Fall / tilt / sag are now VISIBLE. The crank-at-origin
// Option-A frame is kept for EXPORTS only (export.js clones the
// layers, never blockRoot, so exports re-centre on the crank).
export function syncBlockPose() {
  if (appState.mountState?.body) {
    const b = appState.mountState.body;
    appState.blockRoot.position.set(b.position.x, b.position.y, b.position.z);
    appState.blockRoot.rotation.x = b.rotation.x;
  }
}

// Build the mount state for a fresh build: a detached body in FLOOR
// coordinates (crank at nominalCrankY above floorY), both mounts bolted
// (Phase 1 boot state), caps bolted, liner seated. localBottomY is the
// block's lowest point vs the crank, measured in the BLOCK-LOCAL frame:
// the root is temporarily un-posed (position + roll + scale cleared)
// for the measure, so the value is identical after a fall + rebuild —
// the old world-bbox-minus-Y measure moved ~0.1 mm with the settled
// roll (0.0019 rad over the block width), which is not a real change.
function buildMountState(st) {
  const bm = st.blockMeta;
  const root = appState.blockRoot;
  const savedPos = root.position.clone();
  const savedRot = root.rotation.clone();
  const savedScale = root.scale.clone();
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  root.scale.setScalar(1);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const localBottomY = box.isEmpty() ? -bm.skirtDepth : box.min.y;
  root.position.copy(savedPos);
  root.rotation.copy(savedRot);
  root.scale.copy(savedScale);
  root.updateMatrixWorld(true);
  return {
    body: {
      position: { x: 0, y: bm.nominalCrankY, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      vel: { x: 0, y: 0, z: 0 },
      rotVel: { x: 0, y: 0, z: 0 },
      localBottomY,
      grounded: false,
      dragging: false
    },
    boltedMounts: bm.mountSockets.map((s) => ({ side: s.localPos.z < 0 ? -1 : 1, z: s.localPos.z })),
    boltedCaps: bm.capSockets.length,
    hasSeatedWetLiner: true,
    blockMeta: bm
  };
}

function rebuild(cfgInput) {
  const st = buildEngineBlockFoundation(cfgInput);
  appState.mountState = buildMountState(st);
  appState.physicsCore.setContext({
    config: appState.activeConfig,
    massReport: st.massReport,
    material: METAL_MATERIALS[appState.activeConfig.material],
    params: BLOCK_PHYSICS_PARAMS,
    world: appState.world,
    worldState,
    blockMeta: st.blockMeta, // live-mount branch: without it the core takes
    mountState: appState.mountState // the bench path and the body never integrates
  });
  updateAllStaticReadouts();
  reapplyPartScales(); // stored part scales survive the rebuild (by name)
  syncMountUI(); // mounts + gravity moment + heavy side for the new build
  appState.physicsCore.step(0.016);
  driveAndTelemetry(0.016); // applies the floor-relative pose to blockRoot
  redrawLinks(); // socket-link lines re-drawn onto the new seats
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
    appState.physicsCore.step(dt, now);
    driveAndTelemetry(dt);
  }
  appState.orbit.update();
  appState.renderer.render(appState.scene, appState.camera);
}

// Boot with the Phase 1 generic default — Custom_Foundation_1Cyl 84x86
// (Closed Deck, X-Ray Flow View). Twin-independence: no Twin values.
// The physics world (sandbox) defaults to STANDARD (createWorld() with
// no argument); its ambient fills the core's input packet across the
// world boundary. The core holds no parameters of its own —
// BLOCK_PHYSICS_PARAMS is handed in via setContext.
appState.world = createWorld();
appState.history = createHistory(BLOCK_PHYSICS_PARAMS.phase1.builder.history_limit); // Part 4 undo/redo stack
createViewport();
appState.physicsCore = new HMBlockPhysicsCore({
  params: BLOCK_PHYSICS_PARAMS,
  input: { ...DEFAULT_BLOCK_INPUT, ...worldToInput(appState.world) }
});
initCutaway();
initCaliper();
initPicker(); // click a part / joint / socket on the 3D model -> inspector
initConnectMode(); // Connect mode: click socket A, click socket B, link (Part 3)
initDrillBolt(); // Drill + bolt modes + Repair/Reset + undo/redo buttons (Part 4)
initUI({ rebuild, driveAndTelemetry });
// Phase 1 bridge (HMFoundationEnv) — merged in Part 3: it now covers
// the old HMBlockPhysicsCore bridge's methods too (COORDINATE_STANDARD,
// loadEngineConfig, getFoundationHardpoints, getMassAndInertia), so the
// old bridge is retired; see src/ui/bridge.js.
installFoundationBridge({
  getCore: () => appState.physicsCore,
  getWorld: () => appState.world,
  getWorldState: () => worldState,
  getConfig: () => appState.activeConfig,
  getMountState: () => appState.mountState,
  getBuildState: () => appState.buildState,
  syncForm: (parsed) => syncFormFromConfig(parsed),
  drive: (dt) => driveAndTelemetry(dt),
  rebuild
});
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
