// src/three/view-tools.js — dispose / wireframe / edges / focus (basis §6, verbatim).
// disposeObject, applyWireframe, applyEdges, focusBlock. focusBlock reads
// the camera/orbit/blockRoot from appState (set by createViewport).

import * as THREE from "three";
import { appState } from "../state.js";

const edgeMat = new THREE.LineBasicMaterial({ color: 0x0b1628, transparent: true, opacity: 0.65 });

export function disposeObject(obj) {
  obj.traverse(c => {
    if (c.geometry) c.geometry.dispose();
    if (c.material) Array.isArray(c.material) ? c.material.forEach(m => m.dispose()) : c.material.dispose();
  });
}

export function applyWireframe(root, en) {
  root.traverse(c => {
    if (c.isMesh && !c.userData.__edge && c.material) {
      (Array.isArray(c.material) ? c.material : [c.material]).forEach(m => { m.wireframe = en; });
    }
  });
}

export function applyEdges(root, en) {
  const rem = []; root.traverse(c => { if (c.userData.__edge) rem.push(c); });
  rem.forEach(r => { r.parent?.remove(r); r.geometry?.dispose?.(); });
  if (!en) return;
  const ms = []; root.traverse(c => { if (c.isMesh && !c.userData.__edge && c.geometry) ms.push(c); });
  ms.forEach(m => {
    try {
      const ls = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 28), edgeMat);
      ls.userData.__edge = true; ls.raycast = () => {}; m.add(ls);
    } catch {}
  });
}

export function focusBlock() {
  const box = new THREE.Box3().setFromObject(appState.blockRoot);
  if (box.isEmpty()) return;
  const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
  const d = Math.max(sz.x, sz.y, sz.z, 120) * 1.95;
  appState.orbit.target.copy(c);
  appState.camera.position.set(c.x + d * 0.68, c.y + d * 0.50, c.z + d * 0.78);
  appState.orbit.update();
}

