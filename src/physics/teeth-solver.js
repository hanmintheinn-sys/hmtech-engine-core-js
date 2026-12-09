// src/physics/teeth-solver.js — TEETH SOLVER (Part 3, connection tool chain).
// Pure: no DOM, no THREE, no parameters of its own. The ONLY tunable —
// the minimum meshable tooth count — arrives in `params` (the app hands
// in BLOCK_PHYSICS_PARAMS.phase1.teeth; the solver never imports it).
// The solver resolves one link's drive: { kind, teeth, fromSocket,
// toSocket } -> ratio, directions, mesh check.
//
// Rules (task brief, all EST):
//   gear       -> opposite direction (external mesh reverses rotation)
//   chain/belt -> same direction (open drive keeps rotation)
//   ratio      -> teethFrom / teethTo (driven / driver)
//   min teeth  -> params.min_teeth (6, parameters.js phase1.teeth, EST)
//   mesh check -> the center distance between the two seats is REPORTED
//                 (centerDistance_mm), not verified against a module:
//                 there is no module, no pitch and no max-teeth rule in
//                 Phase 1, so none is invented — meshOk is true only
//                 when the two seats are distinct points (distance > 0),
//                 null when no positions were supplied.
// resolveChain is cycle-safe by construction: it is a BFS over the link
// set with a visited set — a cyclic registry (A->B->C->A) terminates
// instead of looping forever (see socket-links.js resolveChainLinks).

export const TEETH_KINDS = Object.freeze(["gear", "chain", "belt"]);

// Direction a drive kind imposes on the driven socket, relative to the driver.
export function directionForKind(kind) {
  if (kind === "gear") return "opposite";
  if (kind === "chain" || kind === "belt") return "same";
  return null;
}

function centerDistanceMm(fromPos, toPos) {
  if (!fromPos || !toPos) return null;
  const dx = toPos.x - fromPos.x, dy = toPos.y - fromPos.y, dz = toPos.z - fromPos.z;
  if (![dx, dy, dz].every(Number.isFinite)) return null;
  return Math.hypot(dx, dy, dz);
}

// Resolve one link. Returns { ok, ratio, direction, meshOk,
// centerDistance_mm, reason }. On failure ok is false, ratio/direction
// are null, and reason names the bad field (e.g. "teethFrom 5 < min 6").
export function resolveTeeth({ kind, teethFrom, teethTo, fromSocket, toSocket, fromPos, toPos, params }) {
  const minTeeth = params?.min_teeth;
  if (!Number.isFinite(minTeeth)) {
    throw new Error("teeth solver needs params.min_teeth (BLOCK_PHYSICS_PARAMS.phase1.teeth)");
  }
  if (!TEETH_KINDS.includes(kind)) {
    return { ok: false, ratio: null, direction: null, meshOk: false, centerDistance_mm: null, reason: `unknown kind ${kind}` };
  }
  if (fromSocket !== undefined && toSocket !== undefined && fromSocket === toSocket) {
    return { ok: false, ratio: null, direction: null, meshOk: false, centerDistance_mm: null, reason: `same socket ${fromSocket}` };
  }
  for (const [label, v] of [["teethFrom", teethFrom], ["teethTo", teethTo]]) {
    if (!Number.isInteger(v)) {
      return { ok: false, ratio: null, direction: null, meshOk: false, centerDistance_mm: null, reason: `${label} ${v} not an integer` };
    }
    if (v < minTeeth) {
      return { ok: false, ratio: null, direction: null, meshOk: false, centerDistance_mm: null, reason: `${label} ${v} < min ${minTeeth}` };
    }
  }
  const centerDistance_mm = centerDistanceMm(fromPos, toPos);
  return {
    ok: true,
    ratio: teethFrom / teethTo,
    direction: directionForKind(kind),
    meshOk: centerDistance_mm === null ? null : centerDistance_mm > 0,
    centerDistance_mm,
    reason: "OK"
  };
}
