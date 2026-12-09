// src/builder/drag.js — Click-select + drag-drop for the HM Builder (Step 1).
// One pointer handler owns both gestures, like the pick.js click rule:
// pointer down/up within 5 px is a CLICK (select the hit part, deselect
// on empty space); moving past 5 px with a part under the pointer is a
// DRAG — the selected part slides on the ground plane (XZ, at its own Y)
// and the orbit stays off until pointer-up. Dragging empty space is the
// orbit (untouched). The selection frame follows the drag.

import * as THREE from "three";
import { appState } from "../state.js";
import { partRootOf } from "./parts.js";
import { syncBuilderInspector } from "./inspector.js";

const CLICK_PX = 5;

// Ray ∩ horizontal plane y = planeY. Pure maths (global maths only).
// Returns { x, z } or null (ray parallel to the plane, or plane behind).
export function dragPointOnPlane(origin, dir, planeY) {
  if (Math.abs(dir.y) < 1e-9) return null;
  const t = (planeY - origin.y) / dir.y;
  if (t < 0) return null;
  return { x: origin.x + dir.x * t, z: origin.z + dir.z * t };
}

export function initBuilderDrag({ onSelect }) {
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  const domEl = appState.renderer.domElement;
  let down = null, candidate = null, dragging = false, grabOff = null, planeY = 0;

  function pickAt(e) {
    const rect = domEl.getBoundingClientRect();
    ptr.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ptr.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    ray.setFromCamera(ptr, appState.camera);
    const hits = ray.intersectObjects(appState.blockRoot.children, true)
      .filter((h) => h.object.visible && h.object.isMesh && !h.object.userData.__edge);
    return hits.length ? hits[0] : null;
  }

  domEl.addEventListener("pointerdown", (e) => {
    down = { x: e.clientX, y: e.clientY };
    const hit = pickAt(e);
    candidate = hit ? partRootOf(hit.object) : null;
    dragging = false;
    grabOff = null;
    if (candidate) {
      // Drag plane: horizontal, at the part's own Y. The grab offset keeps
      // the part under the cursor while it slides.
      planeY = candidate.position.y;
      const p = dragPointOnPlane(ray.ray.origin, ray.ray.direction, planeY);
      if (p) grabOff = { x: candidate.position.x - p.x, z: candidate.position.z - p.z };
    }
  });

  domEl.addEventListener("pointermove", (e) => {
    if (!down || !candidate) return;
    if (!dragging) {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) <= CLICK_PX) return;
      dragging = true;
      appState.orbit.enabled = false; // orbit owns empty-space drags only
      if (appState.selectedPart?.mesh !== candidate) onSelect(candidate);
    }
    pickAt(e); // refresh the ray for the current pointer
    const p = dragPointOnPlane(ray.ray.origin, ray.ray.direction, planeY);
    if (!p || !grabOff) return;
    candidate.position.x = p.x + grabOff.x;
    candidate.position.z = p.z + grabOff.z;
    if (appState.pickHelper) appState.pickHelper.update();
    syncBuilderInspector(); // position readout follows the drag
  });

  domEl.addEventListener("pointerup", (e) => {
    if (!down) return;
    const wasDragging = dragging;
    dragging = false;
    appState.orbit.enabled = true;
    if (!wasDragging) {
      // Click: select the hit part, or deselect on empty space.
      const hit = pickAt(e);
      onSelect(hit ? partRootOf(hit.object) : null);
    } else {
      syncBuilderInspector(); // final position after the drag
    }
    down = null;
    candidate = null;
    grabOff = null;
  });
}
