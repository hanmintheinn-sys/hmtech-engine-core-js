// src/builder.js — HM Builder boot + wiring (Steps 1–4).
// An EMPTY 3D world on load: renderer + camera + grid + axes + world
// badge, NO block, NO part. The palette adds parts one by one (Block —
// Custom Foundation 1Cyl 84x86 (Phase 1 generic default), Liner, Main
// Cap, Balancer, Bolt, Mount Pad); click selects, drag moves the
// selected part on the ground plane, Remove / Clear empty the scene.
// Live physics runs for the added Block only (block core +
// parameters.js + world ambient, Phase 1 defaults 2200 rpm / 95 bar /
// 1.2 bar coolant / 86 °C / 94 °C). No parameters live here — the core receives them via
// setContext, the world supplies ambient. One Block at a time (Step 1);
// the palette Block button disables while a Block exists.
//
// Part 4: every mutating action pushes an inverse onto the undo stack
// (src/builder/history.js, bound 50 from parameters.js phase1.builder):
// add / remove / drag-end move / scale change / clear / paste / plate
// switch / oil-cooler place. Undo reverses, redo re-applies; part ids,
// positions, scales and physics state round-trip exactly. Copy/paste
// duplicates the selected part with a NEW unique id at a grid offset
// (a copy is a lone part — no links carried; Block paste rejected).
// The timing gear plate (front/rear selector) and the oil cooler
// socket (front/rear gallery seat, SI-wired, undriven until fed) are
// scene-level fixtures: they live in appState.scene, NOT in blockRoot,
// so the boot scene stays empty (0 part meshes) until the user adds
// something. Keyboard: Ctrl+Z undo, Ctrl+Shift+Z / Ctrl+Y redo.

import { el, clamp } from "./utils.js";
import { appState } from "./state.js";
import { METAL_MATERIALS } from "./materials/index.js";
import { OIL_DENSITY_KG_M3 } from "./environment/fluids.js";
import { createViewport } from "./three/scene.js";
import { HMBlockPhysicsCore } from "./physics/block-core.js";
import { BLOCK_PHYSICS_PARAMS, DEFAULT_BLOCK_INPUT } from "./physics/parameters.js";
import { createWorld, worldToInput } from "./environment/world.js";
import { initParts, addPart, resetSlots, stagedMassReport, ensureStaged, duplicatePart, FOUNDATION_CONFIG } from "./builder/parts.js";
import { initBuilderDrag } from "./builder/drag.js";
import { initInspectorControls, selectBuilderPart } from "./builder/inspector.js";
import { createHistory, pushHistory, undoHistory, redoHistory, canUndo, canRedo } from "./builder/history.js";
import { createTimingPlateMesh, plateSeatForEnd } from "./builder/plate.js";
import { oilCoolerSeats, createOilCoolerSocket, feedOilCoolerSocket, createOilCoolerMesh } from "./builder/oil-cooler.js";

const BUILDER_PARAMS = BLOCK_PHYSICS_PARAMS.phase1.builder;
appState.history = createHistory(BUILDER_PARAMS.history_limit);

appState.world = createWorld(); // Phase 1 world default: STANDARD 101.325 kPa (AUNGPAN stays a preset only)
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
let clipboard = null; // copied part root (paste source), or null
let plateMesh = null; // timing gear plate mesh (scene-level), or null
let coolerMesh = null; // oil cooler mesh (scene-level), or null

function syncHistoryButtons() {
  el("btnUndo").disabled = !canUndo(appState.history);
  el("btnRedo").disabled = !canRedo(appState.history);
}

function updateCounts() {
  el("partCount").textContent = `${parts.length}`;
  el("hudParts").textContent = `PARTS: ${parts.length}`;
}

function updateBlockPhysics() {
  if (!hasBlock) {
    el("blkDisp").textContent = "—";
    el("blkOilP").textContent = "—";
    el("blkSf").textContent = "—";
    return;
  }
  const out = core.getLastOutput();
  const fs = out.fluid_state;
  if (!fs) return;
  const ss = out.structural_state;
  el("blkDisp").textContent = `${blockDisplacementL?.toFixed(3) ?? "—"} L`;
  el("blkOilP").textContent = `${fs.oil_pressure_front_bar} / ${fs.oil_pressure_rear_bar} bar`;
  // Heat rejected is DELETED in Phase 1 — this card shows SF now.
  el("blkSf").textContent = `SF ${ss.safety_factor} • ${ss.peak_firing_force_kN} kN`;
}

