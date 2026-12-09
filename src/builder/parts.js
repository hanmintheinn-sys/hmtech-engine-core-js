// src/builder/parts.js — Palette part factories for the HM Builder (Step 1).
// Every part comes from the Phase 1 generic default config
// (Custom_Foundation_1Cyl 84x86) ONLY — never an invented dim.
//
// How: the foundation block is built ONCE, off-scene, into a staging
// group (ensureStaged). The Block add clones the whole staged block.
// Liner / Main Cap come from src/geometry/part-generators.js (Phase 1
// builds them as separate parts, not block geometry) with the staged
// blockMeta's linerLen. Mount Pad clones the staged MountPad_L mesh.
// Bolt is a shank + head pair (old builder's mount-bolt dims: shank
// r4.8, head r8.2). The Balancer shaft has no builder mesh when the
// default config has balancerMode "na": it is built from the staged
// blockMeta (length = totalLenX − 8, the Phase 1 tunnel length;
// journal Ø = balBoreD − 4) at (0, bal1Y, bal1Z); when a preset WITH a
// balancer tunnel is staged, the tunnel bbox is measured instead.
// The eccentric lobe is NOT modelled (no geometry spec — GAP).
//
// Names are unique per kind (Block_1, Liner_1, ...). Kind follows the
// pick.js name rule (classifyPart): MountPad_1 is a SOCKET (mount boss),
// the rest are PART. One Block at a time (Step 1): the palette Block
// button disables while a Block exists.

import * as THREE from "three";
import { appState } from "../state.js";
import { buildEngineBlockFoundation } from "../geometry/block-builder.js";
import { buildLinerMesh, buildMainCapMesh } from "../geometry/part-generators.js";
import { REAL_ENGINE_PRESETS } from "../config/presets.js";

// Phase 1 generic default (84x86). Twin-independence: no Twin values.
export const FOUNDATION_CONFIG =
  REAL_ENGINE_PRESETS.find((p) => p.key === "custom_foundation_1cyl").config;

// Steel (same values as the builder's linerMat, block-builder.js §4).
const STEEL_MAT = new THREE.MeshStandardMaterial({
  name: "Builder_Steel", color: "#cbd5e1", metalness: 0.92, roughness: 0.18
});

const LAYER_NAMES = ["casting", "liners", "caps", "bolts"];
const PALETTE = {
  block: { name: "Block", layer: "all" },
  liner: { name: "Liner", layer: "liners" },
  cap: { name: "MainCap", layer: "caps" },
  balancer: { name: "Balancer", layer: "liners" },
  bolt: { name: "Bolt", layer: "bolts" },
  mount: { name: "MountPad", layer: "casting", source: "MountPad_L" }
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

// The staged foundation block: built once, detached, never added to the
// scene. Clones (not the staging meshes) go into the scene. Pedestals are
// skipped here (the staging group has no parent — see block-builder.js).
export function ensureStaged() {
  if (staged) return staged;
  const group = new THREE.Group();
  group.name = "STAGED_FOUNDATION_1CYL";
  const prevRoot = appState.blockRoot;
  appState.blockRoot = group;
  const st = buildEngineBlockFoundation(FOUNDATION_CONFIG);
  appState.blockRoot = prevRoot;
  const byName = new Map();
  group.traverse((c) => { if (c.name && !byName.has(c.name)) byName.set(c.name, c); });
  staged = { group, massReport: st.massReport, mounts: st.mounts, byName, blockMeta: st.blockMeta };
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

// Balancer shaft: no builder mesh exists in the default config
// (balancerMode "na" — no tunnel). Length from the staged blockMeta
// (totalLenX − 8, the Phase 1 tunnel length) at (0, bal1Y, bal1Z);
// when a tunnel IS staged, its bbox is measured instead.
// Journal Ø = balBoreD − 4.
function createBalancerShaft() {
  const s = ensureStaged();
  const tunnel = s.byName.get("Balancer_1_Tunnel");
  let len, pos;
  if (tunnel) {
    const tBox = new THREE.Box3().setFromObject(tunnel);
    len = tBox.max.x - tBox.min.x;
    pos = tunnel.position.clone();
  } else {
    len = s.blockMeta.totalLenX - 8;
    pos = new THREE.Vector3(0, FOUNDATION_CONFIG.bal1Y, FOUNDATION_CONFIG.bal1Z);
  }
  const dia = FOUNDATION_CONFIG.balBoreD - 4;
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(dia / 2, dia / 2, len, 18), STEEL_MAT);
  mesh.rotation.z = Math.PI / 2; // cylinder axis Y -> X (crank axis)
  mesh.position.copy(pos);
  return mesh;
}

// Palette bolt: shank + head (old builder's mount-bolt dims).
function createBolt() {
  const root = new THREE.Group();
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 4.8, 16, 10), STEEL_MAT);
  shank.position.y = 8;
  shank.name = "Bolt_Shank";
  const head = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.2, 7.5, 6), STEEL_MAT);
  head.position.y = 19.75;
  head.name = "Bolt_Head";
  root.add(shank, head);
  return root;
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
    root = createBolt();
  } else if (kind === "liner") {
    root = buildLinerMesh(FOUNDATION_CONFIG, ensureStaged().blockMeta.boreSockets[0].linerLen);
  } else if (kind === "cap") {
    root = buildMainCapMesh(FOUNDATION_CONFIG);
  } else {
    root = cloneMesh(spec.source);
  }
  tagPart(root, kind, name);
  const slot = nextSlot();
  placeOnGrid(root, slot.x, slot.z);
  layers[spec.layer].add(root);
  return root;
}

// --- Copy / paste (Part 4) -------------------------------------------------
// Duplicate a part root: a NEW unique id (the per-kind COUNTERS rule —
// never the old id), pasted at an offset on the grid (+copy_offset_mm
// in X and Z, from parameters.js phase1.builder). Copied links are NOT
// carried: a copy is a lone part (the builder holds no link registry;
// a link joins seats, not part instances, so there is nothing to
// carry). A Block is rejected: one Block at a time — the same rule as
// the palette. Returns { ok, root } or { ok: false, reason }.
export function duplicatePart(root, offsetMm) {
  const kind = root?.userData?.partKind ?? null;
  if (!kind) return { ok: false, root: null, reason: "not a builder part" };
  if (kind === "block") {
    return { ok: false, root: null, reason: "one Block at a time" };
  }
  if (!PALETTE[kind]) return { ok: false, root: null, reason: `unknown kind ${kind}` };
  const clone = root.clone(true);
  COUNTERS[kind] += 1;
  const name = `${PALETTE[kind].name}_${COUNTERS[kind]}`;
  clone.name = name;
  clone.userData.isPartRoot = true;
  clone.userData.partKind = kind;
  clone.userData.layer = PALETTE[kind].layer;
  // The copy is a lone part: no socket seat carried (it is not seated
  // anywhere yet) and no scale carried (a paste starts at 1:1:1).
  clone.userData.socketId = null;
  clone.scale.set(1, 1, 1);
  clone.position.x += offsetMm;
  clone.position.z += offsetMm;
  return { ok: true, root: clone, reason: "OK" };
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
