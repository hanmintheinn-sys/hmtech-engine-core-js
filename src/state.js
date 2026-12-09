// src/state.js — the former module-scope globals of the basis, made explicit.
// The basis single file shared activeConfig / buildState / uiState / scene
// objects as module-scope lets. This module is that shared state, nothing
// more: every other module reads/writes appState fields instead of globals.
// The block physics core is the exception — it stays PURE and never imports
// this file (it receives {config, massReport, material, params} via
// setContext; ambient arrives in its input packet from the physics world).

import { DEFAULT_CONFIG } from "./config/index.js";

export const appState = {
  activeConfig: structuredClone(DEFAULT_CONFIG),
  mode: "select", // Phase 1 topbar mode: select | drill | bolt | connect | caliper (measure) — set by the workbench mode buttons; drill/bolt behaviours land in Part 4
  world: null, // the physics world / sandbox (src/environment/world.js)
uiState: {
  viewMode: "xray",
  castingOpacity: 0.26,
  wireframe: false,
  edges: false,
  heatmap: false,
  caliper: false,
  simRunning: true,
  flowParticleSize: 4.5,
  layers: { casting: true, liners: true, caps: true, bolts: true, water: true, oil: true, flow: true, hardpoints: false }
},
buildState: {
  layers: {},
  oilStreams: [],
  waterStreams: [],
  linerMeshes: [],
  deckMeshes: [],
  jacketMeshes: [],
  castingMaterials: [],
  hardpoints: {},
  clearances: [],
  massReport: null
},
  scene: null,
  camera: null,
  orbit: null,
  renderer: null,
  blockRoot: null,
  caliperGroup: null,
  envRT: null,
  iblEnabled: true,
  physicsCore: null,
  selectedPart: null, // { mesh, name, layer, kind } — click selection (src/three/pick.js)
  partScales: {}, // part name -> { x, y, z } view scales, re-applied after rebuild
  pickHelper: null, // cyan BoxHelper framing the selected part
  mountState: null, // live mount body + bolted mounts (src/physics/mounts.js) — built by main.js rebuild()
  history: null, // undo/redo stack (src/builder/history.js) — one per app (builder + workbench each own theirs)
  plateSeat: null, // timing gear plate seat { id, kind, end, teeth, localPos } (src/builder/plate.js, Part 4)
  oilCooler: null, // oil cooler { seatId, seatPos, socket, mesh } (src/builder/oil-cooler.js, Part 4)
  tilt: { angleDeg: 0, moment_Nm: 0, heavySide: null } // static mount-tilt readout (src/physics/mounts.js computeMountTilt)
};
