// src/builder/parts.js — Palette part factories for the HM Builder (Step 1).
// Every part comes from the HMTECH-1CYL preset ONLY — never an invented dim.
//
// How: the 1-cyl block is built ONCE, off-scene, into a staging group
// (ensureStaged). Palette adds CLONE staged meshes, so every part carries
// the builder's exact geometry (shared geometry/material — clones are
// cheap, and removing a part never disposes staging geometry). The Block
// add clones the whole staged block; single parts clone one staged mesh
// (Bolt = shank + head). The Balancer shaft has no builder mesh — it is
// built from MEASURED staged geometry: length = staged tunnel bbox
// (129 mm), journal Ø = balBoreD − 4 (24 mm — the builder's balancer
// bush inner Ø: bbGeo inner = bInR − 2.0 wall, block-builder.js §4D),
// at the staged tunnel position (0, bal1Y, bal1Z). The eccentric lobe is
// NOT modelled (Twin value exists, no geometry spec in the builder — GAP).
//
// Names are unique per kind (Block_1, Liner_1, ...). Kind follows the
// pick.js name rule (classifyPart): MountPad_1 is a SOCKET (mount boss),
// the rest are PART. One Block at a time (Step 1): the palette Block
// button disables while a Block exists.

import * as THREE from "three";
import { appState } from "../state.js";
import { buildEngineBlockFoundation } from "../geometry/block-builder.js";
import { REAL_ENGINE_PRESETS } from "../config/presets.js";

export const HM1CYL_CONFIG =
  REAL_ENGINE_PRESETS.find((p) => p.key === "hm_1cyl").config;

// Steel (same values as the builder's linerMat, block-builder.js §4).
const STEEL_MAT = new THREE.MeshStandardMaterial({
  name: "Builder_Steel", color: "#cbd5e1", metalness: 0.92, roughness: 0.18
});

const LAYER_NAMES = ["casting", "liners", "caps", "bolts"];
const PALETTE = {
  block: { name: "Block", layer: "all" },
  liner: { name: "Liner", layer: "liners", source: "Bank_Inline_Cylinder_Liner_1" },
  cap: { name: "MainCap", layer: "caps", source: "Main_Bearing_Cap_1" },
  balancer: { name: "Balancer", layer: "liners" },
  bolt: { name: "Bolt", layer: "bolts", sources: ["EngineMount_Bolt_NegZ_1", "EngineMount_BoltHead_NegZ_1"] },
  mount: { name: "MountPad", layer: "casting", source: "EngineMount_Boss_NegZ" }
};

const COUNTERS = { block: 0, liner: 0, cap: 0, balancer: 0, bolt: 0, mount: 0 };
let slotIdx = 0;
let staged = null;
let layers = null;

export function initParts(sceneRoot) {
  layers = {};
  for (const ln of LAYER_NAMES) {
    const g = new THREE.Group();
    g.name = `Layer_${ln}`;
    sceneRoot.add(g);
    layers[ln] = g;
  }
  return layers;
}

export function resetSlots() { slotIdx = 0; }

// The staged 1-cyl block: built once, detached, never added to the scene.
// Clones (not the staging meshes) go into the scene.
export function ensureStaged() {
  if (staged) return staged;
  const group = new THREE.Group();
  group.name = "STAGED_HM_1CYL";
  const prevRoot = appState.blockRoot;
  appState.blockRoot = group;
  const st = buildEngineBlockFoundation(HM1CYL_CONFIG);
  appState.blockRoot = prevRoot;
  const byName = new Map();
  group.traverse((c) => { if (c.name && !byName.has(c.name)) byName.set(c.name, c); });
  staged = { group, massReport: st.massReport, mounts: st.mounts, byName };
  return staged;
}

export function stagedMassReport() {
  return ensureStaged().massReport;
}

// Place a part on the grid: bbox bottom at y = 0, bbox centre at (slotX, slotZ).
// Measured from the part's own bbox — no assumed dims.
export function placeOnGrid(obj, slotX, slotZ) {
  const box = new THREE.Box3().setFromObject(obj);
  obj.position.x += slotX - (box.min.x + box.max.x) / 2;
  obj.position.z += slotZ - (box.min.z + box.max.z) / 2;
  obj.position.y += 0 - box.min.y;
  return obj;
}

// Next free grid slot: 3 per row, 170 mm in X, 180 mm in Z.
export function nextSlot() {
  const n = slotIdx++;
  return { x: 220 + (n % 3) * 170, z: Math.floor(n / 3) * 180 };
}

function tagPart(root, kind, name) {
  root.name = name;
  root.userData.isPartRoot = true;
  root.userData.layer = PALETTE[kind].layer;
  root.userData.partKind = kind;
  return root;
}

function cloneMesh(name) {
  const src = ensureStaged().byName.get(name);
  if (!src) throw new Error(`Staged part not found: ${name}`);
  return src.clone();
}

// Balancer shaft: no builder mesh exists. Length measured from the staged
// tunnel bbox; journal Ø = balBoreD − 4 (bush inner Ø); at the tunnel pos.
function createBalancerShaft() {
  const s = ensureStaged();
  const tunnel = s.byName.get("Balancer_1_Tunnel");
  const tBox = new THREE.Box3().setFromObject(tunnel);
  const len = tBox.max.x - tBox.min.x;
  const dia = HM1CYL_CONFIG.balBoreD - 4;
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(dia / 2, dia / 2, len, 18), STEEL_MAT);
  mesh.rotation.z = Math.PI / 2; // cylinder axis Y -> X (crank axis)
  mesh.position.copy(tunnel.position);
  return mesh;
}

export function addPart(kind, sceneRoot) {
  const spec = PALETTE[kind];
  if (!spec) throw new Error(`Unknown palette kind: ${kind}`);
  COUNTERS[kind] += 1;
  const name = `${spec.name}_${COUNTERS[kind]}`;
  let root;
  if (kind === "block") {
    // Clone the whole staged block; the Block sits at the origin (crank
    // origin at the world origin, as in the workbench).
    root = ensureStaged().group.clone(true);
    tagPart(root, kind, name);
    sceneRoot.add(root);
    return root;
  }
  if (kind === "balancer") {
    root = createBalancerShaft();
  } else if (kind === "bolt") {
    root = new THREE.Group();
    for (const src of spec.sources) root.add(cloneMesh(src));
  } else {
    root = cloneMesh(spec.source);
  }
  tagPart(root, kind, name);
  const slot = nextSlot();
  placeOnGrid(root, slot.x, slot.z);
  layers[spec.layer].add(root);
  return root;
}

// Walk up from a hit mesh to the part root (the added part, not a sub-mesh).
export function partRootOf(obj) {
  let o = obj;
  while (o && !o.userData.isPartRoot) o = o.parent;
  return o || obj;
}

export function countPartMeshes(root) {
  let n = 0;
  root.traverse((c) => { if (c.isMesh) n++; });
  return n;
}
