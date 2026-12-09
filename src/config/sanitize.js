// src/config/sanitize.js — sanitizeConfig, re-based to the Phase 1 clamp
// table (PHASE1-DIFF-REPORT §3.4; Phase 1 file sanitizeCfg lines 961-978).
// Phase 1 clamps: bore max 160 (was 165), deckHeight floor stroke*1.55+45
// (was *1.65+42) / max 400 (was 420), boreSpacing floor bore+8 (was +7),
// skirtDepth 30-135 (was 25-140), mainBore max 115 (was 120), wallThick
// min 4 (was 6), linerThick 1.5-14 (was 2-12). New Phase 1 fields:
// webThick 6-32, linerFlangeT 2-12, xrayOpac 0.06-1.0, sideRibs,
// linerType / linerPressUm / linerSeals / linerSealCount / linerFireRing.
// Phase 1 sanitize does NOT force bankAngleDeg/bankOffsetX for inline —
// the Phase 1 default itself is inline with bankAngleDeg 90 /
// bankOffsetX 20 — so those are clamped, never zeroed. Fallback defaults
// inside are the Phase 1 defaults (grade EST where they are a guess, see
// grades.js).

import { clamp } from "../utils.js";
import { METAL_MATERIALS } from "../materials/index.js";

export function sanitizeConfig(raw) {
  const c = structuredClone(raw);
  c.layout = ["inline", "v_angle", "boxer"].includes(c.layout) ? c.layout : "inline";
  c.cylCount = Math.round(clamp(Number(c.cylCount) || 1, 1, 12));
  if (c.layout !== "inline") {
    if (c.cylCount < 2) c.cylCount = 2;
    if (c.cylCount % 2 !== 0) c.cylCount += 1;
    if (c.cylCount > 12) c.cylCount = 12;
  } else {
    c.cylCount = Math.min(8, c.cylCount);
  }
  // Preserve as-given when finite (old presets carry inline 0 / 0; the
  // Phase 1 default carries inline 90 / 20) — clamp, never zero, never
  // force a fallback over a real 0.
  c.bankAngleDeg = c.layout === "boxer" ? 180
    : (Number.isFinite(Number(c.bankAngleDeg)) ? clamp(Number(c.bankAngleDeg), 0, 180) : 90);
  c.bankOffsetX = Number.isFinite(Number(c.bankOffsetX)) ? clamp(Number(c.bankOffsetX), 0, 45) : 20;
  c.bore = clamp(Number(c.bore) || 84, 35, 160);
  c.stroke = clamp(Number(c.stroke) || 86, 30, 180);
  c.boreSpacing = Math.max(c.bore + 8, clamp(Number(c.boreSpacing) || 96, 45, 200));
  c.deckHeight = Math.max(c.stroke * 1.55 + 45, clamp(Number(c.deckHeight) || 215, 110, 400));
  c.skirtDepth = clamp(Number(c.skirtDepth) || 62, 30, 135);
  c.mainBore = clamp(Number(c.mainBore) || 56, 28, 115);
  c.wallThick = clamp(Number(c.wallThick) || 10, 4, 28);
  c.webThick = clamp(Number(c.webThick) || 18, 6, 32);
  c.sideRibs = c.sideRibs !== undefined ? Boolean(c.sideRibs) : true;
  c.jacketGap = clamp(Number(c.jacketGap) || 10, 4, 24);
  c.linerThick = clamp(Number(c.linerThick) || 5.0, 1.5, 14);
  c.linerType = c.linerType === "dry_sleeve" ? "dry_sleeve" : "wet_liner";
  c.linerFlangeT = clamp(Number(c.linerFlangeT) || 6.0, 2, 12);
  c.linerPressUm = clamp(Number(c.linerPressUm) || 25, 0, 80);
  c.linerSeals = c.linerSeals !== undefined ? Boolean(c.linerSeals) : true;
  c.linerSealCount = [1, 2, 3].includes(Number(c.linerSealCount)) ? Number(c.linerSealCount) : 2;
  c.linerFireRing = c.linerFireRing !== undefined ? Boolean(c.linerFireRing) : true;
  c.xrayOpac = clamp(Number(c.xrayOpac) || 0.28, 0.06, 1.0);
  c.deckStyle = ["closed_deck", "semi_closed", "open_deck"].includes(c.deckStyle) ? c.deckStyle : "closed_deck";
  c.material = METAL_MATERIALS[c.material] ? c.material : "cast_iron_gg25";
  c.mainBoltStyle = ["2bolt", "4bolt", "6bolt_cross"].includes(c.mainBoltStyle) ? c.mainBoltStyle : "4bolt";
  c.headBoltsPerCyl = Number(c.headBoltsPerCyl) === 6 ? 6 : 4;
  c.inBlockCam = c.inBlockCam === "enabled" ? "enabled" : "na";
  c.camY = clamp(Number(c.camY) || 95, -60, 260);
  c.camZ = clamp(Number(c.camZ) || 0, -160, 160);
  c.camBoreD = clamp(Number(c.camBoreD) || 44, 22, 75);
  c.camLifterBosses = Boolean(c.camLifterBosses);
  c.balancerMode = ["na", "single", "dual"].includes(c.balancerMode) ? c.balancerMode : "na";
  c.balBoreD = clamp(Number(c.balBoreD) || 32, 18, 65);
  c.bal1Y = clamp(Number(c.bal1Y) || 22, -95, 180);
  c.bal1Z = clamp(Number(c.bal1Z) || -76, -180, 180);
  c.bal2Y = clamp(Number(c.bal2Y) || 36, -95, 180);
  c.bal2Z = clamp(Number(c.bal2Z) || 76, -180, 180);
  c.oilMainY = clamp(Number(c.oilMainY) || 58, -20, 220);
  c.oilMainZ = clamp(Number(c.oilMainZ) || -64, -170, 170);
  c.oilMainD = clamp(Number(c.oilMainD) || 12, 6, 24);
  c.oilFilterSide = Number(c.oilFilterSide) >= 0 ? 1 : -1;
  c.oilSquirters = Boolean(c.oilSquirters);
  c.jacketDepthPct = clamp(Number(c.jacketDepthPct) || 78, 40, 95);
  c.waterInletD = clamp(Number(c.waterInletD) || 36, 18, 60);
  c.freezePlugD = clamp(Number(c.freezePlugD) || 34, 16, 50);
  return c;
}
