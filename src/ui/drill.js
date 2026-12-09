// src/ui/drill.js — DRILL + BOLT MODES + WORKBENCH RESET (Part 4).
// Wires the workbench mode buttons the Phase 1 file left waiting
// ("Drill/bolt behaviours land in Part 4", workbench.html):
//   Drill mode (key 2): click the block -> the click point (block-local)
//     + the drill form (thread / depth / torque) + the kind select
//     (cam / balancer / general) go through the 5-guard drill solver
//     (src/physics/drill-solver.js). A valid hole is drilled: the hole
//     record joins the registry (worldState.drilledHoles) AND becomes
//     a socket of the matching kind — a cam hole and a balancer hole
//     each become a gear socket (cam_hole_N / balancer_hole_N, the
//     rotating-shaft drive); a general threaded hole is not a drive and
//     gets no socket. An invalid spot is rejected with the solver's
//     EXACT reason string (shown in the solver log, nothing invented).
//   Bolt mode (key 3): click a drilled hole -> bolt / unbolt it (the
//     bolt visual toggles). Bolt All bolts every hole; Unbolt All
//     unbolts every hole AND unbolts the mounts (the block drops —
//     "Unbolt All (Drop!)").
//   Repair/Reset (topbar): clears links + drilled holes + damage and
//     re-seats + re-bolts the block (the world registry back to boot
//     state, blockMeta kept — the block itself is not cleared).
// Every action above pushes an inverse onto the workbench history
// (appState.history, created by main.js); undo/redo restore ids,
// links and physics state exactly. Info only on click; labels +
// values only, no prose, no emojis.

import * as THREE from "three";
import { el } from "../utils.js";
import { appState } from "../state.js";
import {
  worldState, addDrilledHole, logDrill,
  snapshotWorldState, restoreWorldState
} from "../physics/world-state.js";
import { evaluateDrillCandidate } from "../physics/drill-solver.js";
import { BLOCK_PHYSICS_PARAMS } from "../physics/parameters.js";
import { buildDrilledHoleVisual } from "../geometry/part-generators.js";
import { pushHistory, undoHistory, redoHistory } from "../builder/history.js";
import { snapshotMountState, restoreMountState } from "../physics/mounts.js";
import { repairStructure } from "../physics/structural.js";
import { removeLink, listLinks } from "../physics/socket-links.js";
import { redrawLinks } from "./connect.js";
import { syncMountUI, syncWorldUI } from "./readouts.js";
import { syncUndoRedoButtons } from "./history-ui.js";

const DRILL = BLOCK_PHYSICS_PARAMS.phase1.drill;

export const DRILL_KINDS = Object.freeze(["cam", "balancer", "general"]);

// Socket id for a drilled hole of a kind (null = no socket: a general
// threaded hole is not a drive).
export function holeSocketId(kind, seq) {
  if (kind === "cam") return `cam_hole_${seq}`;
  if (kind === "balancer") return `balancer_hole_${seq}`;
  return null;
}

function holesGroup() {
  return appState.buildState?.blockMeta?.layers?.holesGrp ?? null;
}

function clampDrillForm() {
  const diam = Number(el("drill_size").value) || DRILL.thread_default_mm;
  const depth = Math.min(DRILL.depth_max_mm, Math.max(DRILL.depth_min_mm, Number(el("drill_depth").value) || DRILL.depth_default_mm));
  const torque = Math.min(DRILL.torque_max_Nm, Math.max(DRILL.torque_min_Nm, Number(el("drill_torque").value) || DRILL.torque_default_Nm));
  const kind = DRILL_KINDS.includes(el("drill_kind").value) ? el("drill_kind").value : "general";
  return { diam, depth, torque, kind };
}

// Rebuild the hole visuals from the registry (undo/redo/reset path).
export function syncHoleVisuals() {
  const grp = holesGroup();
  if (!grp) return;
  for (const c of [...grp.children]) {
    if (c.userData?.drilledHoleId) grp.remove(c);
  }
  for (const hole of worldState.drilledHoles) {
    const visual = hole.visualGroup ?? buildDrilledHoleVisual(hole);
    hole.visualGroup = visual;
    if (hole.boltVisual) hole.boltVisual.visible = Boolean(hole.bolted);
    grp.add(visual);
  }
}

// Solver log + hole count (the drill tab; labels + values only).
export function syncDrillUI() {
  el("drilledCount").textContent = `${worldState.drilledHoles.length}`;
  el("drillLogHost").innerHTML = worldState.drillLog.map((e) =>
    `<div class="val-item ${e.ok ? "pass" : "fail"} mono">${e.ok ? "✓" : "✕"} ${e.msg}</div>`).join("");
}

