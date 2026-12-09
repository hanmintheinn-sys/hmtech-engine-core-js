/**
 * Module Lane Registry — Extensible Architecture for Phase 1 + Future Phases.
 * Clicking any socket queries `getCompatiblePartsForSocket(socketKind)` to show
 * what parts can legally mount at that position.
 *
 * Phase 1 parts have full 3D builders registered.
 * Phase 2+ parts live in reserved Module Lanes: attaching them mounts a
 * lightweight physics-only mass/inertia/fluid proxy (zero full 3D mesh required yet)
 * so the foundation physics, balance, inertia, fluid loops, and teeth solver run live!
 * Future phases simply call `laneRegistry.registerModule(type, builderFn)` to upgrade any lane.
 */
export class ModuleLaneRegistry {
  constructor() {
    this.catalog = new Map();
    this.builders = new Map();
    this._registerBuiltInCatalog();
  }

  _registerBuiltInCatalog() {
    const entries = [
      // --- PHASE 1 FOUNDATION ACTIVE PARTS ---
      { type: "wet_liner",       name: "Wet Cylinder Liner",         phase: 1, sockets: ["bore_seat"],       mass_kg: 1.85, inertia_kg_m2: 0.0018, desc: "Direct coolant contact + Viton O-ring seals" },
      { type: "dry_sleeve",      name: "Dry Press-Fit Sleeve",       phase: 1, sockets: ["bore_seat"],       mass_kg: 1.45, inertia_kg_m2: 0.0014, desc: "Parent-bore press-fit interference sleeve" },
      { type: "main_cap",        name: "Forged Main Bearing Cap",    phase: 1, sockets: ["main_cap"],        mass_kg: 1.30, inertia_kg_m2: 0.0010, desc: "2/4/6-bolt split main saddle clamp" },
      { type: "engine_mount",    name: "Floor Engine Mount",         phase: 1, sockets: ["engine_mount"],    mass_kg: 1.15, inertia_kg_m2: 0.0008, desc: "Rubber / Poly / Solid spring-damper mount" },
      { type: "bolt_fastener",   name: "Grade 12.9 Hex Bolt",        phase: 1, sockets: ["bolt_hole"],       mass_kg: 0.06, inertia_kg_m2: 0.0001, desc: "Clamps drilled threaded hole" },

      // --- PHASE 2+ RESERVED MODULE LANES (Plug in future ES modules here!) ---
      { type: "crankshaft",      name: "Crankshaft Assembly",        phase: 2, sockets: ["crank_main", "timing_drive"], mass_kg: 14.5, inertia_kg_m2: 0.028, desc: "Phase 2 Module Lane — Rotational master" },
      { type: "main_bearing",    name: "Bi-Metal Main Bearing",      phase: 2, sockets: ["crank_main", "main_cap"],     mass_kg: 0.14, inertia_kg_m2: 0.0002, desc: "Phase 2 Module Lane — Oil film journal" },
      { type: "timing_gear",     name: "Timing Spur/Helical Gear",   phase: 2, sockets: ["timing_drive", "cam_bore", "balancer_bore"], mass_kg: 0.85, inertia_kg_m2: 0.0022, desc: "Phase 2 Lane — Gear Teeth Solver driven" },
      { type: "timing_sprocket", name: "Chain Sprocket / Belt Pulley",phase: 2, sockets: ["timing_drive", "cam_bore", "balancer_bore"], mass_kg: 0.65, inertia_kg_m2: 0.0018, desc: "Phase 2 Lane — Chain/Belt Teeth Solver driven" },
      { type: "inblock_camshaft",name: "In-Block OHV Camshaft",      phase: 2, sockets: ["cam_bore"],        mass_kg: 3.40, inertia_kg_m2: 0.0038, desc: "Phase 2 Lane — 2:1 rotational slave" },
      { type: "balancer_shaft",  name: "Lanchester Balancer Shaft",  phase: 2, sockets: ["balancer_bore"],   mass_kg: 2.20, inertia_kg_m2: 0.0024, desc: "Phase 2 Lane — 2× crank speed counter-balance" },
      { type: "oil_cooler",      name: "Plate/Shell Oil Cooler",     phase: 3, sockets: ["oil_cooler_pad"],  mass_kg: 1.90, inertia_kg_m2: 0.0020, desc: "Phase 3 Lane — Drops oil temp & adds loop ΔP" },
      { type: "oil_filter",      name: "Spin-On Oil Filter",         phase: 3, sockets: ["oil_filter_pad", "oil_cooler_pad"], mass_kg: 0.55, inertia_kg_m2: 0.0005, desc: "Phase 3 Lane — Full-flow filtration" },
      { type: "oil_pump",        name: "Gerotor Oil Pump",           phase: 3, sockets: ["timing_drive", "crank_main"], mass_kg: 1.40, inertia_kg_m2: 0.0016, desc: "Phase 3 Lane — Main gallery pressure source" },
      { type: "water_pump",      name: "Centrifugal Water Pump",     phase: 3, sockets: ["water_inlet", "timing_drive"], mass_kg: 1.85, inertia_kg_m2: 0.0025, desc: "Phase 3 Lane — Drives jacket coolant flow" },
      { type: "cylinder_head",   name: "Cylinder Head Module",       phase: 3, sockets: ["deck_mount"],      mass_kg: 11.2, inertia_kg_m2: 0.035,  desc: "Phase 3 Lane — Closes combustion & coolant loop" },
      { type: "sensor_probe",    name: "CKP / Oil Press / Temp Sensor", phase: 4, sockets: ["bolt_hole", "oil_cooler_pad", "timing_drive"], mass_kg: 0.12, inertia_kg_m2: 0.0001, desc: "Phase 4 Lane — Telemetry pickup" }
    ];

    for (const item of entries) this.catalog.set(item.type, item);
  }

  /** Register a full 3D ES module builder for any Phase 1 or Phase 2+ part lane */
  registerModule(partType, builderFn, metadataPatch = null) {
    this.builders.set(partType, builderFn);
    if (metadataPatch) {
      const prev = this.catalog.get(partType) || { type: partType, phase: 2, sockets: [], mass_kg: 1.0, inertia_kg_m2: 0.001 };
      this.catalog.set(partType, { ...prev, ...metadataPatch, phase: 1 });
    }
  }

  hasBuilder(partType) { return this.builders.has(partType); }
  getBuilder(partType) { return this.builders.get(partType) || null; }
  getSpec(partType) { return this.catalog.get(partType) || null; }

  getCompatiblePartsForSocket(socketKind) {
    return [...this.catalog.values()].filter(it => it.sockets.includes(socketKind));
  }
}
