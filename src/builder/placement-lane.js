// src/builder/placement-lane.js — PLACEMENT LANE (Part 4).
// STUB ONLY — documented extension point, NO implementation.
// Han's prompt: "NOT this phase: position-pick → part list → place
// model (leave a lane only)". Nothing in this file picks a position,
// lists parts, or places a model, and nothing in this file may be
// imported as if it did: there is no placeModel, no pickPosition, no
// part-list builder here. The lane records WHERE the later phase plugs
// in, so the work then is wiring, not re-architecture.
//
// Where the later phase plugs in (hooks — names, not code):
//   Registry hooks (the later phase reads/writes these, it does not
//   replace them):
//     - src/builder/parts.js addPart(kind, sceneRoot) — the part
//       factory the lane calls once a model is chosen; the lane never
//       builds its own mesh path.
//     - src/builder/parts.js nextSlot() / placeOnGrid(obj, x, z) —
//       the grid the lane's picked position snaps onto (or replaces
//       with a picked position, same bbox-bottom-at-y=0 rule).
//     - src/physics/world-state.js registerPart(state, {...}) — the
//       registry entry for a placed model (id P_###_<kind>).
//     - src/builder/history.js pushHistory(history, label, undo, redo)
//       — every lane placement pushes an inverse (remove the placed
//       root), like every other mutating action.
//   UI slot (the later phase's surface, reserved, not built):
//     - builder.html left panel, below the palette: a "Place" section
//       (mode button + part-list host + picked-position readout).
//       The section does not exist yet; the mode key is reserved as 6
//       (modes 1-5 are taken: Drag/Edit, Drill, Bolt, Measure,
//       Connect) and the lane must not reuse a taken key.
//   Geometry contract the lane must keep:
//     - a placed model lands bbox-bottom at y = 0 (placeOnGrid rule);
//     - a placed model gets a unique name (parts.js COUNTERS rule);
//     - a placed Block is rejected (one Block at a time — the palette
//       rule, src/builder/parts.js).

export const PLACEMENT_LANE = Object.freeze({
  status: "STUB",
  phase: "later — not Part 4",
  hooks: Object.freeze({
    registry: Object.freeze([
      "src/builder/parts.js addPart(kind, sceneRoot)",
      "src/builder/parts.js nextSlot() / placeOnGrid(obj, x, z)",
      "src/physics/world-state.js registerPart(state, {...})",
      "src/builder/history.js pushHistory(history, label, undo, redo)"
    ]),
    uiSlot: "builder.html left panel, below the palette: Place section (mode key 6, reserved)",
    geometryContract: Object.freeze([
      "bbox bottom at y = 0 (placeOnGrid rule)",
      "unique name per kind (parts.js COUNTERS rule)",
      "Block placement rejected (one Block at a time)"
    ])
  })
});

// The lane's hook table, for the later phase to read (and for the
// harness to assert the stub documents the hooks without implementing
// a placement). Returns a fresh copy; mutating it changes nothing.
export function placementLaneHooks() {
  return JSON.parse(JSON.stringify(PLACEMENT_LANE.hooks));
}
