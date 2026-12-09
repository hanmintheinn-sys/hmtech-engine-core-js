// src/materials/index.js — 5-alloy database (Phase 1 re-base, Part 2).
// Provenance: the Phase 1 file's METAL_ALLOYS table
// (hm_block_foundation_phase1_0_ohkp.html lines 707-712), graded EST —
// the file cites no source for any yield. Yields are the Phase 1 values
// (GG25 245, CGI 420, A356 195, Mg 130; 6061-T6 unchanged at 276), NOT
// the old basis values (250 / 450 / 205 / 140). cp_JkgK is DROPPED: the
// Phase 1 file deletes it from METAL_ALLOYS with the deleted heat
// outputs (diff report §3.2) — nothing in the Phase 1 physics reads it.

export const METAL_MATERIALS = Object.freeze({
  cast_iron_gg25: {
    id: "cast_iron_gg25", code: "GG25", name: "Gray Cast Iron (GG25)",
    density_g_cm3: 7.20, youngs_GPa: 115, yield_MPa: 245, thermal_k_WmK: 48,
    cte_ppm_K: 11.0, color: "#3d4654", metalness: 0.65, roughness: 0.62
  },
  cgi_450: {
    id: "cgi_450", code: "CGI-450", name: "Compacted Graphite Iron (CGI-450)",
    density_g_cm3: 7.10, youngs_GPa: 145, yield_MPa: 420, thermal_k_WmK: 38,
    cte_ppm_K: 11.5, color: "#333c48", metalness: 0.70, roughness: 0.56
  },
  alu_a356_t6: {
    id: "alu_a356_t6", code: "A356-T6", name: "Cast Aluminum (A356-T6)",
    density_g_cm3: 2.68, youngs_GPa: 72.4, yield_MPa: 195, thermal_k_WmK: 151,
    cte_ppm_K: 21.5, color: "#9da9b8", metalness: 0.78, roughness: 0.38
  },
  billet_6061_t6: {
    id: "billet_6061_t6", code: "6061-T6", name: "CNC Billet Aluminum (6061-T6)",
    density_g_cm3: 2.70, youngs_GPa: 68.9, yield_MPa: 276, thermal_k_WmK: 167,
    cte_ppm_K: 23.6, color: "#d5dfe9", metalness: 0.90, roughness: 0.20
  },
  magnesium_aj62: {
    id: "magnesium_aj62", code: "Mg-AJ62", name: "Magnesium-Alu Alloy (AJ62)",
    density_g_cm3: 1.80, youngs_GPa: 45.0, yield_MPa: 130, thermal_k_WmK: 72,
    cte_ppm_K: 26.0, color: "#adb6c2", metalness: 0.72, roughness: 0.44
  }
});

export const MATERIAL_CODES = Object.freeze(Object.keys(METAL_MATERIALS));