function setBlockContext() {
  const mr = stagedMassReport();
  blockDisplacementL = mr.displacement_L;
  core.setContext({
    config: FOUNDATION_CONFIG,
    massReport: mr,
    material: METAL_MATERIALS[FOUNDATION_CONFIG.material],
    params: BLOCK_PHYSICS_PARAMS,
    world: appState.world,
    blockMeta: ensureStaged().blockMeta
  });
  core.step(0.016);
  updateBlockPhysics();
}

// --- Scene mutation internals (no history) -------------------------------
function addPartInternal(kind, root) {
  parts.push(root);
  if (kind === "block") {
    hasBlock = true;
    el("palBlock").disabled = true;
    setBlockContext();
  }
  selectBuilderPart(root);
  updateCounts();
}

function removePartInternal(root) {
  const i = parts.indexOf(root);
  if (i < 0) return -1;
  parts.splice(i, 1);
  root.parent?.remove(root);
  if (clipboard === root) clipboard = null;
  if (root.userData.partKind === "block") {
    hasBlock = false;
    el("palBlock").disabled = false;
    updateBlockPhysics();
  }
  selectBuilderPart(null);
  updateCounts();
  return i;
}

function afterAdd(kind, root) {
  addPartInternal(kind, root);
  const added = root;
  const parent = root.parent;
  pushHistory(appState.history, `add ${added.name}`,
    () => { removePartInternal(added); syncHistoryButtons(); },
    () => { if (parent) parent.add(added); addPartInternal(kind, added); syncHistoryButtons(); });
  syncHistoryButtons();
}

function removePart(root) {
  const idx = parts.indexOf(root);
  if (idx < 0) return;
  const kind = root.userData.partKind;
  const parent = root.parent;
  removePartInternal(root);
  pushHistory(appState.history, `remove ${root.name}`,
    () => {
      if (parent) parent.add(root);
      parts.splice(Math.min(idx, parts.length), 0, root);
      if (kind === "block") {
        hasBlock = true;
        el("palBlock").disabled = true;
        setBlockContext();
      }
      selectBuilderPart(root);
      updateCounts();
      syncHistoryButtons();
    },
    () => { removePartInternal(root); syncHistoryButtons(); });
  syncHistoryButtons();
}

function onRemove() {
  const sel = appState.selectedPart;
  if (sel) removePart(sel.mesh);
}

// --- Clear (undoable: one undo restores everything) -----------------------
function snapshotBuilder() {
  return {
    parts: [...parts],
    hasBlock,
    plateEnd: appState.plateSeat?.end ?? "",
    coolerSeatId: appState.oilCooler?.seatId ?? null
  };
}

function clearSceneInternal() {
  for (const root of [...parts]) root.parent?.remove(root);
  parts.length = 0;
  hasBlock = false;
  el("palBlock").disabled = false;
  setPlateInternal("");
  setCoolerInternal(null);
  resetSlots();
  selectBuilderPart(null);
  updateBlockPhysics();
  updateCounts();
}

function restoreBuilderSnapshot(snap) {
  // Re-attach each part to its recorded parent (the palette added
  // singles to a Layer_* group under blockRoot, the Block to blockRoot).
  for (const root of snap.parts) {
    const layer = root.userData.layer;
    if (layer && layer !== "all") {
      const grp = appState.blockRoot.children.find((c) => c.name === `Layer_${layer}`);
      if (grp) grp.add(root); else appState.blockRoot.add(root);
    } else {
      appState.blockRoot.add(root);
    }
    parts.push(root);
  }
  if (snap.hasBlock) {
    hasBlock = true;
    el("palBlock").disabled = true;
    setBlockContext();
  }
  if (snap.plateEnd) setPlateInternal(snap.plateEnd);
  if (snap.coolerSeatId) setCoolerInternal(snap.coolerSeatId);
  updateCounts();
  updateBlockPhysics();
}

