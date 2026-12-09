// src/geometry/pedestals.js — floor + mount pedestals (Phase 1 file
// rebuildPedestals, line 984) and the group mass/CG helper
// (computeGroupMassAndBottom, line 910). Pure geometry: no DOM, no app
// state — the caller supplies the parent group to attach the world floor
// to (the scene in the app; a staging group in tests).
//
// Phase 1 verbatim: floor 2200x2200 mm at Y=0, GridHelper(1200, 40),
// AxesHelper(90), two pedestals at z = ±(mountSpanZ + 22), each a base
// 84x10x74 + column 46x(h-18)x38 + top 66x8x52, top at pedTopY.
// computeGroupMassAndBottom: volume (signedVolMm3) x userData.rho
// (default 7.2) -> massKg, localBottomY, cgLocal, size.

import * as THREE from "three";
import { signedVolumeMm3 } from "./helpers.js";
import { disposeObject } from "../three/view-tools.js";

export const WORLD_FLOOR_GROUP_NAME = "HM_Physics_World";

export function computeGroupMassAndBottom(obj, defaultRho = 7.2) {
  obj.updateMatrixWorld(true);
  let massG = 0, minY = Infinity;
  const cg = new THREE.Vector3();
  const box = new THREE.Box3();
  obj.traverse((c) => {
    if (!c.isMesh || c.userData.__fx || c.userData.__edge || !c.geometry) return;
    const b = new THREE.Box3().setFromObject(c);
    if (b.isEmpty()) return;
    box.union(b);
    minY = Math.min(minY, b.min.y);
    const vol = Math.abs(signedVolumeMm3(c.geometry));
    const rho = c.material?.userData?.rho || defaultRho;
    const mg = (vol / 1000.0) * rho;
    if (mg > 0 && Number.isFinite(mg)) {
      massG += mg;
      cg.addScaledVector(b.getCenter(new THREE.Vector3()), mg);
    }
  });
  if (massG > 0) cg.divideScalar(massG);
  const localBottomY = Number.isFinite(minY) ? (minY - obj.position.y) : -30;
  return {
    massKg: Math.max(0.05, massG * 0.001),
    localBottomY,
    cgLocal: cg.sub(obj.position),
    size: box.isEmpty() ? new THREE.Vector3(20, 20, 20) : box.getSize(new THREE.Vector3())
  };
}

// (Re)build the world floor + two mount pedestals inside `parent`.
// Returns the HM_Physics_World group. Rebuilding clears the previous
// group's children (disposed) so a rebuild never duplicates the floor.
// mountSpanZ is the half-width to the mount seats (Phase 1 passes
// ccWidthZ * 0.5); pedTopY is the pedestal top height in mm.
export function rebuildPedestals(parent, mountSpanZ, pedTopY) {
  let worldGroup = parent.getObjectByName(WORLD_FLOOR_GROUP_NAME);
  if (!worldGroup) {
    worldGroup = new THREE.Group();
    worldGroup.name = WORLD_FLOOR_GROUP_NAME;
    parent.add(worldGroup);
  }
  while (worldGroup.children.length) {
    const ch = worldGroup.children[0];
    worldGroup.remove(ch);
    disposeObject(ch);
  }

  // Workshop floor: 2200x2200 mm plane at Y = 0.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(2200, 2200),
    new THREE.MeshStandardMaterial({ color: "#0d1420", metalness: 0.1, roughness: 0.9 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  floor.receiveShadow = true;
  floor.name = "Workshop_Floor";
  worldGroup.add(floor);
  worldGroup.add(new THREE.GridHelper(1200, 40));
  const axes = new THREE.AxesHelper(90);
  worldGroup.add(axes);

  const pedMat = new THREE.MeshStandardMaterial({ color: "#1e293b", metalness: 0.72, roughness: 0.45 });
  const plateMat = new THREE.MeshStandardMaterial({ color: "#334155", metalness: 0.80, roughness: 0.35 });
  const h = Math.max(60, pedTopY);

  [-1, 1].forEach((side) => {
    const z = side * (mountSpanZ + 22);
    const grp = new THREE.Group();
    grp.position.set(0, 0, z);
    grp.name = side < 0 ? "Pedestal_NegZ" : "Pedestal_PosZ";

    const base = new THREE.Mesh(new THREE.BoxGeometry(84, 10, 74), plateMat);
    base.position.y = 5; base.receiveShadow = true; base.castShadow = true;
    grp.add(base);

    const col = new THREE.Mesh(new THREE.BoxGeometry(46, h - 18, 38), pedMat);
    col.position.y = 10 + (h - 18) * 0.5; col.castShadow = true; col.receiveShadow = true;
    grp.add(col);

    const top = new THREE.Mesh(new THREE.BoxGeometry(66, 8, 52), plateMat);
    top.position.y = h - 4; top.castShadow = true;
    grp.add(top);

    worldGroup.add(grp);
  });
  return worldGroup;
}
