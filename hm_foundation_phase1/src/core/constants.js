/**
 * Canonical Option-A Coordinate Standard & Pure SI Material/Fluid Properties.
 * Zero hardcoded real-world engine presets; external configs enter via loader lane.
 */
export const COORD_STANDARD = Object.freeze({
  id: "HMTECH_OPTION_A_RIGHT_HANDED",
  version: "1.0.0",
  axes: Object.freeze({
    X: "+X front / -X rear",
    Y: "+Y crankcase-to-deck / -Y floor",
    Z: "-Z intake side / +Z exhaust side"
  }),
  physics_unit: "SI (m, kg, s, rad/s, N, Pa, K)",
  cad_display_unit: "mm",
  glb_export_unit: "m"
});

// Pure SI Metal Properties: rho (kg/m³), E (Pa), yield (Pa), uts (Pa), k (W/m·K), cte (1/K), cp (J/kg·K)
export const METAL_ALLOYS = Object.freeze({
  cast_iron_gg25: {
    id: "cast_iron_gg25", code: "GG25", name: "Gray Cast Iron GG25",
    rho_kg_m3: 7200, E_Pa: 115e9, yield_Pa: 245e6, uts_Pa: 260e6,
    k_WmK: 48, cte_1_K: 11.0e-6, cp_JkgK: 460,
    color: "#3d4654", metalness: 0.65, roughness: 0.62
  },
  cgi_450: {
    id: "cgi_450", code: "CGI-450", name: "Compacted Graphite CGI-450",
    rho_kg_m3: 7100, E_Pa: 145e9, yield_Pa: 420e6, uts_Pa: 460e6,
    k_WmK: 38, cte_1_K: 11.5e-6, cp_JkgK: 465,
    color: "#323b47", metalness: 0.72, roughness: 0.55
  },
  alu_a356_t6: {
    id: "alu_a356_t6", code: "A356-T6", name: "Cast Aluminum A356-T6",
    rho_kg_m3: 2680, E_Pa: 72.4e9, yield_Pa: 195e6, uts_Pa: 230e6,
    k_WmK: 151, cte_1_K: 21.5e-6, cp_JkgK: 963,
    color: "#9faab8", metalness: 0.78, roughness: 0.36
  },
  billet_6061_t6: {
    id: "billet_6061_t6", code: "6061-T6", name: "CNC Billet 6061-T6",
    rho_kg_m3: 2700, E_Pa: 68.9e9, yield_Pa: 276e6, uts_Pa: 310e6,
    k_WmK: 167, cte_1_K: 23.6e-6, cp_JkgK: 896,
    color: "#d4dfe9", metalness: 0.90, roughness: 0.20
  },
  magnesium_aj62: {
    id: "magnesium_aj62", code: "Mg-AJ62", name: "Magnesium AJ62 Alloy",
    rho_kg_m3: 1800, E_Pa: 45.0e9, yield_Pa: 130e6, uts_Pa: 185e6,
    k_WmK: 72, cte_1_K: 26.0e-6, cp_JkgK: 1020,
    color: "#adb7c4", metalness: 0.72, roughness: 0.44
  }
});

// Pure SI Engine Mount Specs: k (N/m), c (N·s/m)
export const MOUNT_SPECS = Object.freeze({
  rubber: { id: "rubber", name: "Elastomer Rubber", k_N_m: 4.2e5, c_Ns_m: 1.8e4, color: "#1c212b" },
  poly:   { id: "poly",   name: "Polyurethane Sport", k_N_m: 1.2e6, c_Ns_m: 3.2e4, color: "#b45309" },
  solid:  { id: "solid",  name: "Solid Billet Rigid", k_N_m: 4.5e6, c_Ns_m: 6.5e4, color: "#cbd5e1" }
});

// Pure SI Fluid Reference Properties
export const FLUID_PROPS = Object.freeze({
  oil_5w30:  { rho_kg_m3: 865, cp_JkgK: 2100 },
  coolant50: { rho_kg_m3: 1045, cp_JkgK: 3650, mu_PaS: 0.00075 }
});

export function createDefaultFoundationConfig() {
  return {
    config_name: "Foundation_Phase1_1Cyl",
    layout: "inline",         // inline | v_angle | boxer
    cylCount: 1,              // 1..8 inline, 2..12 even V/boxer
    bankAngleDeg: 90,
    bankOffsetMm: 20,
    boreMm: 84,
    strokeMm: 86,
    boreSpacingMm: 96,
    deckHeightMm: 215,
    skirtDepthMm: 62,
    mainBoreMm: 56,
    wallThickMm: 10,
    webThickMm: 18,
    jacketGapMm: 10,
    jacketDepthPct: 78,
    deckStyle: "closed_deck", // closed_deck | semi_closed | open_deck
    sideRibs: true,
    material: "cast_iron_gg25",
    mainBoltStyle: "4bolt",   // 2bolt | 4bolt | 6bolt_cross
    timingPlatePos: "front",  // front | rear | both | none
    timingPlateThickMm: 12,
    oilMainYMm: 58,
    oilMainZMm: -64,
    oilMainDMm: 12,
    linerType: "wet_liner",   // wet_liner | dry_sleeve
    linerThickMm: 5.0,
    linerFlangeMm: 6.0,
    linerPressUm: 25,
    linerSeals: true,
    linerSealCount: 2,
    linerFireRing: true
  };
}
