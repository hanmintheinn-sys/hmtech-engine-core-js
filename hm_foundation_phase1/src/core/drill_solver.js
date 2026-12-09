import { clamp } from "./units_adapter.js";

function segPointDist(p, a, b) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const l2 = abx * abx + aby * aby + abz * abz;
  const t = l2 < 1e-12 ? 0 : clamp(((p[0] - a[0]) * abx + (p[1] - a[1]) * aby + (p[2] - a[2]) * abz) / l2, 0, 1);
  return Math.hypot(p[0] - (a[0] + abx * t), p[1] - (a[1] + aby * t), p[2] - (a[2] + abz * t));
}

/**
 * Pure SI Geometric Engineering Solver.
 * Guards against invalid placements when clicking on the 3D block to:
 *  - Drill threaded bolt holes (M6..M16)
 *  - Bore custom In-Block Camshaft or Balancer Shaft tunnels
 *  - Place an Oil Cooler Pad & Oil Port Socket
 */
export class PlacementAndDrillSolver {
  static validateBoltHole(localPt_m, localNorm, diam_m, depth_m, blockGeomMeta, existingCustomSockets) {
    if (!blockGeomMeta) return { ok: false, reason: "No Engine Block foundation in world." };
    const r = diam_m * 0.5;
    const edgeMin = diam_m * 1.15;
    const endPt = [
      localPt_m[0] - localNorm[0] * depth_m,
      localPt_m[1] - localNorm[1] * depth_m,
      localPt_m[2] - localNorm[2] * depth_m
    ];

    if (Math.abs(localPt_m[0]) > blockGeomMeta.totalLen_m * 0.5 - edgeMin * 0.55) {
      return { ok: false, reason: `EDGE VIOLATION: Too close to block X end face.` };
    }

    // Check cylinder bores & water jackets
    for (const cyl of blockGeomMeta.cylinders) {
      const ca = Math.cos(-cyl.tiltX), sa = Math.sin(-cyl.tiltX);
      for (let i = 0; i <= 4; i++) {
        const t = i / 4;
        const px = localPt_m[0] + (endPt[0] - localPt_m[0]) * t;
        const py0 = localPt_m[1] + (endPt[1] - localPt_m[1]) * t;
        const pz0 = localPt_m[2] + (endPt[2] - localPt_m[2]) * t;
        const py = py0 * ca - pz0 * sa;
        const pz = py0 * sa + pz0 * ca;
        if (py >= cyl.baseY_m - 0.002 && py <= cyl.topY_m + 0.002) {
          const dAxis = Math.hypot(px - cyl.x_m, pz);
          if (dAxis < cyl.linerOutR_m + r + 0.003) {
            return { ok: false, reason: `BORE BREACH: Breaks into cylinder liner wall.` };
          }
          if (py >= cyl.jacketBotY_m && py <= cyl.jacketTopY_m && dAxis > cyl.waterInR_m - r && dAxis < cyl.jacketOutR_m + r + 0.0015) {
            return { ok: false, reason: `WATER JACKET BREACH: Punctures pressurized coolant cavity!` };
          }
        }
      }
    }

    // Oil gallery breach check
    for (const op of blockGeomMeta.oilPipes) {
      for (let i = 0; i <= 4; i++) {
        const t = i / 4;
        const sp = [
          localPt_m[0] + (endPt[0] - localPt_m[0]) * t,
          localPt_m[1] + (endPt[1] - localPt_m[1]) * t,
          localPt_m[2] + (endPt[2] - localPt_m[2]) * t
        ];
        if (segPointDist(sp, op.a_m, op.b_m) < op.r_m + r + 0.002) {
          return { ok: false, reason: `OIL GALLERY BREACH: Intersects pressurized oil passage!` };
        }
      }
    }

    // Minimum pitch against existing drilled holes
    for (const s of existingCustomSockets) {
      if (s.kind !== "bolt_hole") continue;
      const d = Math.hypot(localPt_m[0] - s.localPos_m[0], localPt_m[1] - s.localPos_m[1], localPt_m[2] - s.localPos_m[2]);
      if (d < Math.max(diam_m, s.bore_m) * 2.15) {
        return { ok: false, reason: `PITCH VIOLATION: Too close to ${s.id} (< 2.15×d).` };
      }
    }

    return { ok: true, reason: `VALID M${Math.round(diam_m * 1000)}×${Math.round(depth_m * 1000)}mm threaded hole.` };
  }

