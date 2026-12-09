// src/config/ — sanitize + presets + JSON parse + schema + grades.
export * from "./coordinate.js";
export * from "./presets.js";
export * from "./schema.js";
export * from "./grades.js";
export * from "./sanitize.js";
export * from "./parse.js";
import { REAL_ENGINE_PRESETS } from "./presets.js";
// Default engine is Phase 1's own generic config — Custom_Foundation_1Cyl
// 84x86 (Han, binding: Twin-independence — NO Twin 78x62, NO balancer
// "single", NO AUNGPAN default). The other presets stay one click away.
export const DEFAULT_CONFIG = structuredClone(
  REAL_ENGINE_PRESETS.find((p) => p.key === "custom_foundation_1cyl").config
);
