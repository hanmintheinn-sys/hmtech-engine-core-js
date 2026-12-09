// src/config/presets.js — 6 real-engine presets (basis §2).
// 1KD-FTV is the default (first entry). The other 5 presets are copied EXACTLY.
// HMTECH-1CYL carries Twin corrections F1/F2 (see inline comments); everything
// else in that preset is as in the basis. Twin-confirmed correct, kept as-is:
// bore 78.0 / stroke 62.0, layout inline, cylCount 1, bankAngleDeg 0,
// inBlockCam "na" (Twin is DOHC overhead cam). The remaining 1CYL block dims
// are Twin GAP / block-owned — graded in src/config/grades.js, never cited
// as Twin values.

export const REAL_ENGINE_PRESETS = [
  {
    key: "1kd_ftv", label: "Toyota 1KD-FTV", sub: "3.0L I4 CRDi • Dual Bal",
    config: {
      engine_name: "Toyota_1KD_FTV_3_0L_CRDi",
      layout: "inline", cylCount: 4, bankAngleDeg: 0, bankOffsetX: 0,
      bore: 96.0, stroke: 103.0, boreSpacing: 108.0, deckHeight: 256.0,
      skirtDepth: 76.0, mainBore: 66.0, wallThick: 11.0, jacketGap: 10.0, linerThick: 4.5,
      deckStyle: "closed_deck", material: "cast_iron_gg25",
      mainBoltStyle: "4bolt", headBoltsPerCyl: 4,
      inBlockCam: "na", camY: 112, camZ: -68, camBoreD: 48, camLifterBosses: false,
      balancerMode: "dual", balBoreD: 36, bal1Y: 28, bal1Z: -82, bal2Y: 52, bal2Z: 82,
      oilMainY: 68, oilMainZ: -70, oilMainD: 13, oilFilterSide: -1, oilSquirters: true,
      jacketDepthPct: 78, waterInletD: 36, freezePlugD: 34
    }
  },
  {
    key: "hm_1cyl", label: "HMTECH-1CYL", sub: "78×62mm Twin v1.1",
    config: {
      engine_name: "HMTECH_1CYL_Twin_v1_1",
      layout: "inline", cylCount: 1, bankAngleDeg: 0, bankOffsetX: 0,
      bore: 78.0, stroke: 62.0, boreSpacing: 88.0, deckHeight: 166.0,
      skirtDepth: 48.0, mainBore: 40.0, wallThick: 9.0, jacketGap: 8.5, linerThick: 4.0,
      deckStyle: "semi_closed", material: "cast_iron_gg25", // TWIN CORRECTION F1 (2026-12-09): basis said alu_a356_t6; Twin BLOCK is cast iron (GG25 class) — A356-T6 is the gasoline HEAD material, not the block.
      mainBoltStyle: "4bolt", headBoltsPerCyl: 4,
      inBlockCam: "na", camY: 75, camZ: -55, camBoreD: 36, camLifterBosses: false,
      balancerMode: "single", // TWIN CORRECTION F2 (2026-12-09): basis said "na"; Twin balancer.json — count 1, single balance shaft, k_bal 0.50, counter-rotating at crank speed, eccentric radius 30 mm, gear 40/40 = 1.0. balBoreD/bal1Y/bal1Z kept as basis values (unchanged).
      balBoreD: 28, bal1Y: 18, bal1Z: -64, bal2Y: 18, bal2Z: 64,
      oilMainY: 46, oilMainZ: -56, oilMainD: 10, oilFilterSide: -1, oilSquirters: true,
      jacketDepthPct: 75, waterInletD: 28, freezePlugD: 26
    }
  },
  {
    key: "td42t", label: "Nissan TD42T", sub: "4.2L I6 • In-Block Cam",
    config: {
      engine_name: "Nissan_TD42T_4_2L_I6_OHV",
      layout: "inline", cylCount: 6, bankAngleDeg: 0, bankOffsetX: 0,
      bore: 96.0, stroke: 92.0, boreSpacing: 108.0, deckHeight: 248.0,
      skirtDepth: 74.0, mainBore: 71.0, wallThick: 11.5, jacketGap: 10.5, linerThick: 5.0,
      deckStyle: "closed_deck", material: "cast_iron_gg25",
      mainBoltStyle: "4bolt", headBoltsPerCyl: 6,
      inBlockCam: "enabled", camY: 118, camZ: -74, camBoreD: 50, camLifterBosses: true,
      balancerMode: "na", balBoreD: 34, bal1Y: 24, bal1Z: -84, bal2Y: 24, bal2Z: 84,
      oilMainY: 66, oilMainZ: 74, oilMainD: 14, oilFilterSide: 1, oilSquirters: true,
      jacketDepthPct: 80, waterInletD: 40, freezePlugD: 38
    }
  },
  {
    key: "ls3_v8", label: "Chevy LS3 V8", sub: "6.2L 90° V8 • Valley Cam",
    config: {
      engine_name: "GM_LS3_6_2L_V8_OHV",
      layout: "v_angle", cylCount: 8, bankAngleDeg: 90, bankOffsetX: 21.0,
      bore: 103.25, stroke: 92.0, boreSpacing: 111.76, deckHeight: 234.7,
      skirtDepth: 88.0, mainBore: 65.0, wallThick: 10.5, jacketGap: 9.5, linerThick: 4.5,
      deckStyle: "semi_closed", material: "alu_a356_t6",
      mainBoltStyle: "6bolt_cross", headBoltsPerCyl: 4,
      inBlockCam: "enabled", camY: 114.8, camZ: 0.0, camBoreD: 55.0, camLifterBosses: true,
      balancerMode: "na", balBoreD: 34, bal1Y: 20, bal1Z: -95, bal2Y: 20, bal2Z: 95,
      oilMainY: 142, oilMainZ: 0, oilMainD: 14, oilFilterSide: -1, oilSquirters: false,
      jacketDepthPct: 74, waterInletD: 38, freezePlugD: 32
    }
  },
  {
    key: "v6_60", label: "3.5L 60° V6", sub: "60° V6 • Billet 6061",
    config: {
      engine_name: "HM_3_5L_60deg_V6_DOHC",
      layout: "v_angle", cylCount: 6, bankAngleDeg: 60, bankOffsetX: 20.0,
      bore: 92.0, stroke: 86.0, boreSpacing: 106.0, deckHeight: 222.0,
      skirtDepth: 76.0, mainBore: 62.0, wallThick: 10.0, jacketGap: 9.0, linerThick: 4.0,
      deckStyle: "closed_deck", material: "billet_6061_t6",
      mainBoltStyle: "6bolt_cross", headBoltsPerCyl: 4,
      inBlockCam: "na", camY: 115, camZ: 0, camBoreD: 48, camLifterBosses: false,
      balancerMode: "single", balBoreD: 32, bal1Y: 102, bal1Z: 0, bal2Y: 20, bal2Z: 80,
      oilMainY: 72, oilMainZ: 0, oilMainD: 13, oilFilterSide: -1, oilSquirters: true,
      jacketDepthPct: 76, waterInletD: 34, freezePlugD: 30
    }
  },
  {
    key: "ej20_h4", label: "Flat-4 Boxer", sub: "2.0L 180° Opposed",
    config: {
      engine_name: "Subaru_EJ20_Boxer_H4",
      layout: "boxer", cylCount: 4, bankAngleDeg: 180, bankOffsetX: 22.0,
      bore: 92.0, stroke: 75.0, boreSpacing: 113.0, deckHeight: 201.0,
      skirtDepth: 58.0, mainBore: 60.0, wallThick: 10.0, jacketGap: 9.0, linerThick: 4.5,
      deckStyle: "semi_closed", material: "alu_a356_t6",
      mainBoltStyle: "4bolt", headBoltsPerCyl: 6,
      inBlockCam: "na", camY: 90, camZ: 0, camBoreD: 42, camLifterBosses: false,
      balancerMode: "na", balBoreD: 30, bal1Y: 40, bal1Z: -75, bal2Y: 40, bal2Z: 75,
      oilMainY: 64, oilMainZ: 0, oilMainD: 12, oilFilterSide: -1, oilSquirters: true,
      jacketDepthPct: 75, waterInletD: 34, freezePlugD: 28
    }
  }
];

export function getPreset(key) {
  return REAL_ENGINE_PRESETS.find((p) => p.key === key) || null;
}
export const DEFAULT_PRESET_KEY = "1kd_ftv";
