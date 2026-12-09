// src/materials/index.js — 5-alloy database (basis §1, verbatim values).
// Provenance: basis HTML material table only — no independent source cited
// in this repo, so every alloy grades SINGLE-SOURCE (see src/config/grades.js).
// Values are copied exactly; nothing re-sourced, nothing "corrected".

export const METAL_MATERIALS = Object.freeze({
  cast_iron_gg25: {
    id: "cast_iron_gg25", code: "GG25", name: "Gray Cast Iron (GG25)",
    density_g_cm3: 7.20, youngs_GPa: 115, yield_MPa: 250, thermal_k_WmK: 48,
    cte_ppm_K: 11.0, cp_JkgK: 460, color: "#3d4654", metalness: 0.65, roughness: 0.62
  },
  cgi_450: {
    id: "cgi_450", code: "CGI-450", name: "Compacted Graphite Iron (CGI-450)",
    density_g_cm3: 7.10, youngs_GPa: 145, yield_MPa: 450, thermal_k_WmK: 38,
    cte_ppm_K: 11.5, cp_JkgK: 465, color: "#333c48", metalness: 0.70, roughness: 0.56
  },
  alu_a356_t6: {
    id: "alu_a356_t6", code: "A356-T6", name: "Cast Aluminum (A356-T6)",
    density_g_cm3: 2.68, youngs_GPa: 72.4, yield_MPa: 205, thermal_k_WmK: 151,
    cte_ppm_K: 21.5, cp_JkgK: 963, color: "#9da9b8", metalness: 0.78, roughness: 0.38
  },
  billet_6061_t6: {
    id: "billet_6061_t6", code: "6061-T6", name: "CNC Billet Aluminum (6061-T6)",
    density_g_cm3: 2.70, youngs_GPa: 68.9, yield_MPa: 276, thermal_k_WmK: 167,
    cte_ppm_K: 23.6, cp_JkgK: 896, color: "#d5dfe9", metalness: 0.90, roughness: 0.20
  },
  magnesium_aj62: {
    id: "magnesium_aj62", code: "Mg-AJ62", name: "Magnesium-Alu Alloy (AJ62)",
    density_g_cm3: 1.80, youngs_GPa: 45.0, yield_MPa: 140, thermal_k_WmK: 72,
    cte_ppm_K: 26.0, cp_JkgK: 1020, color: "#adb6c2", metalness: 0.72, roughness: 0.44
  }
});

export const MATERIAL_CODES = Object.freeze(Object.keys(METAL_MATERIALS));
