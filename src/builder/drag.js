// src/builder/drag.js — Click-select + drag-drop for the HM Builder (Step 1).
// One pointer handler owns both gestures, like the pick.js click rule:
// pointer down/up within 5 px is a CLICK (select the hit part, deselect
// on empty space); moving past 5 px with a part under the pointer is a
// DRAG — the selected part slides on the ground plane (XZ, at its own Y)
// and the orbit stays off until pointer-up. Dragging empty space is the
// orbit (untouched). The selection frame follows the drag.

import * as THREE from "three";
import { appState } from "../state.js";
import { BLOCK_PHYSICS_PARAMS } from "../physics/parameters.js";
import { partRootOf, ensureStaged } from "./parts.js";
import { syncBuilderInspector } from "./inspector.js";

export const CLICK_PX = 5;

// --- Magnetic socket snap (Part 3) -------------------------------------
// A dragged part snaps onto the nearest seat of its own kind when the
// part origin comes within the snap radius (parameters.js
// phase1.mounts.snap_distance_mm, 32 mm, STRICT < 32 mm). Seats come
// from the built block's blockMeta: caps sit on the main saddles,
// the liner sits in the bore (localSeat — the bore base, not the deck),
// mounts sit on the pads. A block has no seat of its own.
// Pure helpers (nearestSeatWithin / seatsForKind) take plain {x,y,z}
// positions; snapDraggedPart wires them to a live part root.

export function nearestSeatWithin(pos, seats, radiusMm) {
  let best = null;
  for (const s of seats) {
    const d = Math.hypot(s.pos.x - pos.x, s.pos.y - pos.y, s.pos.z - pos.z);
    if (d < radiusMm && (!best || d < best.distanceMm)) {
      best = { seat: s.seat, pos: s.pos, distanceMm: d };
    }
  }
  return best;
}

export function seatsForKind(kind, blockMeta) {
  if (!blockMeta) return [];
  if (kind === "cap") return blockMeta.capSockets.map((s) => ({ seat: s, pos: s.localPos }));
  if (kind === "liner") return blockMeta.boreSockets.map((s) => ({ seat: s, pos: s.localSeat }));
  if (kind === "mount") return blockMeta.mountSockets.map((s) => ({ seat: s, pos: s.localPos }));
  return [];
}

// Snap a dragged part root onto its nearest seat (or free it). Returns
// the seat record on a snap, null when the part stays free (socketId
// cleared, position kept). The blockMeta is the live build's when the
// workbench has built one, else the staged foundation block's.
export function snapDraggedPart(part) {
  const kind = part.userData?.partKind ?? null;
  const bm = appState.buildState?.blockMeta ?? ensureStaged().blockMeta;
  if (!kind || !bm) return null;
  const hit = nearestSeatWithin(
    part.position, seatsForKind(kind, bm),
    BLOCK_PHYSICS_PARAMS.phase1.mounts.snap_distance_mm);
  if (!hit) {
    part.userData.socketId = null;
    return null;
  }
  part.position.set(hit.pos.x, hit.pos.y, hit.pos.z);
  part.userData.socketId = hit.seat.id;
  return hit.seat;
}

// Ray ∩ horizontal plane y = planeY. Pure maths (global maths only).
// Returns { x, z } or null (ray parallel to the plane, or plane behind).
export function dragPointOnPlane(origin, dir, planeY) {
  if (Math.abs(dir.y) < 1e-9) return null;
  const t = (planeY - origin.y) / dir.y;
  if (t < 0) return null;
  return { x: origin.x + dir.x * t, z: origin.z + dir.z * t };
}

export function initBuilderDrag({ onSelect, onDragEnd }) {
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  const domEl = appState.renderer.domElement;
  let down = null, candidate = null, dragging = false, grabOff = null, planeY = 0;
  let dragFrom = null; // part pose at drag start (position + socketId, Part 4 history)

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
      dragFrom = { pos: candidate.position.clone(), socketId: candidate.userData.socketId ?? null };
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
    snapDraggedPart(candidate); // magnetic socket snap (Part 3, < 32 mm)
    if (appState.pickHelper) appState.pickHelper.update();
    syncBuilderInspector(); // position readout follows the drag
  });

  domEl.addEventListener("pointerup", (e) => {
    if (!down) return;
    const wasDragging = dragging;
    const dragTarget = candidate;
    dragging = false;
    appState.orbit.enabled = true;
    if (!wasDragging) {
      // Click: select the hit part, or deselect on empty space.
      const hit = pickAt(e);
      onSelect(hit ? partRootOf(hit.object) : null);
    } else {
      syncBuilderInspector(); // final position after the drag
      // Part 4: one history entry per drag (start -> end pose), pushed
      // on pointer-up — not per pointer-move.
      if (onDragEnd && dragTarget && dragFrom) {
        const to = { pos: dragTarget.position.clone(), socketId: dragTarget.userData.socketId ?? null };
        if (!to.pos.equals(dragFrom.pos) || to.socketId !== dragFrom.socketId) {
          onDragEnd(dragTarget, dragFrom, to);
        }
      }
    }
    down = null;
    candidate = null;
    grabOff = null;
    dragFrom = null;
  });
}
