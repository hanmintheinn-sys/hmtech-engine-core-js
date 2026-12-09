// src/config/ — sanitize + presets + JSON parse + schema + grades.
export * from "./coordinate.js";
export * from "./presets.js";
export * from "./schema.js";
export * from "./grades.js";
export * from "./sanitize.js";
export * from "./parse.js";
import { REAL_ENGINE_PRESETS } from "./presets.js";
// Default engine is the HMTECH-1CYL (Han, 2026-12-09: "1 cylinder block
// လုပ်ထား") — the 1-cylinder Twin block is the engine under test; the
// other presets stay one click away.
export const DEFAULT_CONFIG = structuredClone(
  REAL_ENGINE_PRESETS.find((p) => p.key === "hm_1cyl").config
);
