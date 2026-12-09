// src/environment/fluids.js — ambient + oil/coolant properties.
// Vogel oil-viscosity law and the fluid constants live here; the block core
// imports them (basis inlined them in HMBlockPhysicsCore.step).
// NOTE (basis behaviour, kept): input.ambient_C (default 28 C) is carried in
// the pushInput packet but the block core's step() never consumes it.

// EST: Vogel-type fit for 5W-30 as given in the basis (~0.008-0.014 Pa.s at 90-100 C).
export function oilViscosityPaS(tOilC) {
  return 0.0038 * Math.exp(920 / (tOilC + 95) - 920 / 190);
}

// EST: basis constants used in the oil Reynolds number / coolant circuit.
export const OIL_DENSITY_KG_M3 = 870;
export const COOLANT_DENSITY_KG_L = 1.04; // kg/L, 50/50 coolant mix as in basis
export const COOLANT_CP_J_KG_K = 3800;

export const AMBIENT_DEFAULT_C = 28; // basis default ambient_C in the input packet
