// src/config/ — sanitize + presets + JSON parse + schema + grades.
export * from "./coordinate.js";
export * from "./presets.js";
export * from "./schema.js";
export * from "./grades.js";
export * from "./sanitize.js";
export * from "./parse.js";
import { REAL_ENGINE_PRESETS } from "./presets.js";
export const DEFAULT_CONFIG = structuredClone(REAL_ENGINE_PRESETS[0].config);