function onClear() {
  const snap = snapshotBuilder();
  clearSceneInternal();
  pushHistory(appState.history, "clear",
    () => { clearSceneInternal(); restoreBuilderSnapshot(snap); syncHistoryButtons(); syncPlateUI(); syncCoolerUI(); },
    () => { clearSceneInternal(); syncHistoryButtons(); syncPlateUI(); syncCoolerUI(); });
  syncHistoryButtons();
  syncPlateUI();
  syncCoolerUI();
}

// --- Drag-end move (one entry per drag) ------------------------------------
function onDragEnd(root, from, to) {
  pushHistory(appState.history, `move ${root.name}`,
    () => {
      root.position.copy(from.pos);
      root.userData.socketId = from.socketId;
      selectBuilderPart(root);
      syncHistoryButtons();
    },
    () => {
      root.position.copy(to.pos);
      root.userData.socketId = to.socketId;
      selectBuilderPart(root);
      syncHistoryButtons();
    });
  syncHistoryButtons();
}

// --- Copy / paste ------------------------------------------------------------
function onCopy() {
  const sel = appState.selectedPart;
  if (!sel) return;
  clipboard = sel.mesh;
  el("statusMsg").textContent = `COPY ${sel.name}`;
}

function onPaste() {
  if (!clipboard) return;
  const res = duplicatePart(clipboard, BUILDER_PARAMS.copy_offset_mm);
  if (!res.ok) {
    el("statusMsg").textContent = res.reason; // e.g. "one Block at a time"
    return;
  }
  const clone = res.root;
  const parent = clipboard.parent ?? appState.blockRoot;
  parent.add(clone);
  const kind = clone.userData.partKind;
  addPartInternal(kind, clone);
  pushHistory(appState.history, `paste ${clone.name}`,
    () => { removePartInternal(clone); syncHistoryButtons(); },
    () => { parent.add(clone); addPartInternal(kind, clone); syncHistoryButtons(); });
  el("statusMsg").textContent = `PASTE ${clone.name}`;
  syncHistoryButtons();
}

// --- Timing gear plate (front / rear) ---------------------------------------
function setPlateInternal(end) {
  if (plateMesh) { plateMesh.parent?.remove(plateMesh); plateMesh = null; }
  if (!end) { appState.plateSeat = null; return; }
  const bm = ensureStaged().blockMeta;
  plateMesh = createTimingPlateMesh(FOUNDATION_CONFIG, bm, end, BUILDER_PARAMS);
  appState.scene.add(plateMesh);
  appState.plateSeat = plateSeatForEnd(bm, end, BUILDER_PARAMS);
  // NOTE: the builder holds no link registry, so there is no link to
  // re-solve here. The seat update IS the plate switch; the link-end
  // update is movePlateLinks() (src/builder/plate.js), proven by the
  // Part 4 harness against a registry that references timing_plate_gear,
  // and wired into the Connect UI seat table (src/ui/connect.js).
}

function syncPlateUI() {
  const seat = appState.plateSeat;
  el("plateEnd").value = seat?.end ?? "";
  el("plateSeat").textContent = seat ? `${seat.id} · ${seat.end} · ${seat.teeth}T` : "—";
}

function onPlateChange(end) {
  const prev = appState.plateSeat?.end ?? "";
  if (end === prev) return;
  setPlateInternal(end);
  syncPlateUI();
  pushHistory(appState.history, `plate ${prev || "none"} -> ${end || "none"}`,
    () => { setPlateInternal(prev); syncPlateUI(); syncHistoryButtons(); },
    () => { setPlateInternal(end); syncPlateUI(); syncHistoryButtons(); });
  syncHistoryButtons();
}

// --- Oil cooler socket --------------------------------------------------------
function setCoolerInternal(seatId) {
  if (coolerMesh) { coolerMesh.parent?.remove(coolerMesh); coolerMesh = null; }
  if (!seatId) { appState.oilCooler = null; return; }
  const bm = ensureStaged().blockMeta;
  const seat = oilCoolerSeats(bm).find((s) => s.id === seatId);
  if (!seat) { appState.oilCooler = null; return; }
  const socket = createOilCoolerSocket(seat.id);
  coolerMesh = createOilCoolerMesh(seat, BUILDER_PARAMS);
  appState.scene.add(coolerMesh);
  appState.oilCooler = { seatId: seat.id, seatPos: seat.pos, socket, mesh: coolerMesh };
  // Feed from the live block output when a Block exists; otherwise the
  // socket stays undriven (nulls) — never fake values.
  if (hasBlock) {
    feedOilCoolerSocket(socket, core.getLastOutput(), core.input, OIL_DENSITY_KG_M3);
  }
}

