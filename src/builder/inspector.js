// src/builder/inspector.js — Part inspector for the HM Builder (Step 1).
// Same pattern as the workbench Part tab (src/three/pick.js): info shows
// ONLY after a click — nothing before, hidden again on deselect. Scale is
// a 3D VIEW transform only (applyPartScale from pick.js); mass / physics
// never use the visual scale. Remove deletes the selected part;
// Clear empties the scene (callbacks from builder.js).

import * as THREE from "three";
import { el } from "../utils.js";
import { appState } from "../state.js";
import { selectPart, clearSelection, applyPartScale } from "../three/pick.js";
import { pushHistory } from "./history.js";

function fmtScale(s) { return `${s.x.toFixed(2)} × ${s.y.toFixed(2)} × ${s.z.toFixed(2)}`; }

export function syncBuilderInspector() {
  const sel = appState.selectedPart;
  el("partDetail").style.display = sel ? "block" : "none";
  if (!sel) { el("partName").textContent = "—"; return; }
  syncBuilderSize();
  el("partName").textContent = sel.name;
  el("partKind").textContent = sel.kind;
  el("partKind").className = "badge " + (sel.kind === "SOCKET" ? "orange" : sel.kind === "JOINT" ? "" : "green");
  el("partLayer").textContent = sel.mesh.userData.layer || sel.layer;
  el("partPos").textContent =
    `(${sel.mesh.position.x.toFixed(1)}, ${sel.mesh.position.y.toFixed(1)}, ${sel.mesh.position.z.toFixed(1)}) mm`;
  const s = sel.mesh.scale;
  el("partScaleX").value = s.x.toFixed(2);
  el("partScaleY").value = s.y.toFixed(2);
  el("partScaleZ").value = s.z.toFixed(2);
  el("partScaleUni").value = (s.x === s.y && s.y === s.z) ? s.x.toFixed(2) : "";
  el("partScaleNow").textContent = fmtScale(s);
}

// Size (BBox) only — refreshed after a live scale change without touching
// the scale inputs (rewriting them mid-typing fights the user).
export function syncBuilderSize() {
  const sel = appState.selectedPart;
  if (!sel) return;
  const box = new THREE.Box3().setFromObject(sel.mesh);
  const size = box.getSize(new THREE.Vector3());
  el("partSize").textContent =
    `${size.x.toFixed(1)} × ${size.y.toFixed(1)} × ${size.z.toFixed(1)} mm`;
}

// Select a part root (or null to deselect). Uses pick.js state + helper,
// then syncs this inspector (its layer label comes from the part root).
// Part 4: the selection's scale is recorded as the history baseline —
// a scale change pushes one entry (baseline -> new scale) on "change".
let scaleBefore = null;
export function selectBuilderPart(root) {
  if (!root) { clearSelection(); scaleBefore = null; return; }
  selectPart(root);
  scaleBefore = root.scale.clone();
  syncBuilderInspector();
}

function clampScale(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.min(3, Math.max(0.1, n));
}

export function initInspectorControls({ onRemove, onClear, history }) {
  // Part 4: one history entry per scale change (baseline -> new scale),
  // pushed on the "change" event (blur / Enter) — not per keystroke.
  const pushScaleEntry = () => {
    const sel = appState.selectedPart;
    if (!sel || !history || !scaleBefore) return;
    const now = sel.mesh.scale.clone();
    if (now.equals(scaleBefore)) return;
    const before = scaleBefore.clone(), after = now.clone();
    const mesh = sel.mesh;
    pushHistory(history, `scale ${sel.name}`, () => {
      mesh.scale.copy(before);
      appState.partScales[mesh.name] = { x: before.x, y: before.y, z: before.z };
      if (appState.pickHelper) appState.pickHelper.update();
      syncBuilderInspector();
    }, () => {
      mesh.scale.copy(after);
      appState.partScales[mesh.name] = { x: after.x, y: after.y, z: after.z };
      if (appState.pickHelper) appState.pickHelper.update();
      syncBuilderInspector();
    });
    scaleBefore = after;
  };
  const readScales = () => ({
    x: el("partScaleX").value, y: el("partScaleY").value, z: el("partScaleZ").value
  });
  ["partScaleX", "partScaleY", "partScaleZ"].forEach((id) => {
    el(id).addEventListener("input", () => {
      const sel = appState.selectedPart;
      if (!sel) return;
      const cur = readScales();
      const s = applyPartScale(sel.mesh, cur.x, cur.y, cur.z);
      el("partScaleNow").textContent = fmtScale(s);
      syncBuilderSize();
    });
    el(id).addEventListener("change", pushScaleEntry);
  });
  el("partScaleUni").addEventListener("input", (e) => {
    const sel = appState.selectedPart;
    if (!sel) return;
    const v = clampScale(e.target.value);
    if (v === null) return;
    const s = applyPartScale(sel.mesh, v, v, v);
    el("partScaleX").value = s.x.toFixed(2);
    el("partScaleY").value = s.y.toFixed(2);
    el("partScaleZ").value = s.z.toFixed(2);
    el("partScaleNow").textContent = fmtScale(s);
    syncBuilderSize();
  });
  el("partScaleUni").addEventListener("change", pushScaleEntry);
  el("partScaleReset").addEventListener("click", () => {
    const sel = appState.selectedPart;
    if (!sel) return;
    const before = sel.mesh.scale.clone();
    const mesh = sel.mesh;
    delete appState.partScales[sel.mesh.name];
    sel.mesh.scale.set(1, 1, 1);
    if (appState.pickHelper) appState.pickHelper.update();
    syncBuilderInspector();
    if (history && !before.equals(mesh.scale)) {
      pushHistory(history, `scale reset ${sel.name}`, () => {
        mesh.scale.copy(before);
        appState.partScales[mesh.name] = { x: before.x, y: before.y, z: before.z };
        if (appState.pickHelper) appState.pickHelper.update();
        syncBuilderInspector();
      }, () => {
        mesh.scale.set(1, 1, 1);
        delete appState.partScales[mesh.name];
        if (appState.pickHelper) appState.pickHelper.update();
        syncBuilderInspector();
      });
      scaleBefore = mesh.scale.clone();
    }
  });
  el("partDeselect").addEventListener("click", () => selectBuilderPart(null));
  el("partRemove").addEventListener("click", () => onRemove());
  el("btnClear").addEventListener("click", () => onClear());
}
