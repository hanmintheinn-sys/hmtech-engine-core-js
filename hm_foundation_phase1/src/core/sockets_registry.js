import { RotationalDriveSolver } from "./kinematics_drive.js";
import { Units } from "./units_adapter.js";

/**
 * Customizable Socket & Link Chain Registry.
 * Sockets carry canonical Option-A local positions (stored in SI meters for physics
 * and exposed in mm via Units adapter), axis direction, physics interface type,
 * compatible module lane list, and attached part/module ID.
 */
export class SocketRegistry {
  constructor() {
    this.sockets = new Map();
    this.links = new Map(); // connection tool chain links (rotational gear/chain/belt, fluid_oil, fluid_water)
    this._seq = 1;
    this._linkSeq = 1;
  }

  clearAll() {
    this.sockets.clear();
    this.links.clear();
  }

  clearAutoSockets() {
    for (const [id, s] of this.sockets.entries()) {
      if (!s.custom) this.sockets.delete(id);
    }
  }

  addSocket({
    id,
    label,
    kind,             // crank_main | timing_drive | bore_seat | main_cap | engine_mount | cam_bore | balancer_bore | oil_cooler_pad | bolt_hole | water_inlet | oil_filter_pad | deck_mount
    physicsInterface, // rotational | structural_bolt | fluid_oil | fluid_water | mount_support
    localPos_m,
    axis = [1, 0, 0],
    bore_m = 0.04,
    custom = false,
    meta = {}
  }) {
    const sid = id || `SOCK_${String(this._seq++).padStart(3, "0")}_${kind}`;
    const rec = {
      id: sid,
      label: label || sid,
      kind,
      physicsInterface,
      localPos_m: [...localPos_m],
      axis: [...axis],
      bore_m,
      custom,
      attachedPartId: null,
      assignedModuleType: null,
      meta: structuredClone(meta)
    };
    this.sockets.set(sid, rec);
    return rec;
  }

  removeSocket(id) {
    this.sockets.delete(id);
    for (const [lid, l] of this.links.entries()) {
      if (l.fromSocketId === id || l.toSocketId === id) this.links.delete(lid);
    }
  }

  get(id) { return this.sockets.get(id) || null; }
  listSockets() { return [...this.sockets.values()]; }
  listLinks() { return [...this.links.values()]; }

  /**
   * Create a physical Connection Tool Chain Link between two sockets.
   * For rotational sockets, automatically runs the Gear/Chain/Belt Teeth Solver!
   */
  createLink({
    id,
    fromSocketId,
    toSocketId,
    linkKind = "rotational", // rotational | fluid_oil | fluid_water
    driveType = "gear",      // gear | chain | belt
    z1 = 24,
    z2 = 48,
    targetRatio = 2.0,
    pitchOrMod_mm = 2.5,
    dirA = 1,
    desiredDirMode = "auto",
    autoIdler = true
  }) {
    const sA = this.sockets.get(fromSocketId);
    const sB = this.sockets.get(toSocketId);
    if (!sA || !sB) throw new Error("Both sockets must exist to connect.");
    if (fromSocketId === toSocketId) throw new Error("Cannot connect a socket to itself.");

    let solved = null;
    if (linkKind === "rotational") {
      solved = RotationalDriveSolver.solve({
        posA_m: sA.localPos_m,
        posB_m: sB.localPos_m,
        driveType,
        z1, z2, targetRatio,
        pitchOrMod_m: Units.mmToM(pitchOrMod_mm),
        dirA,
        desiredDirMode,
        autoIdler
      });
      if (!solved.valid) throw new Error(solved.reason);
    }

    const lid = id || `LNK_${String(this._linkSeq++).padStart(3, "0")}_${driveType}`;
    const link = {
      id: lid,
      fromSocketId,
      toSocketId,
      linkKind,
      driveType,
      params: { z1, z2, targetRatio, pitchOrMod_mm, dirA, desiredDirMode, autoIdler },
      solved,
      drivenInertia_kg_m2: 0.0045,
      runtime: null
    };
    this.links.set(lid, link);
    return link;
  }

  recomputeAllLinks() {
    for (const [lid, link] of this.links.entries()) {
      const sA = this.sockets.get(link.fromSocketId);
      const sB = this.sockets.get(link.toSocketId);
      if (!sA || !sB) { this.links.delete(lid); continue; }
      if (link.linkKind === "rotational") {
        link.solved = RotationalDriveSolver.solve({
          posA_m: sA.localPos_m,
          posB_m: sB.localPos_m,
          driveType: link.driveType,
          z1: link.params.z1,
          z2: link.params.z2,
          targetRatio: link.params.targetRatio,
          pitchOrMod_m: Units.mmToM(link.params.pitchOrMod_mm),
          dirA: link.params.dirA,
          desiredDirMode: link.params.desiredDirMode,
          autoIdler: link.params.autoIdler
        });
      }
    }
  }

  removeLink(id) { this.links.delete(id); }

  exportState() {
    return {
      customSockets: this.listSockets().filter(s => s.custom).map(s => structuredClone(s)),
      assignments: this.listSockets().filter(s => s.assignedModuleType).map(s => ({ id: s.id, assignedModuleType: s.assignedModuleType })),
      links: this.listLinks().map(l => ({
        id: l.id, fromSocketId: l.fromSocketId, toSocketId: l.toSocketId,
        linkKind: l.linkKind, driveType: l.driveType, params: structuredClone(l.params)
      }))
    };
  }
}
