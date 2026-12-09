// src/config/parse.js — real-engine config JSON reader with aliases (basis §6, verbatim).
// Supports flat block config and nested HMTECH 02_config / Twin formats
// (rawObj.engine || rawObj.block || rawObj). Pure: takes the base config as
// an argument instead of reading the app-global activeConfig.

import { METAL_MATERIALS } from "../materials/index.js";
import { REAL_ENGINE_PRESETS } from "./presets.js";

// Default base config when the caller passes none: the Phase 1 generic
// default (Custom_Foundation_1Cyl). The one-arg call used to throw
// (structuredClone(undefined)) — any payload with engine_name died.
const DEFAULT_BASE_CONFIG = () => structuredClone(
  REAL_ENGINE_PRESETS.find((p) => p.key === "custom_foundation_1cyl").config
);

export function parseRealEngineConfigJson(rawObj, baseConfig = null) {
  const merged = structuredClone(baseConfig ?? DEFAULT_BASE_CONFIG());
  const src = rawObj.engine || rawObj.block || rawObj;
  const mapNum = (destKey, ...srcKeys) => {
    for (const sk of srcKeys) if (src[sk] !== undefined && Number.isFinite(Number(src[sk]))) { merged[destKey] = Number(src[sk]); return; }
  };
  if (src.engine_name || rawObj.name || rawObj.preset_id) merged.engine_name = String(src.engine_name || rawObj.name || rawObj.preset_id);
  if (src.layout) merged.layout = src.layout;
  mapNum("cylCount", "cylCount", "cylinders", "num_cylinders", "n_cyl");
  mapNum("bankAngleDeg", "bankAngleDeg", "bank_angle_deg", "v_angle_deg");
  mapNum("bankOffsetX", "bankOffsetX", "bank_offset_mm");
  mapNum("bore", "bore", "bore_mm");
  mapNum("stroke", "stroke", "stroke_mm");
  mapNum("boreSpacing", "boreSpacing", "bore_spacing_mm", "cyl_pitch_mm");
  mapNum("deckHeight", "deckHeight", "deck_height_mm");
  mapNum("skirtDepth", "skirtDepth", "skirt_depth_mm");
  mapNum("mainBore", "mainBore", "main_bore_mm", "main_journal_mm");
  mapNum("wallThick", "wallThick", "wall_thick_mm");
  mapNum("jacketGap", "jacketGap", "jacket_gap_mm");
  mapNum("linerThick", "linerThick", "liner_thick_mm");
  if (src.deckStyle || src.deck_style) merged.deckStyle = src.deckStyle || src.deck_style;
  if (src.material && METAL_MATERIALS[src.material]) merged.material = src.material;
  if (src.mainBoltStyle) merged.mainBoltStyle = src.mainBoltStyle;
  if (src.headBoltsPerCyl) merged.headBoltsPerCyl = src.headBoltsPerCyl;
  if (src.inBlockCam !== undefined) merged.inBlockCam = src.inBlockCam === true ? "enabled" : (src.inBlockCam === false ? "na" : src.inBlockCam);
  mapNum("camY", "camY", "cam_y_mm"); mapNum("camZ", "camZ", "cam_z_mm"); mapNum("camBoreD", "camBoreD", "cam_bore_mm");
  if (src.balancerMode !== undefined) merged.balancerMode = src.balancerMode;
  mapNum("balBoreD", "balBoreD", "balancer_bore_mm");
  mapNum("bal1Y", "bal1Y"); mapNum("bal1Z", "bal1Z"); mapNum("bal2Y", "bal2Y"); mapNum("bal2Z", "bal2Z");
  mapNum("oilMainY", "oilMainY"); mapNum("oilMainZ", "oilMainZ"); mapNum("oilMainD", "oilMainD");
  if (src.oilSquirters !== undefined) merged.oilSquirters = Boolean(src.oilSquirters);
  return merged;
}
