// src/utils.js — shared leaf: DOM lookup, clamp, angle constants.
// Former module-scope helpers of the basis single file. No behaviour change.

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;
export const el = (id) => document.getElementById(id);
export const clamp = (v, lo, hi) => (v < lo ? lo : (v > hi ? hi : v));
