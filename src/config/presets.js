// src/config/presets.js — 5 basis presets + the Phase 1 generic default.
// Phase 1 (2026-12-09) deleted all hardcoded presets; the refactor keeps
// the basis presets as the built-in source (external JSON stays the other
// pipeline). Twin-independence (Han, binding): NO Twin values here — the
// default is Phase 1's OWN generic config (Custom_Foundation_1Cyl 84x86,
// balancer "na", cast_iron_gg25); the former hm_1cyl Twin preset is REMOVED.
// The 5 basis presets are copied EXACTLY from the old basis.

export const REAL_ENGINE_PRESETS = [
  {
    key: "custom_foundation_1cyl", label: "Custom Foundation 1Cyl", sub: "84×86mm • Phase 1 generic default",
    config: {
      // Phase 1 default config, quoted verbatim (hm_block_foundation_
      // phase1_0_ohkp.html lines 722-758). engine_name mirrors
      // config_name: our readouts/bench/export read engine_name.
      config_name: "Custom_Foundation_1Cyl",
      engine_name: "Custom_Foundation_1Cyl",
      layout: "inline", cylCount: 1, bankAngleDeg: 90, bankOffsetX: 20,
      bore: 84, stroke: 86, boreSpacing: 96, deckHeight: 215,
      skirtDepth: 62, mainBore: 56, wallThick: 10, webThick: 18,
      jacketGap: 10, jacketDepthPct: 78, deckStyle: "closed_deck",
      sideRibs: true, material: "cast_iron_gg25",
      mainBoltStyle: "4bolt", headBoltsPerCyl: 4,
      inBlockCam: "na", camY: 95, camZ: -62, camBoreD: 44, camLifterBosses: false,
      balancerMode: "na",
      balBoreD: 32, bal1Y: 22, bal1Z: -76, bal2Y: 36, bal2Z: 76,
      oilMainY: 58, oilMainZ: -64, oilMainD: 12, oilFilterSide: -1, oilSquirters: true,
      linerType: "wet_liner", linerThick: 5.0, linerFlangeT: 6.0,
      linerPressUm: 25, linerSeals: true, linerSealCount: 2, linerFireRing: true,
      waterInletD: 36, freezePlugD: 34, xrayOpac: 0.28
    }
  },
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
export const DEFAULT_PRESET_KEY = "custom_foundation_1cyl";
