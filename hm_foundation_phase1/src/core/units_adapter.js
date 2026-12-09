/**
 * Units Adapter — Boundary Layer ONLY.
 * All physics solvers (rigid-body, rotational, inertia, vibration, pipe dynamics, stress)
 * operate strictly in base SI units: m, kg, s, rad/s, N, N·m, Pa, K, m³/s.
 * Geometry authoring / UI display converts exclusively through this adapter.
 */
export const Units = Object.freeze({
  MM_TO_M: 1e-3,
  M_TO_MM: 1e3,
  DEG_TO_RAD: Math.PI / 180,
  RAD_TO_DEG: 180 / Math.PI,
  BAR_TO_PA: 1e5,
  PA_TO_BAR: 1e-5,
  KPA_TO_PA: 1e3,
  PA_TO_KPA: 1e-3,
  MPA_TO_PA: 1e6,
  PA_TO_MPA: 1e-6,

  mmToM: (mm) => mm * 1e-3,
  mToMm: (m) => m * 1e3,
  rpmToRadS: (rpm) => (rpm * Math.PI * 2) / 60,
  radSToRpm: (radS) => (radS * 60) / (Math.PI * 2),
  cToK: (c) => c + 273.15,
  kToC: (k) => k - 273.15,
  lMinToM3S: (lMin) => (lMin * 1e-3) / 60,
  m3SToLMin: (m3s) => m3s * 1e3 * 60,
  barToPa: (bar) => bar * 1e5,
  paToBar: (pa) => pa * 1e-5,
  vecMmToM: (v) => [v[0] * 1e-3, v[1] * 1e-3, v[2] * 1e-3],
  vecMToMm: (v) => [v[0] * 1e3, v[1] * 1e3, v[2] * 1e3]
});

export function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}
