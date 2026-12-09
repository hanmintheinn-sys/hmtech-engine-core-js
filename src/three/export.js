// src/three/export.js — GLB / STL / foundation-manifest export (basis §6, verbatim).
// Every export payload carries coordinate_standard + the twin mirror-map note
// (COORDINATE_STANDARD, Option-A, mm authoring / m export): the GLB via
// grp.userData, the manifest JSON via its coordinate_standard field.
// OPEN ITEM (STL): binary STL has no metadata channel — the STL export
// carries no frame note (mm units are in the filename _mm.stl); the frame
// gate stays OPEN until the Twin pins the scene conversion.
// TWIN GLB CONSUMPTION (for the 3D track, when Twin GLBs are read in):
// world-frame ONLY — apply node transforms before measuring extents (raw
// local coords give wrong dims); placements are baked into vertices with
// (0,0,0) node translation. Reference set: 24 live GLBs + the 40-GLB scene
// (md5 f33682c4, phone-verified "LOADED 40 GLB(S), 0 FAILED"). Factory GLBs
// need Twin first-hand verification before entering the scene — never take
// them straight in.

import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { appState } from "../state.js";
import { COORDINATE_STANDARD } from "../config/coordinate.js";
import { disposeObject } from "./view-tools.js";
import { showToast } from "../ui/toast.js";

export function triggerDownload(blob, filename) {
  const u = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 1500);
}

export function cloneSolidForExport(scaleToMeters) {
  const grp = new THREE.Group();
  grp.name = appState.activeConfig.engine_name || "HM_Engine_Block";
  ["casting", "liners", "caps", "bolts"].forEach(ln => {
    if (!appState.buildState.layers[ln] || !appState.uiState.layers[ln]) return;
    const cl = appState.buildState.layers[ln].clone(true);
    const rem = [];
    cl.traverse(n => {
      if (n.userData.__edge || n.isLineSegments || n.isPoints) rem.push(n);
      else if (n.isMesh && n.material) {
        const cm = n.material.clone();
        cm.wireframe = false; cm.clippingPlanes = null; cm.transparent = false; cm.opacity = 1.0; cm.depthWrite = true;
        n.material = cm;
      }
    });
    rem.forEach(r => r.parent?.remove(r));
    grp.add(cl);
  });
  if (scaleToMeters) grp.scale.setScalar(0.001);
  grp.userData = { coordinate_standard: COORDINATE_STANDARD, config: appState.activeConfig, hardpoints: appState.buildState.hardpoints, mass_report: appState.buildState.massReport };
  grp.updateMatrixWorld(true);
  return grp;
}

export async function exportBlockGlb() {
  const grp = cloneSolidForExport(true);
  try {
    const buf = await new Promise((res, rej) => new GLTFExporter().parse(grp, r => res(r), e => rej(e), { binary: true }));
    const fn = `${(appState.activeConfig.engine_name || "HM_Block").replace(/[^a-zA-Z0-9_\-]/g, "_")}.glb`;
    triggerDownload(new Blob([buf], { type: "model/gltf-binary" }), fn);
    showToast(`Exported ${fn} (${(buf.byteLength / 1024).toFixed(1)} KB, m ×0.001)`);
  } finally { disposeObject(grp); }
}
export function exportBlockStl() {
  const grp = cloneSolidForExport(false);
  try {
    const dv = new STLExporter().parse(grp, { binary: true });
    const fn = `${(appState.activeConfig.engine_name || "HM_Block").replace(/[^a-zA-Z0-9_\-]/g, "_")}_mm.stl`;
    triggerDownload(new Blob([dv], { type: "application/octet-stream" }), fn);
    showToast(`Exported ${fn} (${(dv.byteLength / 1024).toFixed(1)} KB, mm)`);
  } finally { disposeObject(grp); }
}
export function exportFoundationManifest() {
  const payload = {
    schema: "HMTECH_ENGINE_BLOCK_FOUNDATION_V1",
    coordinate_standard: COORDINATE_STANDARD,
    config: appState.activeConfig,
    mass_and_inertia: appState.buildState.massReport,
    hardpoints: appState.buildState.hardpoints,
    physics_snapshot: appState.physicsCore.getLastOutput()
  };
  const fn = `${(appState.activeConfig.engine_name || "HM_Block").replace(/[^a-zA-Z0-9_\-]/g, "_")}_foundation.json`;
  triggerDownload(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), fn);
  showToast(`Exported Foundation Blueprint: ${fn}`);
}

