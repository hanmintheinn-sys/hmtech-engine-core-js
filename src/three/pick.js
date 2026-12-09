// src/three/pick.js — Click a part / joint / socket on the 3D model and
// edit its scale by text input (Han, 2026-12-09: "Block ကို အရင်လုပ်မယ်").
//
// How it works:
// - Click (pointer down/up within 5 px, same rule as the caliper) raycasts
//   the block; the hit mesh becomes the selection, framed by a cyan
//   BoxHelper (materials are SHARED across meshes, so the highlight must
//   never mutate a material — it would light up every mesh using it).
// - Every mesh already carries a real name (Main_Bearing_Cap_1, ...) and
//   lives in a Layer_* group. The inspector shows name, kind, layer,
//   position (mm, Option-A) and bounding-box size.
// - Kind is a NAME rule, documented below: SOCKET = a connection/datum
//   point (oil feed, filter pad, gallery plug, mount boss, datum marker),
//   JOINT = a rotating/sliding interface (bearing bore, balancer tunnel,
//   cam/lifter), PART = everything else. The rule is approximate — it
//   classifies by name, it does not claim a Twin ontology entry.
// - Scale is a 3D VIEW transform only (mesh.scale, about the mesh's own
//   position — builder meshes are origin-centred geometries with a
//   position, so no pivot hack is needed). Mass / CG / physics use the
//   config values, never the visual scale — the inspector says so.
//   Scales are stored by part NAME (appState.partScales) and re-applied
//   after every rebuild, so a preset change does not silently lose them.
//   A scale therefore follows the NAME, not the mesh instance.
// - Typing in a scale field applies live. Reset returns the part to 1/1/1.
// - Caliper mode owns clicks while it is on; the picker stands aside.

import * as THREE from "three";
import { el } from "../utils.js";
import { appState } from "../state.js";

// Name substrings that mark a SOCKET (connection / datum point).
const SOCKET_SUBSTR = [
  "Datum_", "OilFeed", "OilFilter", "OilGallery_FrontPlug", "OilGallery_RearPlug",
  "MountPad", "Dowel", "WaterInlet", "FreezePlug", "OilRiser", "EngineMount_Boss"
];
// Name patterns that mark a JOINT (rotating / sliding interface).
// "_Bearing_<n>" matches the bearing bores (InBlockCam_Bearing_1,
// Balancer_A_Bearing_1) but NOT "Main_Bearing_Cap_1" — the cap is a
// component (PART), the bore inside it is the joint.
const JOINT_RE = /_Bearing_\d|Balancer_.*_Tunnel|LifterBoss/;

export function classifyPart(mesh) {
  let layer = "unknown";
  let p = mesh.parent;
  while (p) {
    if (typeof p.name === "string" && p.name.startsWith("Layer_")) { layer = p.name.slice(6); break; }
    p = p.parent;
  }
  const name = mesh.name || "(unnamed)";
  let kind = "PART";
  if (layer === "hardpoints" || SOCKET_SUBSTR.some((s) => name.includes(s))) kind = "SOCKET";
  else if (JOINT_RE.test(name)) kind = "JOINT";
  return { name, layer, kind };
}

function boxOf(mesh) {
  return new THREE.Box3().setFromObject(mesh);
}

function showHelper() {
  clearHelper();
  const sel = appState.selectedPart;
  if (!sel) return;
  const helper = new THREE.BoxHelper(sel.mesh, 0x38bdf8);
  helper.material.depthTest = false;
  helper.renderOrder = 999;
  appState.scene.add(helper);
  appState.pickHelper = helper;
}

function clearHelper() {
  if (appState.pickHelper) {
    appState.scene?.remove(appState.pickHelper);
    appState.pickHelper.geometry?.dispose?.();
    appState.pickHelper.material?.dispose?.();
    appState.pickHelper = null;
  }
}

function fmtScale(s) { return `${s.x.toFixed(2)} × ${s.y.toFixed(2)} × ${s.z.toFixed(2)}`; }

