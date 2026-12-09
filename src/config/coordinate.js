// src/config/coordinate.js — LOCKED Option-A coordinate standard (basis §1, verbatim).
// Option-A is KEPT as-is: no Twin-term rename, no mirror bake here.
// The Twin's Factory->Twin converter (mirror + scale) consumes this frame.
// FRAME GATE (open item): the conversion is pinned for the Twin scene by the
// Twin first-hand; until then exports carry coordinate_standard + the mirror
// map note below and the frame gate stays OPEN (see REFACTOR-REPORT.md).

export const COORDINATE_STANDARD = Object.freeze({
  id: "HMTECH_OPTION_A_RIGHT_HANDED",
  version: "1.0.0",
  axes: { X: "+X front/pulley, -X bellhousing", Y: "+Y crank_to_deck", Z: "-Z intake, +Z exhaust" },
  authoring_unit: "mm",
  export_unit: "m",
  mm_to_m: 0.001,
  twin_mirror_map: "(x, y, z)_Factory -> (z, y, x)_Twin [1u=100mm]"
});