function removeHole(hole) {
  const i = worldState.drilledHoles.indexOf(hole);
  if (i >= 0) worldState.drilledHoles.splice(i, 1);
  if (hole.visualGroup) hole.visualGroup.parent?.remove(hole.visualGroup);
}

function readdHole(hole) {
  worldState.drilledHoles.push(hole);
  const grp = holesGroup();
  if (grp && hole.visualGroup) grp.add(hole.visualGroup);
}

// Drill one hole at a block-local point/normal. The same function the
// click handler calls — the harness calls it directly with measured
// points. Returns { ok, hole } or { ok: false, reason } (the solver's
// exact reason string; a failed drill stores nothing).
export function drillAtLocalPoint(point, normal, kind = "general") {
  const { diam, depth, torque } = clampDrillForm();
  const k = DRILL_KINDS.includes(kind) ? kind : "general";
  const res = evaluateDrillCandidate(
    point, normal, diam, depth,
    worldState.blockMeta, worldState.drilledHoles, DRILL);
  logDrill(worldState, { ok: res.ok, msg: res.reason });
  syncDrillUI();
  if (!res.ok) return { ok: false, reason: res.reason };
  const seq = worldState.holeSeq++;
  const hole = {
    id: `hole_${String(seq).padStart(3, "0")}`,
    localPos: new THREE.Vector3(point.x, point.y, point.z),
    localNormal: new THREE.Vector3(normal.x, normal.y, normal.z),
    diamMm: diam, depthMm: depth, torqueNm: torque,
    bolted: false, kind: k,
    socketId: holeSocketId(k, seq),
    socketKind: k === "general" ? null : "gear",
    mesh: null, boltMesh: null, visualGroup: null, boltVisual: null
  };
  const visual = buildDrilledHoleVisual(hole);
  hole.visualGroup = visual;
  const grp = holesGroup();
  if (grp) grp.add(visual);
  addDrilledHole(worldState, hole);
  syncDrillUI();
  if (appState.history) {
    pushHistory(appState.history, `drill ${hole.id}`,
      () => { removeHole(hole); syncDrillUI(); syncUndoRedoButtons(); },
      () => { readdHole(hole); syncDrillUI(); syncUndoRedoButtons(); });
    syncUndoRedoButtons();
  }
  return { ok: true, hole };
}

// Toggle one hole's bolt. Returns the hole, or null when unknown.
export function toggleBolt(hole) {
  if (!hole) return null;
  const before = hole.bolted;
  hole.bolted = !before;
  if (hole.boltVisual) hole.boltVisual.visible = hole.bolted;
  if (appState.history) {
    pushHistory(appState.history, `${hole.bolted ? "bolt" : "unbolt"} ${hole.id}`,
      () => { hole.bolted = before; if (hole.boltVisual) hole.boltVisual.visible = before; syncUndoRedoButtons(); },
      () => { hole.bolted = !before; if (hole.boltVisual) hole.boltVisual.visible = !before; syncUndoRedoButtons(); });
    syncUndoRedoButtons();
  }
  return hole;
}

function setAllBolts(bolted) {
  const before = worldState.drilledHoles.map((h) => h.bolted);
  for (const h of worldState.drilledHoles) {
    h.bolted = bolted;
    if (h.boltVisual) h.boltVisual.visible = bolted;
  }
  return before;
}

export function boltAllHoles() {
  const before = setAllBolts(true);
  if (appState.history) {
    pushHistory(appState.history, "bolt all",
      () => { worldState.drilledHoles.forEach((h, i) => { h.bolted = before[i]; if (h.boltVisual) h.boltVisual.visible = before[i]; }); syncUndoRedoButtons(); },
      () => { setAllBolts(true); syncUndoRedoButtons(); });
    syncUndoRedoButtons();
  }
}

export function unboltAll() {
  const beforeHoles = setAllBolts(false);
  const beforeMounts = appState.mountState ? JSON.parse(JSON.stringify(appState.mountState.boltedMounts)) : null;
  if (appState.mountState) appState.mountState.boltedMounts = [];
  if (appState.history) {
    pushHistory(appState.history, "unbolt all",
      () => {
        worldState.drilledHoles.forEach((h, i) => { h.bolted = beforeHoles[i]; if (h.boltVisual) h.boltVisual.visible = beforeHoles[i]; });
        if (appState.mountState && beforeMounts) appState.mountState.boltedMounts = beforeMounts;
        syncMountUI();
        syncUndoRedoButtons();
      },
      () => {
        setAllBolts(false);
        if (appState.mountState) appState.mountState.boltedMounts = [];
        syncMountUI();
        syncUndoRedoButtons();
      });
    syncUndoRedoButtons();
  }
  syncMountUI();
}

