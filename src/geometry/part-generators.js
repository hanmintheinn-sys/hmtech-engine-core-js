// src/geometry/part-generators.js — one factory per part kind
// (Phase 1 file lines 1425/1480/1528/1565, verbatim geometry).
// Pure functions of (cfg, params): they return a THREE.Group with named
// meshes + userData { layer, rho, kind } and create nothing else. Mount
// stiffness/color come from parameters.js (phase1.mounts) via the params
// argument — never a literal here. The drill-hole visual takes the hole
// record { localPos, localNormal, diamMm, depthMm, bolted } and returns
// the group (its bolt sub-group is stored back on dh.boltVisual, Phase 1
// line 1565 behaviour).

import * as THREE from "three";
import { BLOCK_PHYSICS_PARAMS } from "../physics/parameters.js";

function mountSpecs(params) {
  return (params?.phase1?.mounts) ?? BLOCK_PHYSICS_PARAMS.phase1.mounts;
}

// Wet liner (flange +5.5) / dry sleeve (flange +3.2): lathe profile
// along +Y, bottom y=0 .. top y=linerLen. Viton O-ring seals at the
// skirt (rho 1.8) + copper fire ring at the top (rho 8.96) when fitted.
export function buildLinerMesh(cfg, linerLen, params = BLOCK_PHYSICS_PARAMS) {
  const grp = new THREE.Group();
  grp.userData.kind = "liner";
  grp.userData.layer = "liners";
  const boreR = cfg.bore * 0.5;
  const outR = boreR + cfg.linerThick;
  const flR = outR + (cfg.linerType === "wet_liner" ? 5.5 : 3.2);
  const flT = cfg.linerFlangeT;

  const steelMat = new THREE.MeshStandardMaterial({ color: "#cbd5e1", metalness: 0.92, roughness: 0.18 });
  steelMat.userData.rho = 7.85;

  const pts = [
    new THREE.Vector2(boreR, 0),
    new THREE.Vector2(outR, 0),
    new THREE.Vector2(outR, linerLen - flT),
    new THREE.Vector2(flR, linerLen - flT),
    new THREE.Vector2(flR, linerLen),
    new THREE.Vector2(boreR, linerLen),
    new THREE.Vector2(boreR, 0)
  ];
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.computeVertexNormals();
  const body = new THREE.Mesh(geo, steelMat);
  body.castShadow = true; body.receiveShadow = true;
  body.name = cfg.linerType === "wet_liner" ? "Wet_Cylinder_Liner" : "Dry_Cylinder_Sleeve";
  body.userData.kind = "liner";
  body.userData.layer = "liners";
  grp.add(body);

  if (cfg.linerSeals) {
    const sealMat = new THREE.MeshStandardMaterial({ color: "#22c55e", metalness: 0.08, roughness: 0.72 });
    sealMat.userData.rho = 1.8;
    const cnt = Number(cfg.linerSealCount) || 2;
    for (let i = 0; i < cnt; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(outR + 0.6, 1.8, 10, 28), sealMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 10 + i * 6.5;
      ring.name = `Liner_VitonSeal_${i + 1}`;
      ring.userData.kind = "liner";
      grp.add(ring);
    }
  }

  if (cfg.linerFireRing) {
    const cuMat = new THREE.MeshStandardMaterial({ color: "#c26b38", metalness: 0.90, roughness: 0.25 });
    cuMat.userData.rho = 8.96;
    const fr = new THREE.Mesh(new THREE.TorusGeometry(outR + 1.5, 1.2, 8, 28), cuMat);
    fr.rotation.x = Math.PI / 2;
    fr.position.y = linerLen + 0.6;
    fr.name = "Liner_CopperFireRing";
    fr.userData.kind = "liner";
    grp.add(fr);
  }
  return grp;
}

// Forged main cap + its bolt visual sub-group (grp.userData.boltGrp,
// toggled visible when bolted vs unbolted). Extrude depth = webThick.
export function buildMainCapMesh(cfg, params = BLOCK_PHYSICS_PARAMS) {
  const grp = new THREE.Group();
  grp.userData.kind = "main_cap";
  grp.userData.layer = "caps";
  const rMain = cfg.mainBore * 0.5;
  const capHalfZ = rMain + (cfg.mainBoltStyle === "2bolt" ? 26 : 42);
  const capDepthY = Math.min(cfg.skirtDepth - 8, rMain + 26);

  const capSh = new THREE.Shape();
  capSh.moveTo(-capHalfZ, -0.3);
  capSh.lineTo(-rMain, -0.3);
  capSh.absarc(0, 0, rMain, Math.PI, Math.PI * 2, false);
  capSh.lineTo(capHalfZ, -0.3);
  capSh.lineTo(capHalfZ, -capDepthY);
  capSh.lineTo(-capHalfZ, -capDepthY);
  capSh.closePath();

  const capGeo = new THREE.ExtrudeGeometry(capSh, {
    depth: cfg.webThick, bevelEnabled: true, bevelThickness: 0.6, bevelSize: 0.5, bevelSegments: 1, curveSegments: 18
  });
  capGeo.translate(0, 0, -cfg.webThick * 0.5);
  capGeo.rotateY(Math.PI / 2);

  const capMat = new THREE.MeshStandardMaterial({ color: "#4b5563", metalness: 0.85, roughness: 0.35 });
  capMat.userData.rho = 7.85;
  const capMesh = new THREE.Mesh(capGeo, capMat);
  capMesh.castShadow = true; capMesh.receiveShadow = true;
  capMesh.name = "Main_Bearing_Cap";
  capMesh.userData.kind = "main_cap";
  grp.add(capMesh);

  const boltGrp = new THREE.Group();
  boltGrp.name = "CapBolts";
  const boltMat = new THREE.MeshStandardMaterial({ color: "#1e293b", metalness: 0.90, roughness: 0.24 });
  boltMat.userData.rho = 7.85;
  const innerZ = rMain + 12;
  const boltZs = cfg.mainBoltStyle === "2bolt" ? [-innerZ, innerZ] : [-innerZ, innerZ, -(rMain + 28), (rMain + 28)];
  boltZs.forEach((bz) => {
    const bLen = capDepthY + 28;
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, bLen, 10), boltMat);
    sh.position.set(0, -capDepthY + bLen * 0.5 - 3, bz);
    boltGrp.add(sh);
    const hd = new THREE.Mesh(new THREE.CylinderGeometry(7.8, 7.8, 7, 6), boltMat);
    hd.position.set(0, -capDepthY - 4, bz);
    boltGrp.add(hd);
  });
  grp.add(boltGrp);
  grp.userData.boltGrp = boltGrp;
  return grp;
}

