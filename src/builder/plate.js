// src/builder/plate.js — TIMING GEAR PLATE, FRONT / REAR (Part 4).
// The timing gear plate is a socket (gear kind, teeth via the teeth
// solver — plate gear teeth from parameters.js phase1.builder.
// plate_teeth, EST) mounted on the block's timing face. The plate
// selector moves it between the front end (+X, the timing face) and
// the rear end (−X, the bellhousing face). The seat is the plate's
// gear centre in block-local coords; switching ends updates the seat,
// and any link that references the plate socket gets its
// centerDistance_mm / meshOk re-solved from the new seat (the ratio
// and direction do not move — the teeth do not change, only the seat).
//
// Geometry (derived from the built blockMeta + config, never invented):
//   front seat x = frontX + thickness/2 (just outside the timing face)
//   rear  seat x = rearX − thickness/2 (just outside the bellhousing)
//   seat y = 0 (crank axis height), z = 0 (crank centreline)
//   plate box: thickness (params) × (deckHeight + skirtDepth) × ccWidthZ
//   plate centre y = (deckHeight − skirtDepth) / 2
// No Twin values: the plate is a Phase 1-file geometry idea (the file
// builds a Front_Timing_Face and a Rear_Bellhousing_Flange; the plate
// is the removable gear plate on one of those faces).

import * as THREE from "three";
import { resolveTeeth } from "../physics/teeth-solver.js";

export const PLATE_SOCKET_ID = "timing_plate_gear";
export const PLATE_ENDS = Object.freeze(["front", "rear"]);

export function plateSeatForEnd(blockMeta, end, params) {
  if (!PLATE_ENDS.includes(end)) throw new Error(`Unknown plate end: ${end}`);
  const t = params.plate_thickness_mm;
  const x = end === "front" ? blockMeta.frontX + t / 2 : blockMeta.rearX - t / 2;
  return {
    id: PLATE_SOCKET_ID,
    kind: "gear",
    end,
    teeth: params.plate_teeth,
    localPos: { x, y: 0, z: 0 }
  };
}

// The plate mesh (THREE). config supplies deckHeight + skirtDepth for
// the plate height; blockMeta supplies ccWidthZ + frontX/rearX.
export function createTimingPlateMesh(config, blockMeta, end, params) {
  const seat = plateSeatForEnd(blockMeta, end, params);
  const t = params.plate_thickness_mm;
  const h = config.deckHeight + config.skirtDepth;
  const geo = new THREE.BoxGeometry(t, h, blockMeta.ccWidthZ);
  const mat = new THREE.MeshStandardMaterial({ color: "#94a3b8", metalness: 0.85, roughness: 0.3 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = `TimingPlate_${end}`;
  mesh.position.set(seat.localPos.x, (config.deckHeight - config.skirtDepth) / 2, 0);
  mesh.userData.isPartRoot = true;
  mesh.userData.partKind = "plate";
  mesh.userData.socketId = PLATE_SOCKET_ID;
  return mesh;
}

// Re-solve every link that references the plate socket after a
// front↔rear switch. `seatPosById` maps socket ids to plain {x,y,z}
// seats (the caller supplies the live seat table, plate seat included).
// `teethParams` is BLOCK_PHYSICS_PARAMS.phase1.teeth (min teeth).
// Returns the ids of the links that moved. Links that do not touch the
// plate are untouched; a link whose new seat is missing is left as-is
// (never silently re-solved from a stale position).
export function movePlateLinks(state, seatPosById, teethParams) {
  const moved = [];
  for (const link of state.links) {
    if (link.fromSocket !== PLATE_SOCKET_ID && link.toSocket !== PLATE_SOCKET_ID) continue;
    const fromPos = seatPosById(link.fromSocket);
    const toPos = seatPosById(link.toSocket);
    if (!fromPos || !toPos) continue;
    const solved = resolveTeeth({
      kind: link.kind, teethFrom: link.teethFrom, teethTo: link.teethTo,
      fromSocket: link.fromSocket, toSocket: link.toSocket,
      fromPos, toPos, params: teethParams
    });
    if (!solved.ok) continue;
    link.centerDistance_mm = solved.centerDistance_mm;
    link.meshOk = solved.meshOk;
    moved.push(link.id);
  }
  return moved;
}
