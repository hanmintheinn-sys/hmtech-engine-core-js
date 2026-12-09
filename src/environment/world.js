// src/environment/world.js — THE PHYSICS WORLD / SANDBOX (Han, 2026-12-09):
// "Environment physics boundary ကို အရပ်လုပ် — Physics world / sandbox
// ပုံလိုမျိုး" (Make the environment physics boundary a place — like a
// physics world / sandbox.)
//
// THE BOUNDARY: the engine runs INSIDE a world. The world owns everything
// outside the engine — ambient air, ambient pressure, ambient temperature —
// and hands it across ONE explicit boundary to the cores. The cores never
// invent ambient conditions, never hardcode them, and never reach past the
// boundary for them. What crosses the boundary:
//   world -> input packet : ambient_C (main.js fills it via worldToInput)
//   world -> core (future): ambient_kPa, air_density_kg_m3 — when a core
//     consumes them (the block core does not yet; basis behaviour kept).
//   environment -> core   : fluid properties (oilViscosityPaS, densities,
//     cp) through src/environment/fluids.js imports — the core consumes
//     them, never defines them.
// What NEVER crosses: no core parameter, no preset value, no Twin value.
// Humidity is GAP (no source) — the world carries no humidity value rather
// than an invented one.

export const WORLD_BOUNDARY_VERSION = "1.0.0";

// Standard gravity (m/s²) — a defined constant (9.80665 exact by
// definition), VERIFIED. The world owns gravity; no core defines it.
// The block core does not consume it; the live mount step does.
export const STANDARD_GRAVITY_M_S2 = 9.80665;

// Dry-air gas constant (J/kg·K) — a universal physics constant, global maths.
const R_DRY_AIR_J_KG_K = 287.05;

// World presets. One row per world, never merged across places.
export const WORLD_PRESETS = Object.freeze({
  // Standard sea-level atmosphere — VERIFIED as a defined standard
  // (101.325 kPa, 15 °C is ISA; 28 °C is the basis ambient default).
  STANDARD: Object.freeze({
    name: "STANDARD",
    ambient_C: 28,
    ambient_kPa: 101.325,
    note: "Standard sea-level atmosphere; 28 C is the basis ambient default."
  }),
  // Han's shop in Aungpan — SINGLE-SOURCE (Twin/SIL B3 record: Aungpan
  // ambient ≈ 86.8 kPa vs prototype default 101.325 kPa). 28 C is the
  // basis ambient default, carried over.
  AUNGPAN: Object.freeze({
    name: "AUNGPAN",
    ambient_C: 28,
    ambient_kPa: 86.8,
    note: "Aungpan shop ambient, SINGLE-SOURCE (Twin/SIL B3 record, ≈86.8 kPa)."
  })
});

// Build a world from a preset name ("AUNGPAN" | "STANDARD") or a preset
// object. Derived air density comes from the ideal-gas law — global maths
// inside the environment, never inside a core. Default preset is STANDARD
// (101.325 kPa): the Phase 1 file's own values are the base (Twin-
// independence, Han 2026-12-09 23:39, binding) — AUNGPAN stays a preset.
// mountType is the fitted mount (Phase 1 worldEnv.mountType, default
// "rubber"); the live mount step reads it from here.
export function createWorld(preset = "STANDARD", mountType = "rubber") {
  const p = typeof preset === "string" ? WORLD_PRESETS[preset] : preset;
  if (!p) throw new Error(`Unknown world preset: ${preset}`);
  const ambient_K = p.ambient_C + 273.15;
  const air_density_kg_m3 =
    (p.ambient_kPa * 1000) / (R_DRY_AIR_J_KG_K * ambient_K);
  return Object.freeze({
    preset: p.name,
    ambient_C: p.ambient_C,
    ambient_kPa: p.ambient_kPa,
    air_density_kg_m3: Number(air_density_kg_m3.toFixed(3)),
    gravity_m_s2: STANDARD_GRAVITY_M_S2,
    mountType: p.mountType ?? mountType,
    humidity_pct: null, // GAP — no source; never invented
    note: p.note
  });
}

// The bridge across the boundary: what the world puts into the core's
// input packet. The packet shape is the Twin's; the world supplies the
// VALUES for the ambient fields.
export function worldToInput(world) {
  return { ambient_C: world.ambient_C };
}
