// src/physics/world-state.js — the Phase 1 physics-world REGISTRY
// (Phase 1 file lines 939-956), as a pure module: no DOM, no three.
// three objects (Vector3 positions, meshes) are REFERENCED, never created
// here — callers pass them in; this module only stores and returns them.
//
// Registry shape (Phase 1 verbatim field names):
//   parts        Map id -> RigidPart { id, kind, name, mesh, massKg,
//                  localBottomY, cgLocal, vel, rotVel, grounded, dragging,
//                  bolted, socketId, side, cylIndex }
//   blockMeta    geometric metadata of the active engine_block (builder
//                  output: sockets + drill-solver tables)
//   drilledHoles [] { id, localPos, localNormal, diamMm, depthMm,
//                  torqueNm, bolted, mesh, boltMesh }
//   drillLog     [] { ok, msg } — last 16 entries (parameters phase1.drill)
//   structState  { hoopStressMPa, webStressMPa, safetyFactor, boreExpUm,
//                  damagePct, status, crashed, crashReason, oilFrontBar,
//                  oilRearBar, oilFlowLmin, coolFlowLmin, coolantLeakLmin,
//                  mountFL_N, mountFR_N, rhoAir }
//   fluidStreams { oil: [], water: [], leaks: [] }
//   links        [] { id, fromSocket, toSocket, kind, teethFrom,
//                  teethTo, ratio, direction, meshOk, centerDistance_mm }
//                  (Part 3, src/physics/socket-links.js) + linkSeq
// Part 2 (mounts/structural/drill) owns stepping this state; Part 1 only
// provides the registry + CRUD.

export function createWorldState() {
  return {
    parts: new Map(),
    partSeq: 1,
    blockMeta: null,
    drilledHoles: [],
    holeSeq: 1, // drilled-hole ids hole_001, hole_002, ... (Part 4)
    drillLog: [],
    links: [],
    linkSeq: 1,
    crackGroup: null,
    fluidStreams: { oil: [], water: [], leaks: [] },
    structState: {
      hoopStressMPa: 0, webStressMPa: 0, safetyFactor: 9.9,
      boreExpUm: 0, damagePct: 0, status: "NOMINAL", crashed: false,
      crashReason: "", oilFrontBar: 0, oilRearBar: 0, oilFlowLmin: 0,
      coolFlowLmin: 0, coolantLeakLmin: 0, mountFL_N: 0, mountFR_N: 0,
      rhoAir: 1.17
    }
  };
}

// The single live registry the app boots with. Modules that need the
// registry import this object (not a copy) and mutate it in place.
export const worldState = createWorldState();

// Register a part. Mirrors Phase 1 registerPart() (line 1682): ids are
// P_001_<kind>, P_002_<kind>, ... in registration order. vel/rotVel are
// zero vectors supplied by the caller (three Vector3s in the app; plain
// {x,y,z} objects in tests) — this module never constructs one.
export function registerPart(state, { kind, name, mesh, socketId = null, bolted = false,
  side = 0, cylIndex = 0, massKg = 0, localBottomY = -30, cgLocal = null,
  vel = null, rotVel = null }) {
  const id = `P_${String(state.partSeq++).padStart(3, "0")}_${kind}`;
  const part = {
    id, kind, name, mesh, socketId, bolted, side, cylIndex,
    massKg, localBottomY, cgLocal,
    vel: vel ?? { x: 0, y: 0, z: 0 },
    rotVel: rotVel ?? { x: 0, y: 0, z: 0 },
    grounded: false,
    dragging: false
  };
  if (mesh) {
    mesh.userData = mesh.userData || {};
    mesh.userData.partId = id;
  }
  state.parts.set(id, part);
  return part;
}

export function getPart(state, id) {
  return state.parts.get(id) ?? null;
}

export function removePart(state, id) {
  const part = state.parts.get(id);
  if (!part) return null;
  state.parts.delete(id);
  return part;
}

export function listParts(state) {
  return [...state.parts.values()];
}

export function getBlockPart(state) {
  for (const p of state.parts.values()) if (p.kind === "engine_block") return p;
  return null;
}

// Drilled-hole + drill-log bookkeeping (Phase 1 lines 943, 1672).
export function addDrilledHole(state, hole) {
  state.drilledHoles.push(hole);
  return hole;
}

export function logDrill(state, entry, keep = 16) {
  state.drillLog.unshift(entry);
  if (state.drillLog.length > keep) state.drillLog.length = keep;
  return state.drillLog;
}

// Reset the registry to its boot state (fresh Map, seq back to 1).
// Part 2's repair path re-seats + re-bolts through this same reset.
export function resetWorldState(state) {
  const fresh = createWorldState();
  state.parts = fresh.parts;
  state.partSeq = fresh.partSeq;
  state.blockMeta = fresh.blockMeta;
  state.drilledHoles = fresh.drilledHoles;
  state.holeSeq = fresh.holeSeq;
  state.drillLog = fresh.drillLog;
  state.links = fresh.links;
  state.linkSeq = fresh.linkSeq;
  state.crackGroup = fresh.crackGroup;
  state.fluidStreams = fresh.fluidStreams;
  state.structState = fresh.structState;
  return state;
}

// --- Part 4: snapshot / restore (undoable Clear + undoable drill/bolt) ---
// A snapshot is plain data: the parts Map is copied entry-wise (part
// objects keep their mesh references — the snapshot never clones a
// mesh), links are deep-cloned (plain data), drilled holes keep their
// hole objects (mesh/visual references included), structState is
// cloned. Restoring puts the SAME objects back, so ids, links and
// physics state come back exactly — a Clear undone by this snapshot
// is indistinguishable from never having cleared.
export function snapshotWorldState(state) {
  return {
    parts: [...state.parts.entries()],
    partSeq: state.partSeq,
    drilledHoles: [...state.drilledHoles],
    holeSeq: state.holeSeq,
    drillLog: [...state.drillLog],
    links: JSON.parse(JSON.stringify(state.links)),
    linkSeq: state.linkSeq,
    structState: { ...state.structState }
  };
}

export function restoreWorldState(state, snap) {
  state.parts = new Map(snap.parts);
  state.partSeq = snap.partSeq;
  state.drilledHoles = [...snap.drilledHoles];
  state.holeSeq = snap.holeSeq;
  state.drillLog = [...snap.drillLog];
  state.links = JSON.parse(JSON.stringify(snap.links));
  state.linkSeq = snap.linkSeq;
  state.structState = { ...snap.structState };
  return state;
}