function syncCoolerUI() {
  const oc = appState.oilCooler;
  el("coolerSeat").value = oc?.seatId ?? "";
  if (!oc) { el("coolerSI").textContent = "—"; return; }
  const q = oc.socket.quantities;
  el("coolerSI").textContent =
    (q.pressure_Pa === null)
      ? `${oc.seatId} · —`
      : `${oc.seatId} · ${(q.pressure_Pa / 1e5).toFixed(2)} bar · ${(q.mass_flow_kg_s).toFixed(4)} kg/s · ${q.temperature_K.toFixed(2)} K`;
}

function onCoolerPlace() {
  const seatId = el("coolerSeat").value;
  if (!seatId) return;
  const prev = appState.oilCooler?.seatId ?? null;
  if (seatId === prev) return;
  setCoolerInternal(seatId);
  syncCoolerUI();
  pushHistory(appState.history, `oil cooler ${prev ?? "none"} -> ${seatId}`,
    () => { setCoolerInternal(prev); syncCoolerUI(); syncHistoryButtons(); },
    () => { setCoolerInternal(seatId); syncCoolerUI(); syncHistoryButtons(); });
  syncHistoryButtons();
}

// --- Undo / redo ---------------------------------------------------------------
function doUndo() {
  const label = undoHistory(appState.history);
  if (label !== null) {
    // Selection is owned by the entry's own closure (a move re-selects
    // its part; a remove deselects); here only the readouts re-sync.
    updateCounts();
    updateBlockPhysics();
    syncPlateUI();
    syncCoolerUI();
    el("statusMsg").textContent = `UNDO ${label}`;
  }
  syncHistoryButtons();
}

function doRedo() {
  const label = redoHistory(appState.history);
  if (label !== null) {
    updateCounts();
    updateBlockPhysics();
    syncPlateUI();
    syncCoolerUI();
    el("statusMsg").textContent = `REDO ${label}`;
  }
  syncHistoryButtons();
}

// Palette.
for (const kind of ["block", "liner", "cap", "balancer", "bolt", "mount"]) {
  el(`pal${kind[0].toUpperCase() + kind.slice(1)}`).addEventListener("click", () => {
    afterAdd(kind, addPart(kind, appState.blockRoot));
  });
}

initBuilderDrag({ onSelect: selectBuilderPart, onDragEnd });
initInspectorControls({ onRemove, onClear, history: appState.history });

el("btnUndo").addEventListener("click", doUndo);
el("btnRedo").addEventListener("click", doRedo);
el("btnCopy").addEventListener("click", onCopy);
el("btnPaste").addEventListener("click", onPaste);
el("plateEnd").addEventListener("change", (e) => onPlateChange(e.target.value));
el("btnCoolerPlace").addEventListener("click", onCoolerPlace);
document.addEventListener("keydown", (e) => {
  if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA")) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); doUndo(); }
  else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) { e.preventDefault(); doRedo(); }
});

el("worldBadge").textContent =
  `WORLD ${appState.world.preset} · ${appState.world.ambient_C}°C · ${appState.world.ambient_kPa} kPa`;
el("statusMsg").textContent = "HM Builder — Step 1";
updateCounts();
updateBlockPhysics();
syncHistoryButtons();
syncPlateUI();
syncCoolerUI();

// Render loop: orbit + render; step the block core while a Block exists.
let lastMs = performance.now();
function renderLoop(now) {
  requestAnimationFrame(renderLoop);
  const dt = clamp((now - lastMs) / 1000, 0.001, 0.05);
  lastMs = now;
  if (hasBlock && !document.hidden) {
    core.step(dt);
    updateBlockPhysics();
    if (appState.oilCooler) {
      feedOilCoolerSocket(appState.oilCooler.socket, core.getLastOutput(), core.input, OIL_DENSITY_KG_M3);
      syncCoolerUI();
    }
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
