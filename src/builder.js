// src/builder.js — HM Builder boot + wiring (Step 1).
// An EMPTY 3D world on load: renderer + camera + grid + axes + world
// badge, NO block, NO part. The palette adds parts one by one (Block —
// HMTECH-1CYL, Liner, Main Cap, Balancer, Bolt, Mount Pad); click selects,
// drag moves the selected part on the ground plane, Remove / Clear empty
// the scene. Live physics runs for the added Block only (block core +
// parameters.js + world ambient, bench defaults 2200 rpm / 65% / 115 bar
// / 82 °C / 95 °C). No parameters live here — the core receives them via
// setContext, the world supplies ambient. One Block at a time (Step 1);
// the palette Block button disables while a Block exists.

import { el, clamp } from "./utils.js";
import { appState } from "./state.js";
import { METAL_MATERIALS } from "./materials/index.js";
import { createViewport } from "./three/scene.js";
import { HMBlockPhysicsCore } from "./physics/block-core.js";
import { BLOCK_PHYSICS_PARAMS, DEFAULT_BLOCK_INPUT } from "./physics/parameters.js";
import { createWorld, worldToInput } from "./environment/world.js";
import { initParts, addPart, resetSlots, stagedMassReport, HM1CYL_CONFIG } from "./builder/parts.js";
import { initBuilderDrag } from "./builder/drag.js";
import { initInspectorControls, selectBuilderPart } from "./builder/inspector.js";

appState.world = createWorld("AUNGPAN");
appState.uiState.viewMode = "solid"; // builder view: solid casting (workbench default stays xray)
createViewport();
appState.blockRoot.name = "HM_BUILDER_ROOT";
initParts(appState.blockRoot);

const core = new HMBlockPhysicsCore({
  params: BLOCK_PHYSICS_PARAMS,
  input: { ...DEFAULT_BLOCK_INPUT, ...worldToInput(appState.world) }
});
appState.physicsCore = core;

const parts = []; // added part roots, in add order
let hasBlock = false;
let blockDisplacementL = null; // from the staged builder mass report

function updateCounts() {
  el("partCount").textContent = `${parts.length}`;
  el("hudParts").textContent = `PARTS: ${parts.length}`;
}

function updateBlockPhysics() {
  if (!hasBlock) {
    el("blkDisp").textContent = "—";
    el("blkOilP").textContent = "—";
    el("blkHeat").textContent = "—";
    return;
  }
  const out = core.getLastOutput();
  const fs = out.fluid_state;
  if (!fs) return;
  el("blkDisp").textContent = `${blockDisplacementL?.toFixed(3) ?? "—"} L`;
  el("blkOilP").textContent = `${fs.oil_pressure_front_bar} / ${fs.oil_pressure_rear_bar} bar`;
  el("blkHeat").textContent = `${fs.heat_rejected_kW} kW`;
}

function setBlockContext() {
  const mr = stagedMassReport();
  blockDisplacementL = mr.displacement_L;
  core.setContext({
    config: HM1CYL_CONFIG,
    massReport: mr,
    material: METAL_MATERIALS[HM1CYL_CONFIG.material],
    params: BLOCK_PHYSICS_PARAMS
  });
  core.step(0.016);
  updateBlockPhysics();
}

function afterAdd(kind, root) {
  parts.push(root);
  if (kind === "block") {
    hasBlock = true;
    el("palBlock").disabled = true;
    setBlockContext();
  }
  selectBuilderPart(root);
  updateCounts();
}

function removePart(root) {
  const i = parts.indexOf(root);
  if (i < 0) return;
  parts.splice(i, 1);
  root.parent?.remove(root);
  if (root.userData.partKind === "block") {
    hasBlock = false;
    el("palBlock").disabled = false;
    updateBlockPhysics();
  }
  selectBuilderPart(null);
  updateCounts();
}

function onRemove() {
  const sel = appState.selectedPart;
  if (sel) removePart(sel.mesh);
}

function onClear() {
  for (const root of [...parts]) root.parent?.remove(root);
  parts.length = 0;
  hasBlock = false;
  el("palBlock").disabled = false;
  resetSlots();
  selectBuilderPart(null);
  updateBlockPhysics();
  updateCounts();
}

// Palette.
for (const kind of ["block", "liner", "cap", "balancer", "bolt", "mount"]) {
  el(`pal${kind[0].toUpperCase() + kind.slice(1)}`).addEventListener("click", () => {
    afterAdd(kind, addPart(kind, appState.blockRoot));
  });
}

initBuilderDrag({ onSelect: selectBuilderPart });
initInspectorControls({ onRemove, onClear });

el("worldBadge").textContent =
  `WORLD ${appState.world.preset} · ${appState.world.ambient_C}°C · ${appState.world.ambient_kPa} kPa`;
el("statusMsg").textContent = "HM Builder — Step 1";
updateCounts();
updateBlockPhysics();

// Render loop: orbit + render; step the block core while a Block exists.
let lastMs = performance.now();
function renderLoop(now) {
  requestAnimationFrame(renderLoop);
  const dt = clamp((now - lastMs) / 1000, 0.001, 0.05);
  lastMs = now;
  if (hasBlock && !document.hidden) {
    core.step(dt);
    updateBlockPhysics();
  }
  appState.orbit.update();
  appState.renderer.render(appState.scene, appState.camera);
}
new ResizeObserver(() => {
  const host = el("viewportHost");
  const w = host.clientWidth || 300, h = host.clientHeight || 300;
  appState.camera.aspect = w / h; appState.camera.updateProjectionMatrix(); appState.renderer.setSize(w, h);
}).observe(el("viewportHost"));
requestAnimationFrame(renderLoop);
