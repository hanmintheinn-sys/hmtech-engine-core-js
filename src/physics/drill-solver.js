// src/physics/drill-solver.js — click-to-drill engineering solver (Part 2).
// Pure port of the Phase 1 evaluateDrillCandidate
// (hm_block_foundation_phase1_0_ohkp.html lines 1610-1670). No THREE, no
// DOM, no parameters of its own: every margin arrives in `params`
// (BLOCK_PHYSICS_PARAMS.phase1.drill, EST). All geometry is plain
// {x, y, z} objects, so the solver runs in Node tests exactly as in the
// workbench. Reason strings are the Phase 1 strings verbatim (prefixes
// EDGE VIOLATION / BORE BREACH / WATER JACKET BREACH / OIL GALLERY
// BREACH / PITCH VIOLATION / VALID) — the UI shows them as labels.
//
// Guards, in Phase 1 order (first breach wins):
//   1. edge distance against the block outer X bounds
//   2. cylinder bore / liner breach (5 samples along the drill axis)
//   3. water jacket breach (5 samples)
//   4. oil gallery breach (5 samples, segment-point distance)
//   5. hole-to-hole pitch against already-drilled holes

// Shortest distance from point p to segment a-b (Phase 1 segPointDist,
// lines 1603-1608, plain-object form).
export function segPointDist(p, a, b) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const lenSq = abx * abx + aby * aby + abz * abz;
  if (lenSq < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z);
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / lenSq));
  return Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t), p.z - (a.z + abz * t));
}

// Rotate a point about the X axis by theta radians (Phase 1 applies
// Matrix4.makeRotationX(-tiltX) to each guard sample).
function rotX(p, theta) {
  const c = Math.cos(theta), s = Math.sin(theta);
  return { x: p.x, y: p.y * c - p.z * s, z: p.y * s + p.z * c };
}

function lerpPt(a, b, t) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}

// Evaluate one drill candidate. point/normal: plain {x, y, z} (normal
// need not be unit — it is only used for the end point). blockMeta: the
// builder's drill tables (totalLenX, cylCentersLocal, jacketZones,
// oilPipesMeta) or null (no block). drilledHoles: [{ id, localPos,
// diamMm }]. Returns { ok, reason }.
export function evaluateDrillCandidate(point, normal, diamMm, depthMm, blockMeta, drilledHoles, params) {
  if (!blockMeta) return { ok: false, reason: "No Engine Block in world." };
  const r = diamMm * 0.5;
  const edgeMin = diamMm * params.edge_factor;
  const endPt = {
    x: point.x - normal.x * depthMm,
    y: point.y - normal.y * depthMm,
    z: point.z - normal.z * depthMm
  };

  // 1. Edge distance check against block outer X bounds.
  if (Math.abs(point.x) > blockMeta.totalLenX * 0.5 - edgeMin * params.edge_x_factor) {
    return { ok: false, reason: `EDGE VIOLATION: Too close to front/rear block edge (need >= ${(edgeMin * params.edge_x_factor).toFixed(1)}mm).` };
  }

  const samples = params.sample_points;
  // 2. Cylinder Bore & Liner Breach Check (sample along drill axis).
  for (const cyl of blockMeta.cylCentersLocal) {
    for (let s = 0; s <= samples - 1; s++) {
      const sp = rotX(lerpPt(point, endPt, s / (samples - 1)), -cyl.tiltX);
      if (sp.y >= cyl.baseY - params.bore_y_tol_mm && sp.y <= cyl.topY + params.bore_y_tol_mm) {
        const distAxis = Math.hypot(sp.x - cyl.x, sp.z);
        if (distAxis < cyl.boreR + r + params.bore_margin_mm) {
          return { ok: false, reason: `BORE BREACH: Drill breaks into cylinder liner wall (margin ${(distAxis - cyl.boreR - r).toFixed(1)}mm < ${params.bore_margin_mm}mm).` };
        }
      }
    }
  }

  // 3. Water Jacket Cavity Breach Check.
  for (const wj of blockMeta.jacketZones) {
    for (let s = 0; s <= samples - 1; s++) {
      const sp = rotX(lerpPt(point, endPt, s / (samples - 1)), -wj.tiltX);
      if (sp.y >= wj.botY && sp.y <= wj.topY) {
        const dR = Math.hypot(sp.x - wj.x, sp.z);
        if (dR > wj.rIn - r && dR < wj.rOut + r + params.jacket_margin_mm) {
          return { ok: false, reason: `WATER JACKET BREACH: Drilling here punctures pressurized coolant cavity!` };
        }
      }
    }
  }

  // 4. Oil Gallery Breach Check.
  for (const op of blockMeta.oilPipesMeta) {
    for (let s = 0; s <= samples - 1; s++) {
      const sp = lerpPt(point, endPt, s / (samples - 1));
      const d = segPointDist(sp, op.a, op.b);
      if (d < op.r + r + params.oil_margin_mm) {
        return { ok: false, reason: `OIL GALLERY BREACH: Drill intersects pressurized oil passage (margin ${(d - op.r - r).toFixed(1)}mm).` };
      }
    }
  }

  // 5. Minimum Hole-to-Hole Pitch (2.2 * d).
  for (const dh of drilledHoles) {
    const pitch = Math.hypot(point.x - dh.localPos.x, point.y - dh.localPos.y, point.z - dh.localPos.z);
    const minPitch = Math.max(diamMm, dh.diamMm) * params.pitch_factor;
    if (pitch < minPitch) {
      return { ok: false, reason: `PITCH VIOLATION: Too close to ${dh.id} (${pitch.toFixed(1)}mm < ${minPitch.toFixed(1)}mm).` };
    }
  }

  return { ok: true, reason: `VALID M${diamMm}×${depthMm}mm threaded hole at (${point.x.toFixed(1)}, ${point.y.toFixed(1)}, ${point.z.toFixed(1)}) mm.` };
}