function syncPartInspector() {
  // Info shows ONLY after a click. Nothing is shown before that, and
  // deselecting hides it again — no hint text, no empty panel.
  const sel = appState.selectedPart;
  el("partDetail").style.display = sel ? "block" : "none";
  if (!sel) { el("partName").textContent = "—"; return; }
  const box = boxOf(sel.mesh);
  const size = box.getSize(new THREE.Vector3());
  el("partName").textContent = sel.name;
  el("partKind").textContent = sel.kind;
  el("partKind").className = "badge " + (sel.kind === "SOCKET" ? "orange" : sel.kind === "JOINT" ? "" : "green");
  el("partLayer").textContent = sel.layer;
  el("partPos").textContent =
    `(${sel.mesh.position.x.toFixed(1)}, ${sel.mesh.position.y.toFixed(1)}, ${sel.mesh.position.z.toFixed(1)}) mm`;
  el("partSize").textContent =
    `${size.x.toFixed(1)} × ${size.y.toFixed(1)} × ${size.z.toFixed(1)} mm`;
  const s = sel.mesh.scale;
  el("partScaleX").value = s.x.toFixed(2);
  el("partScaleY").value = s.y.toFixed(2);
  el("partScaleZ").value = s.z.toFixed(2);
  el("partScaleUni").value = (s.x === s.y && s.y === s.z) ? s.x.toFixed(2) : "";
  el("partScaleNow").textContent = fmtScale(s);
}

export function selectPart(mesh) {
  if (!mesh) {
    appState.selectedPart = null;
    clearHelper();
    syncPartInspector();
    return;
  }
  const { name, layer, kind } = classifyPart(mesh);
  appState.selectedPart = { mesh, name, layer, kind };
  showHelper();
  syncPartInspector();
  // Bring the Part tab forward so the inspector is visible.
  document.querySelector('[data-right-tab="part"]')?.click();
}

export function clearSelection() { selectPart(null); }

function clampScale(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.min(3, Math.max(0.1, n));
}

// Apply a scale to a mesh and remember it by part name.
export function applyPartScale(mesh, sx, sy, sz) {
  const s = { x: clampScale(sx) ?? 1, y: clampScale(sy) ?? 1, z: clampScale(sz) ?? 1 };
  mesh.scale.set(s.x, s.y, s.z);
  appState.partScales[mesh.name] = s;
  if (appState.pickHelper) appState.pickHelper.update();
  return s;
}

// Re-apply stored scales after a rebuild (meshes are recreated; names persist).
export function reapplyPartScales() {
  if (!appState.blockRoot) return;
  appState.blockRoot.traverse((c) => {
    if (c.isMesh && c.name && appState.partScales[c.name]) {
      const s = appState.partScales[c.name];
      c.scale.set(s.x, s.y, s.z);
    }
  });
  // The selected mesh is a stale instance after rebuild — re-select by name.
  if (appState.selectedPart) {
    const name = appState.selectedPart.name;
    let found = null;
    appState.blockRoot.traverse((c) => { if (!found && c.isMesh && c.name === name) found = c; });
    appState.selectedPart = found ? { mesh: found, ...classifyPart(found) } : null;
    showHelper();
    syncPartInspector();
  }
}

export function initPicker() {
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let downPt = { x: 0, y: 0 };
  appState.renderer.domElement.addEventListener("pointerdown", (e) => { downPt = { x: e.clientX, y: e.clientY }; });
  appState.renderer.domElement.addEventListener("pointerup", (e) => {
    if (appState.uiState.caliper) return; // caliper owns clicks while on
    if (appState.mode === "connect") return; // connect mode owns clicks while on (Part 3)
    if (appState.mode === "drill" || appState.mode === "bolt") return; // drill/bolt modes own clicks while on (Part 4)
    if (Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) > 5) return; // drag, not a click
    const rect = appState.renderer.domElement.getBoundingClientRect();
    ptr.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ptr.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    ray.setFromCamera(ptr, appState.camera);
    const hits = ray.intersectObjects(appState.blockRoot.children, true)
      .filter((h) => h.object.visible && h.object.isMesh && !h.object.userData.__edge);
    if (!hits.length) { clearSelection(); return; }
    selectPart(hits[0].object);
  });

  // Inspector: typing a scale applies it live to the selected mesh.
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
    });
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
  });
  el("partScaleReset").addEventListener("click", () => {
    const sel = appState.selectedPart;
    if (!sel) return;
    delete appState.partScales[sel.mesh.name];
    sel.mesh.scale.set(1, 1, 1);
    if (appState.pickHelper) appState.pickHelper.update();
    syncPartInspector();
  });
  el("partDeselect").addEventListener("click", clearSelection);
}
