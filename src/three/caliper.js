// src/three/caliper.js — 3D caliper 2-point tool (basis §6, verbatim).
// initCaliper() wires the caliper toggle + pointer measurement. Called once
// by main.js at boot.

import * as THREE from "three";
import { el } from "../utils.js";
import { appState } from "../state.js";
import { disposeObject } from "./view-tools.js";

export function initCaliper() {
let calPts = [];
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
let downPt = { x: 0, y: 0 };
function clearCaliper() {
  calPts = [];
  while (appState.caliperGroup.children.length) { const c = appState.caliperGroup.children[0]; appState.caliperGroup.remove(c); disposeObject(c); }
  el("caliperHud").style.display = appState.uiState.caliper ? "block" : "none";
  if (appState.uiState.caliper) el("caliperHud").textContent = "📏 CALIPER: Click 2 points on block/pipes to measure (mm)";
}
el("btnCaliperToggle").addEventListener("click", () => {
  appState.uiState.caliper = !appState.uiState.caliper;
  el("btnCaliperToggle").classList.toggle("active", appState.uiState.caliper);
  clearCaliper();
});
appState.renderer.domElement.addEventListener("pointerdown", e => { downPt = { x: e.clientX, y: e.clientY }; });
appState.renderer.domElement.addEventListener("pointerup", e => {
  if (!appState.uiState.caliper || Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) > 5) return;
  const rect = appState.renderer.domElement.getBoundingClientRect();
  ptr.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  ptr.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  ray.setFromCamera(ptr, appState.camera);
  const hits = ray.intersectObjects(appState.blockRoot.children, true).filter(h => h.object.visible && h.object.isMesh && !h.object.userData.__edge);
  if (!hits.length) return;
  if (calPts.length >= 2) clearCaliper();
  const pt = hits[0].point.clone(); calPts.push(pt);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(3.2, 10, 10), new THREE.MeshBasicMaterial({ color: 0xf59e0b, depthTest: false }));
  dot.position.copy(pt); dot.renderOrder = 999; appState.caliperGroup.add(dot);
  if (calPts.length === 1) {
    el("caliperHud").textContent = `📏 A: (${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}, ${pt.z.toFixed(1)}) mm — Click Point B`;
  } else {
    const [a, b] = calPts;
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: 0xf59e0b, depthTest: false }));
    line.renderOrder = 998; appState.caliperGroup.add(line);
    const d = a.distanceTo(b);
    el("caliperHud").innerHTML = `📏 DIST: <strong>${d.toFixed(2)} mm</strong> (${(d*0.001).toFixed(4)} m | Twin ${(d*0.01).toFixed(3)}u) | Δ(${Math.abs(b.x-a.x).toFixed(1)}, ${Math.abs(b.y-a.y).toFixed(1)}, ${Math.abs(b.z-a.z).toFixed(1)})`;
  }
});

}
