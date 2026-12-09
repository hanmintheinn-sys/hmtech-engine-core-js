// src/physics/mount-tilt.js — Mount tilt, STEP 1 (Han, 2026-12-09).
// "Mounts 2ခုပဲ တပ်ထားရင် weight များတဲ့ဘက်ကိုစောင်းတာမျိုး စမ်းလို့ရအောင်
// ပထမအဆင့် လုပ်ထားပေး" — with only the 2 mounts fitted, the block hangs
// on the line between them. Step 1 is STATIC ONLY, no dynamics:
//   - gravity moment about the mount axis, from the block's own mass
//     (massReport) and CG, with gravity from the world (environment core)
//   - which side is heavy (the side the CG sits on, relative to the axis)
//   - the CG offset from the axis line
// What step 1 does NOT do: the tilt ANGLE. The angle needs mount stiffness
// (rubber rate) — GAP, never invented. Instead the workbench lets the user
// type a test angle and see the block rotate about the mount axis in 3D:
// the angle is the user's test input, never a claimed value.
// Scope: the block's own mass only (massReport). Head / crank / ancillaries
// are not in this model, so a full-engine moment is GAP.

// Gravity moment about the mount axis (N·m), by r × F.
// mountA/mountB: the two fitted mount pad positions (mm, Option-A).
// cg: [x, y, z] mm. mass_kg: block mass. g: gravity (m/s², from the world).
export function computeMountTilt({ mass_kg, cg_mm, mountA_mm, mountB_mm, gravity_m_s2 }) {
  const A = mountA_mm, B = mountB_mm;
  const axis = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
  const axisLen = Math.hypot(axis[0], axis[1], axis[2]);
  if (axisLen < 1e-9) return null;
  const u = axis.map((v) => v / axisLen);
  const r = [cg_mm[0] - A[0], cg_mm[1] - A[1], cg_mm[2] - A[2]];
  const F = [0, -mass_kg * gravity_m_s2, 0]; // gravity, -Y, in N
  // M = r × F; moment about the axis = M · u (N·mm -> N·m).
  const M = [
    r[1] * F[2] - r[2] * F[1],
    r[2] * F[0] - r[0] * F[2],
    r[0] * F[1] - r[1] * F[0]
  ];
  const moment_Nm = (M[0] * u[0] + M[1] * u[1] + M[2] * u[2]) / 1000;
  // Perpendicular CG offset from the axis line (mm).
  const along = r[0] * u[0] + r[1] * u[1] + r[2] * u[2];
  const perp = [r[0] - along * u[0], r[1] - along * u[1], r[2] - along * u[2]];
  const cgOffsetMm = Math.hypot(perp[0], perp[1], perp[2]);
  // Heavy side: the sign of the moment about the axis. For the builder's
  // mounts the axis runs along Z; the roll plane is XY, so the heavy side
  // is the X side the CG sits on: moment +Mz dips -X, -Mz dips +X.
  const axisIsZ = Math.abs(u[2]) > 0.999;
  let heavySide = null;
  if (axisIsZ) {
    const dx = cg_mm[0] - A[0];
    heavySide = dx < 0 ? "-X" : dx > 0 ? "+X" : "0";
  }
  return {
    moment_Nm: Number(moment_Nm.toFixed(2)),
    cgOffsetMm: Number(cgOffsetMm.toFixed(1)),
    axisIsZ,
    heavySide, // "-X" | "+X" | "0" | null (non-Z axis)
    axisPointMm: A,
    axisDir: u
  };
}

// 3D transform for rotating a root about the mount axis by a test angle.
// The builder's mount axis is a Z line through (ax, ay): rotation about Z.
// Returns { rotZ_rad, posX, posY } to apply to the root so it rotates
// about the axis point, not about the origin. Angle 0 -> identity.
export function tiltTransform(angleDeg, axisPointMm) {
  const t = angleDeg * Math.PI / 180;
  const c = Math.cos(t), s = Math.sin(t);
  const px = axisPointMm[0], py = axisPointMm[1];
  return {
    rotZ_rad: t,
    posX: px - (px * c - py * s),
    posY: py - (px * s + py * c)
  };
}
