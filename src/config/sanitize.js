// src/config/sanitize.js — sanitizeConfig (basis §4, verbatim).
// Enforcement point for CONFIG_SCHEMA. Fallback defaults inside are the
// basis defaults (grade EST where they are a guess, see grades.js).

import { clamp } from "../utils.js";
import { METAL_MATERIALS } from "../materials/index.js";

export function sanitizeConfig(raw) {
  const c = structuredClone(raw);
  c.layout = ["inline", "v_angle", "boxer"].includes(c.layout) ? c.layout : "inline";
  c.cylCount = Math.round(clamp(Number(c.cylCount) || 4, 1, 12));
  if (c.layout !== "inline") {
    if (c.cylCount < 2) c.cylCount = 2;
    if (c.cylCount % 2 !== 0) c.cylCount += 1;
    if (c.cylCount > 12) c.cylCount = 12;
  } else {
    c.cylCount = Math.min(8, c.cylCount);
  }
  c.bankAngleDeg = c.layout === "inline" ? 0 : (c.layout === "boxer" ? 180 : clamp(Number(c.bankAngleDeg) || 90, 15, 165));
  c.bankOffsetX = c.layout === "inline" ? 0 : clamp(Number(c.bankOffsetX) || 20, 0, 45);
  c.bore = clamp(Number(c.bore) || 96, 35, 165);
  c.stroke = clamp(Number(c.stroke) || 103, 30, 180);
  c.boreSpacing = Math.max(c.bore + 7, clamp(Number(c.boreSpacing) || 108, 45, 200));
  c.deckHeight = Math.max(c.stroke * 1.65 + 42, clamp(Number(c.deckHeight) || 256, 100, 420));
  c.skirtDepth = clamp(Number(c.skirtDepth) || 76, 25, 140);
  c.mainBore = clamp(Number(c.mainBore) || 66, 28, 120);
  c.wallThick = clamp(Number(c.wallThick) || 11, 6, 28);
  c.jacketGap = clamp(Number(c.jacketGap) || 10, 4, 24);
  c.linerThick = clamp(Number(c.linerThick) || 4.5, 2, 12);
  c.deckStyle = ["closed_deck", "semi_closed", "open_deck"].includes(c.deckStyle) ? c.deckStyle : "closed_deck";
  c.material = METAL_MATERIALS[c.material] ? c.material : "cast_iron_gg25";
  c.mainBoltStyle = ["2bolt", "4bolt", "6bolt_cross"].includes(c.mainBoltStyle) ? c.mainBoltStyle : "4bolt";
  c.headBoltsPerCyl = Number(c.headBoltsPerCyl) === 6 ? 6 : 4;
  c.inBlockCam = c.inBlockCam === "enabled" ? "enabled" : "na";
  c.camY = clamp(Number(c.camY) || 112, -60, 260);
  c.camZ = clamp(Number(c.camZ) || 0, -160, 160);
  c.camBoreD = clamp(Number(c.camBoreD) || 48, 22, 75);
  c.camLifterBosses = Boolean(c.camLifterBosses);
  c.balancerMode = ["na", "single", "dual"].includes(c.balancerMode) ? c.balancerMode : "na";
  c.balBoreD = clamp(Number(c.balBoreD) || 36, 18, 65);
  c.bal1Y = clamp(Number(c.bal1Y) || 28, -95, 180);
  c.bal1Z = clamp(Number(c.bal1Z) || -82, -180, 180);
  c.bal2Y = clamp(Number(c.bal2Y) || 52, -95, 180);
  c.bal2Z = clamp(Number(c.bal2Z) || 82, -180, 180);
  c.oilMainY = clamp(Number(c.oilMainY) || 68, -20, 220);
  c.oilMainZ = clamp(Number(c.oilMainZ) || -70, -170, 170);
  c.oilMainD = clamp(Number(c.oilMainD) || 13, 6, 24);
  c.oilFilterSide = Number(c.oilFilterSide) >= 0 ? 1 : -1;
  c.oilSquirters = Boolean(c.oilSquirters);
  c.jacketDepthPct = clamp(Number(c.jacketDepthPct) || 78, 40, 95);
  c.waterInletD = clamp(Number(c.waterInletD) || 36, 18, 60);
  c.freezePlugD = clamp(Number(c.freezePlugD) || 34, 16, 50);
  return c;
}