// --- Workbench Reset (Repair/Reset button) ----------------------------------
// Clears links + drilled holes + damage; re-seats + re-bolts the block
// (repairStructure). The world registry returns to boot state EXCEPT
// blockMeta, which is the live build and is kept. One history entry:
// one undo restores everything (links with their ids, holes with
// their visuals, damage, mount state).
function clearWorldInternal() {
  for (const link of listLinks(worldState)) removeLink(worldState, link.id);
  for (const hole of [...worldState.drilledHoles]) removeHole(hole);
  worldState.drillLog.length = 0;
  worldState.holeSeq = 1;
  worldState.linkSeq = 1;
  const ss = worldState.structState;
  ss.damagePct = 0; ss.status = "NOMINAL"; ss.crashed = false; ss.crashReason = "";
  repairStructure(worldState.structState, {
    input: appState.physicsCore.input,
    mountState: appState.mountState,
    blockMeta: worldState.blockMeta,
    params: BLOCK_PHYSICS_PARAMS.phase1
  });
  redrawLinks();
  syncHoleVisuals();
  syncDrillUI();
  syncMountUI();
}

export function resetWorld() {
  const snapWs = snapshotWorldState(worldState);
  const snapMs = snapshotMountState(appState.mountState);
  clearWorldInternal();
  if (appState.history) {
    pushHistory(appState.history, "reset",
      () => {
        restoreWorldState(worldState, snapWs);
        restoreMountState(appState.mountState, snapMs);
        redrawLinks();
        syncHoleVisuals();
        syncDrillUI();
        syncMountUI();
        syncUndoRedoButtons();
      },
      () => { clearWorldInternal(); syncUndoRedoButtons(); });
    syncUndoRedoButtons();
  }
}

// --- Undo / redo (workbench) --------------------------------------------------
function syncWorkbenchAfterHistory() {
  redrawLinks();
  syncHoleVisuals();
  syncDrillUI();
  syncMountUI();
  syncWorldUI();
  syncUndoRedoButtons();
}

export function undoWorkbenchHistory() {
  if (!appState.history) return null;
  const label = undoHistory(appState.history);
  if (label !== null) syncWorkbenchAfterHistory();
  return label;
}

export function redoWorkbenchHistory() {
  if (!appState.history) return null;
  const label = redoHistory(appState.history);
  if (label !== null) syncWorkbenchAfterHistory();
  return label;
}

// --- Click handling (drill / bolt modes) ---------------------------------------
function holeOfObject(obj) {
  let o = obj;
  while (o) {
    if (o.userData?.drilledHoleId) {
      return worldState.drilledHoles.find((h) => h.id === o.userData.drilledHoleId) ?? null;
    }
    o = o.parent;
  }
  return null;
}

export function initDrillBolt() {
  const domEl = appState.renderer.domElement;
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let downPt = { x: 0, y: 0 };
  domEl.addEventListener("pointerdown", (e) => { downPt = { x: e.clientX, y: e.clientY }; });
  domEl.addEventListener("pointerup", (e) => {
    if (appState.mode !== "drill" && appState.mode !== "bolt") return;
    if (Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) > 5) return; // drag, not a click
    const rect = domEl.getBoundingClientRect();
    ptr.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ptr.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    ray.setFromCamera(ptr, appState.camera);
    const hits = ray.intersectObjects(appState.blockRoot.children, true)
      .filter((h) => h.object.visible && h.object.isMesh && !h.object.userData.__edge);
    if (!hits.length) return;
    if (appState.mode === "bolt") {
      const hole = holeOfObject(hits[0].object);
      if (hole) toggleBolt(hole);
      return;
    }
    // Drill mode: hit point + face normal, converted to block-local
    // coords (the block is posed floor-relative; the solver is local).
    const hit = hits[0];
    if (!hit.face) return;
    const localPt = appState.blockRoot.worldToLocal(hit.point.clone());
    const worldN = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    const q = appState.blockRoot.getWorldQuaternion(new THREE.Quaternion()).invert();
    const localN = worldN.clone().applyQuaternion(q).normalize();
    const kind = DRILL_KINDS.includes(el("drill_kind").value) ? el("drill_kind").value : "general";
    drillAtLocalPoint(localPt, localN, kind);
  });

  el("btnBoltAll").addEventListener("click", boltAllHoles);
  el("btnUnboltAll").addEventListener("click", unboltAll);
  el("btnRepairReset").addEventListener("click", resetWorld);
  el("btnUndo").addEventListener("click", undoWorkbenchHistory);
  el("btnRedo").addEventListener("click", redoWorkbenchHistory);
  syncDrillUI();
  syncUndoRedoButtons();
}