  /**
   * Validate longitudinal bore tunnel (In-Block Camshaft OR Balancer Shaft) at (y_m, z_m).
   * Checks Crankshaft counterweight sweep, Cylinder Liner lower skirts, and existing tunnels!
   */
  static validateLongitudinalBore(kind, y_m, z_m, bore_m, blockGeomMeta, existingSockets) {
    if (!blockGeomMeta) return { ok: false, reason: "No Engine Block in world." };
    const r = bore_m * 0.5;
    const bossR = r + 0.007;

    // 1. Crankshaft counterweight sweep envelope around (0, 0)
    const crankSweepR = blockGeomMeta.crankSweepR_m;
    const distCrank = Math.hypot(y_m, z_m);
    if (distCrank < crankSweepR + bossR) {
      return {
        ok: false,
        reason: `CRANK INTERFERENCE: (${(y_m*1e3).toFixed(0)}, ${(z_m*1e3).toFixed(0)})mm hits crank sweep R=${(crankSweepR*1e3).toFixed(0)}mm (margin ${((distCrank-crankSweepR-bossR)*1e3).toFixed(1)}mm).`
      };
    }

    // 2. Must stay inside reasonable crankcase / valley envelope
    if (y_m < -blockGeomMeta.skirtDepth_m + bossR || y_m > blockGeomMeta.deckHeight_m - 0.025) {
      return { ok: false, reason: `OUT OF BLOCK BOUNDS: Y must sit between skirt bottom and deck.` };
    }
    if (Math.abs(z_m) > blockGeomMeta.ccWidth_m * 0.5 + 0.032) {
      return { ok: false, reason: `OUT OF SKIRT ENVELOPE: Lateral Z exceeds block casting reach.` };
    }

    // 3. Cylinder bore / water jacket collision check
    for (const cyl of blockGeomMeta.cylinders) {
      const ca = Math.cos(-cyl.tiltX), sa = Math.sin(-cyl.tiltX);
      const py = y_m * ca - z_m * sa;
      const pz = y_m * sa + z_m * ca;
      if (py >= cyl.baseY_m - bossR && py <= cyl.topY_m) {
        if (Math.abs(pz) < cyl.linerOutR_m + bossR) {
          return { ok: false, reason: `CYLINDER INTERFERENCE: Longitudinal tunnel collides with cylinder bore!` };
        }
      }
    }

    // 4. Existing cam / balancer sockets clearance
    for (const s of existingSockets) {
      if (s.kind !== "cam_bore" && s.kind !== "balancer_bore") continue;
      const d = Math.hypot(y_m - s.localPos_m[1], z_m - s.localPos_m[2]);
      if (d < r + s.bore_m * 0.5 + 0.012) {
        return { ok: false, reason: `TUNNEL COLLISION: Too close to ${s.id}.` };
      }
    }

    return { ok: true, reason: `VALID ${kind.toUpperCase()} bore Ø${(bore_m*1e3).toFixed(0)}mm at Y=${(y_m*1e3).toFixed(0)}, Z=${(z_m*1e3).toFixed(0)}mm.` };
  }

  /**
   * Validate Oil Cooler Pad placement on exposed side skirt wall (-Z or +Z).
   */
  static validateOilCoolerPad(localPt_m, localNorm, blockGeomMeta) {
    if (!blockGeomMeta) return { ok: false, reason: "No Engine Block in world." };
    if (Math.abs(localNorm[2]) < 0.7) {
      return { ok: false, reason: `OIL COOLER MOUNTING: Place on Intake (-Z) or Exhaust (+Z) side wall.` };
    }
    if (localPt_m[1] < -blockGeomMeta.skirtDepth_m + 0.025 || localPt_m[1] > blockGeomMeta.deckHeight_m - 0.045) {
      return { ok: false, reason: `OIL COOLER ELEVATION: Must sit cleanly on side crankcase/block wall.` };
    }
    return { ok: true, reason: `VALID Oil Cooler Pad on ${localNorm[2] < 0 ? "-Z Intake" : "+Z Exhaust"} side at (${(localPt_m[0]*1e3).toFixed(0)}, ${(localPt_m[1]*1e3).toFixed(0)}, ${(localPt_m[2]*1e3).toFixed(0)})mm.` };
  }
}