// Engine mount: bottom flange (y 0..6) + isolator core (y 6..24) + side
// arm + bolt group. Core material/color/rho follow the mount type from
// parameters (solid: rho 2.70; rubber/poly: rho 1.25).
export function buildEngineMountMesh(cfg, side, mountType = "rubber", params = BLOCK_PHYSICS_PARAMS) {
  const grp = new THREE.Group();
  grp.userData.kind = "engine_mount";
  grp.userData.layer = "casting";
  const spec = mountSpecs(params)[mountType] ?? mountSpecs(params).rubber;
  const brkMat = new THREE.MeshStandardMaterial({ color: "#475569", metalness: 0.82, roughness: 0.36 });
  brkMat.userData.rho = 7.85;
  const coreMat = new THREE.MeshStandardMaterial({
    color: spec.color,
    metalness: mountType === "solid" ? 0.88 : 0.12,
    roughness: mountType === "solid" ? 0.24 : 0.80
  });
  coreMat.userData.rho = mountType === "solid" ? 2.70 : 1.25;

  const botPlate = new THREE.Mesh(new THREE.BoxGeometry(52, 6, 42), brkMat);
  botPlate.position.y = 3; botPlate.castShadow = true;
  botPlate.name = "Mount_BottomFlange";
  grp.add(botPlate);

  const iso = new THREE.Mesh(new THREE.CylinderGeometry(18, 20, 18, 18), coreMat);
  iso.position.y = 15; iso.castShadow = true;
  iso.name = "Mount_IsolatorCore";
  grp.add(iso);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(46, 30, 26), brkMat);
  arm.position.set(0, 24, -side * 12); arm.castShadow = true;
  arm.name = "Mount_SideArm";
  grp.add(arm);

  const boltGrp = new THREE.Group();
  boltGrp.name = "MountBolts";
  const boltMat = new THREE.MeshStandardMaterial({ color: "#f59e0b", metalness: 0.88, roughness: 0.26 });
  boltMat.userData.rho = 7.85;
  [-14, 14].forEach((bx) => {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 18, 6), boltMat);
    b.rotation.x = Math.PI / 2;
    b.position.set(bx, 24, -side * 22);
    boltGrp.add(b);
  });
  grp.add(boltGrp);
  grp.userData.boltGrp = boltGrp;
  return grp;
}

// Drilled-hole visual: dark bore + chamfer collar + bolt sub-group
// (visible only when dh.bolted). Oriented along dh.localNormal at
// dh.localPos. dh is { id, localPos, localNormal, diamMm, depthMm,
// bolted } — localPos/localNormal are three Vector3s.
export function buildDrilledHoleVisual(dh) {
  const g = new THREE.Group();
  g.userData.kind = "drilled_hole";
  g.userData.layer = "casting";
  g.position.copy(dh.localPos);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dh.localNormal.clone().normalize());

  const r = dh.diamMm * 0.5;
  const holeMat = new THREE.MeshStandardMaterial({ color: "#0b121c", metalness: 0.5, roughness: 0.7 });
  const collarMat = new THREE.MeshStandardMaterial({ color: "#94a3b8", metalness: 0.9, roughness: 0.25 });

  const bore = new THREE.Mesh(new THREE.CylinderGeometry(r, r, dh.depthMm, 16), holeMat);
  bore.position.y = -dh.depthMm * 0.5 + 0.5;
  bore.name = "DrilledHole_Bore";
  g.add(bore);

  const chamfer = new THREE.Mesh(new THREE.TorusGeometry(r + 0.7, 0.85, 8, 18), collarMat);
  chamfer.rotation.x = Math.PI / 2;
  chamfer.position.y = 0.4;
  chamfer.name = "DrilledHole_Chamfer";
  g.add(chamfer);

  const bMat = new THREE.MeshStandardMaterial({ color: "#f59e0b", metalness: 0.88, roughness: 0.24 });
  const bGrp = new THREE.Group();
  bGrp.name = "DrilledHole_Bolt";
  const head = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.55, r * 1.55, r * 1.15, 6), bMat);
  head.position.y = r * 0.65;
  const washer = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.9, r * 1.9, 1.8, 16), collarMat);
  washer.position.y = 0.9;
  bGrp.add(washer, head);
  bGrp.visible = Boolean(dh.bolted);
  g.add(bGrp);
  dh.boltVisual = bGrp;

  g.userData.drilledHoleId = dh.id;
  return g;
}
