import * as THREE from "three";
import { METAL_ALLOYS, MOUNT_SPECS } from "../core/constants.js";
import { Units, clamp } from "../core/units_adapter.js";

function makeRoundedRect(w, h, r) {
  const hw = w / 2, hh = h / 2, cr = Math.min(r, hw * 0.45, hh * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hh); s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr); s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh); s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr); s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return s;
}

export function signedVolMm3(geo) {
  const pos = geo?.attributes?.position; if (!pos || pos.count < 3) return 0;
  const idx = geo.index, tris = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), cr = new THREE.Vector3();
  let v6 = 0;
  for (let t = 0; t < tris; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
    cr.crossVectors(b, c); v6 += a.dot(cr);
  }
  return v6 / 6.0;
}

/** Compute pure SI mass_kg, localBottomY_m, and cgLocal_m from a Three.js mesh group authored in mm */
export function measureGroupSI(group, defaultRhoKgM3 = 7200) {
  group.updateMatrixWorld(true);
  let massKg = 0, minYMm = Infinity;
  const cgMm = new THREE.Vector3();
  group.traverse(c => {
    if (!c.isMesh || c.userData.__fx || c.userData.__edge || !c.geometry) return;
    const b = new THREE.Box3().setFromObject(c);
    if (b.isEmpty()) return;
    minYMm = Math.min(minYMm, b.min.y);
    const volM3 = Math.abs(signedVolMm3(c.geometry)) * 1e-9;
    const rho = c.material?.userData?.rho_kg_m3 || defaultRhoKgM3;
    const m = volM3 * rho;
    if (m > 0 && Number.isFinite(m)) {
      massKg += m;
      cgMm.addScaledVector(b.getCenter(new THREE.Vector3()), m);
    }
  });
  if (massKg > 0) cgMm.divideScalar(massKg);
  const localBottomY_m = Number.isFinite(minYMm) ? Units.mmToM(minYMm - group.position.y) : -0.04;
  return {
    mass_kg: Math.max(0.05, massKg),
    localBottomY_m,
    cgLocal_m: Units.vecMmToM([cgMm.x - group.position.x, cgMm.y - group.position.y, cgMm.z - group.position.z])
  };
}

function addPipeStream(arr, pipeParent, ptsParent, ptsMm, radMm, colorHex, count, medium) {
  const curve = new THREE.CatmullRomCurve3(ptsMm);
  const tMat = new THREE.MeshStandardMaterial({
    color: colorHex, emissive: colorHex, emissiveIntensity: 0.25,
    transparent: true, opacity: medium === "oil" ? 0.40 : 0.28, roughness: 0.25, depthWrite: false
  });
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(10, ptsMm.length * 7), radMm, 8, false), tMat);
  tube.userData.__fx = true;
  pipeParent.add(tube);

  const posArr = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    phases[i] = i / count;
    const p = curve.getPoint(phases[i]);
    posArr[i * 3] = p.x; posArr[i * 3 + 1] = p.y; posArr[i * 3 + 2] = p.z;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
  const pMat = new THREE.PointsMaterial({ color: colorHex, size: 4.4, transparent: true, opacity: 0.95, depthWrite: false });
  const points = new THREE.Points(pGeo, pMat);
  points.userData.__fx = true;
  ptsParent.add(points);

  arr.push({ curve, tube, tMat, points, pMat, phases, medium });
}

export function sanitizeFoundationConfig(cfg) {
  cfg.cylCount = Math.round(clamp(Number(cfg.cylCount) || 1, 1, 12));
  if (cfg.layout !== "inline") {
    if (cfg.cylCount < 2) cfg.cylCount = 2;
    if (cfg.cylCount % 2 !== 0) cfg.cylCount += 1;
  } else {
    cfg.cylCount = Math.min(8, cfg.cylCount);
  }
  cfg.boreMm = clamp(Number(cfg.boreMm) || 84, 35, 160);
  cfg.strokeMm = clamp(Number(cfg.strokeMm) || 86, 30, 180);
  cfg.boreSpacingMm = Math.max(cfg.boreMm + 8, clamp(Number(cfg.boreSpacingMm) || 96, 45, 200));
  cfg.deckHeightMm = Math.max(cfg.strokeMm * 1.55 + 45, clamp(Number(cfg.deckHeightMm) || 215, 110, 400));
  cfg.skirtDepthMm = clamp(Number(cfg.skirtDepthMm) || 62, 30, 135);
  cfg.mainBoreMm = clamp(Number(cfg.mainBoreMm) || 56, 28, 115);
  cfg.wallThickMm = clamp(Number(cfg.wallThickMm) || 10, 4, 28);
  cfg.webThickMm = clamp(Number(cfg.webThickMm) || 18, 6, 32);
  cfg.jacketGapMm = clamp(Number(cfg.jacketGapMm) || 10, 4, 24);
  cfg.linerThickMm = clamp(Number(cfg.linerThickMm) || 5, 1.5, 14);
  cfg.linerFlangeMm = clamp(Number(cfg.linerFlangeMm) || 6, 2, 12);
  return cfg;
}

/**
 * Build Engine Block Foundation Mesh + Pure SI Geometry Metadata + Auto Sockets.
 * Incorporates custom sockets (Cam Bore, Balancer Bore, Oil Cooler Pad, Drilled Bolt Holes)
 * AND Timing Gear Plate (Front +X / Rear -X / Both / None).
 */
export function buildEngineBlockFoundation(cfg, socketReg, viewMode = "xray", xrayOpac = 0.28) {
  sanitizeFoundationConfig(cfg);
  const alloy = METAL_ALLOYS[cfg.material] || METAL_ALLOYS.cast_iron_gg25;
  const isTrans = viewMode !== "solid";
  const op = viewMode === "glass" ? 0.12 : (viewMode === "xray" ? xrayOpac : 1.0);

  const castMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(alloy.color), metalness: alloy.metalness, roughness: alloy.roughness,
    transparent: isTrans, opacity: op, depthWrite: !isTrans
  });
  castMat.userData.rho_kg_m3 = alloy.rho_kg_m3;

  const deckMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(alloy.color).lerp(new THREE.Color("#e2e8f0"), 0.44),
    metalness: Math.min(0.95, alloy.metalness + 0.12), roughness: 0.22,
    transparent: isTrans, opacity: Math.min(1, op + 0.18), depthWrite: !isTrans
  });
  deckMat.userData.rho_kg_m3 = alloy.rho_kg_m3;

  const plateMat = new THREE.MeshStandardMaterial({
    color: "#94a3b8", metalness: 0.88, roughness: 0.24,
    transparent: isTrans, opacity: Math.min(1, op + 0.24), depthWrite: !isTrans
  });
  plateMat.userData.rho_kg_m3 = 7850;

  const brassMat = new THREE.MeshStandardMaterial({ color: "#d4a63a", metalness: 0.86, roughness: 0.28 });
  brassMat.userData.rho_kg_m3 = 8500;

  const waterMat = new THREE.MeshStandardMaterial({
    color: "#38bdf8", emissive: "#0284c7", emissiveIntensity: 0.24,
    transparent: true, opacity: 0.34, roughness: 0.2, depthWrite: false
  });

  const root = new THREE.Group();
  root.name = "Engine_Block_Foundation";

  const castGrp = new THREE.Group(); castGrp.name = "Casting"; root.add(castGrp);
  const plateGrp = new THREE.Group(); plateGrp.name = "TimingGearPlates"; root.add(plateGrp);
  const waterGrp = new THREE.Group(); waterGrp.name = "WaterJacket"; root.add(waterGrp);
  const oilGrp = new THREE.Group(); oilGrp.name = "OilGallery"; root.add(oilGrp);
  const flowGrp = new THREE.Group(); flowGrp.name = "PipeFlow"; root.add(flowGrp);
  const sockGrp = new THREE.Group(); sockGrp.name = "SocketGuides"; root.add(sockGrp);
  const customFeatGrp = new THREE.Group(); customFeatGrp.name = "CustomSocketsAndHoles"; root.add(customFeatGrp);
  const crackGrp = new THREE.Group(); crackGrp.name = "DamageCracks"; root.add(crackGrp);

  const oilStreams = [], waterStreams = [], jacketMeshes = [];

  const isDual = cfg.layout !== "inline";
  const cylPerBank = isDual ? Math.round(cfg.cylCount / 2) : cfg.cylCount;
  const halfBankRad = isDual ? ((cfg.layout === "boxer" ? 180 : cfg.bankAngleDeg) * 0.5) * Units.DEG_TO_RAD : 0;
  const banks = isDual
    ? [{ id: "L", tiltX: -halfBankRad, xShift: +cfg.bankOffsetMm * 0.5, zSign: -1 },
       { id: "R", tiltX: +halfBankRad, xShift: -cfg.bankOffsetMm * 0.5, zSign: +1 }]
    : [{ id: "I", tiltX: 0, xShift: 0, zSign: 0 }];

  const bankLocalXs = [];
  const halfSpan = ((cylPerBank - 1) * cfg.boreSpacingMm) / 2;
  for (let i = 0; i < cylPerBank; i++) bankLocalXs.push(i * cfg.boreSpacingMm - halfSpan);

  const boreR = cfg.boreMm * 0.5;
  const linerOutR = boreR + cfg.linerThickMm;
  const parentWall = cfg.linerType === "dry_sleeve" ? 4.5 : 0;
  const waterInR = linerOutR + parentWall;
  const jacketOutR = waterInR + cfg.jacketGapMm;

  // Read existing custom sockets (cam_bore, balancer_bore, oil_cooler_pad, bolt_hole)
  const customSockets = socketReg.listSockets().filter(s => s.custom);
  const camSockets = customSockets.filter(s => s.kind === "cam_bore");
  const balSockets = customSockets.filter(s => s.kind === "balancer_bore");
  const coolerSockets = customSockets.filter(s => s.kind === "oil_cooler_pad");
  const boltSockets = customSockets.filter(s => s.kind === "bolt_hole");

  let maxAuxZMm = 0;
  [...camSockets, ...balSockets].forEach(s => {
    maxAuxZMm = Math.max(maxAuxZMm, Math.abs(Units.mToMm(s.localPos_m[2])) + Units.mToMm(s.bore_m) * 0.5 + 14);
  });

  const bankSpanX = (cylPerBank - 1) * cfg.boreSpacingMm + jacketOutR * 2 + cfg.wallThickMm * 2 + 16;
  const totalLenX = bankSpanX + (isDual ? cfg.bankOffsetMm : 0);
  const bankWidthZ = jacketOutR * 2 + cfg.wallThickMm * 2;
  const ccWidthZ = Math.max(bankWidthZ + (isDual ? 34 : 14), cfg.mainBoreMm + 92, maxAuxZMm * 2);

  const endMargin = cylPerBank > 1 ? cfg.boreSpacingMm * 0.5 : (jacketOutR + 14);
  const mainXs = [bankLocalXs[0] - endMargin];
  for (let i = 0; i < cylPerBank - 1; i++) mainXs.push((bankLocalXs[i] + bankLocalXs[i + 1]) * 0.5);
  mainXs.push(bankLocalXs[cylPerBank - 1] + endMargin);

  const frontX = totalLenX * 0.5, rearX = -totalLenX * 0.5;
  const linerLen = Math.min(cfg.deckHeightMm - cfg.mainBoreMm * 0.72 - 10, cfg.strokeMm * 1.45 + 32);
  const bankBaseY = Math.max(cfg.mainBoreMm * 0.72 + 6, cfg.deckHeightMm - linerLen);
  const actualLinerLen = cfg.deckHeightMm - bankBaseY;
  const jacketH = actualLinerLen * (cfg.jacketDepthPct / 100);
  const jacketBotY = cfg.deckHeightMm - 10 - jacketH;
  const ccTopY = cfg.layout === "boxer" ? (cfg.mainBoreMm * 0.85 + 22) : Math.max(bankBaseY + 6, cfg.mainBoreMm * 0.85 + 18);
  const skirtH = ccTopY + cfg.skirtDepthMm;
  const rMain = cfg.mainBoreMm * 0.5;

  // Rebuild auto sockets cleanly while preserving custom sockets & assignments
  const prevAssignments = new Map();
  for (const s of socketReg.listSockets()) if (s.assignedModuleType) prevAssignments.set(s.id, s.assignedModuleType);
  socketReg.clearAutoSockets();

  const restoreAssign = (sock) => {
    if (prevAssignments.has(sock.id)) sock.assignedModuleType = prevAssignments.get(sock.id);
    return sock;
  };

  // --- 1. CRANKCASE SIDE WALLS, PAN RAIL, RIBS & MOUNT SOCKETS ---
  [-1, 1].forEach((side, idx) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(totalLenX, skirtH, cfg.wallThickMm), castMat);
    wall.position.set(0, ccTopY - skirtH * 0.5, side * (ccWidthZ * 0.5 - cfg.wallThickMm * 0.5));
    wall.castShadow = true; wall.receiveShadow = true;
    wall.userData.drillable = true;
    wall.name = idx === 0 ? "SkirtWall_NegZ" : "SkirtWall_PosZ";
    castGrp.add(wall);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(totalLenX + 12, 10, 22), deckMat);
    rail.position.set(0, -cfg.skirtDepthMm + 5, side * (ccWidthZ * 0.5 - 3));
    rail.userData.drillable = true;
    castGrp.add(rail);

    if (cfg.sideRibs) {
      for (let r = 0; r < 3; r++) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(totalLenX - 10, 4.5, 5.5), castMat);
        rib.position.set(0, -cfg.skirtDepthMm + 24 + r * (skirtH * 0.28), side * (ccWidthZ * 0.5 + 2.2));
        castGrp.add(rib);
      }
    }

    const padY = 18;
    const pad = new THREE.Mesh(new THREE.BoxGeometry(58, 38, 10), deckMat);
    pad.position.set(0, padY, side * (ccWidthZ * 0.5 + 4));
    pad.userData.drillable = true;
    castGrp.add(pad);

    restoreAssign(socketReg.addSocket({
      id: side < 0 ? "mount_L" : "mount_R",
      label: side < 0 ? "Engine Mount Left (-Z)" : "Engine Mount Right (+Z)",
      kind: "engine_mount",
      physicsInterface: "mount_support",
      localPos_m: Units.vecMmToM([0, padY - 19, side * (ccWidthZ * 0.5 + 22)]),
      axis: [0, 1, 0],
      bore_m: 0.036,
      meta: { side }
    }));
  });

  // --- 2. FRONT & REAR END WALLS + CONFIGURABLE TIMING GEAR PLATE (FRONT / REAR / BOTH / NONE) ---
  const frontWall = new THREE.Mesh(new THREE.BoxGeometry(10, skirtH, ccWidthZ), deckMat);
  frontWall.position.set(frontX - 5, ccTopY - skirtH * 0.5, 0);
  frontWall.userData.drillable = true;
  castGrp.add(frontWall);

  const bellW = ccWidthZ + 44, bellH = Math.max(skirtH + 34, cfg.deckHeightMm * 0.72);
  const bellSh = makeRoundedRect(bellW, bellH, 22);
  const cRearH = new THREE.Path(); cRearH.absarc(0, -bellH * 0.14, rMain * 1.15, 0, Math.PI * 2, true);
  bellSh.holes.push(cRearH);
  const bellGeo = new THREE.ExtrudeGeometry(bellSh, { depth: 14, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.6, bevelSegments: 1, curveSegments: 16 });
  bellGeo.rotateY(Math.PI / 2);
  const bell = new THREE.Mesh(bellGeo, castMat);
  bell.position.set(rearX - 14, bellH * 0.14, 0);
  bell.userData.drillable = true;
  castGrp.add(bell);

  // Build Timing Gear Plate(s) at Front (+X), Rear (-X), or Both!
  const buildTimingPlateAt = (sideTag, xPosMm) => {
    const pT = cfg.timingPlateThickMm || 12;
    const pW = ccWidthZ + 20;
    const pH = Math.max(skirtH + 40, cfg.deckHeightMm * 0.82);
    const sh = makeRoundedRect(pW, pH, 18);
    // Cut Crankshaft bore through Timing Gear Plate
    const crankH = new THREE.Path();
    crankH.absarc(0, -pH * 0.12, rMain * 0.92, 0, Math.PI * 2, true);
    sh.holes.push(crankH);
    // Cut any custom Cam/Balancer bore holes straight through the Timing Gear Plate too!
    for (const s of [...camSockets, ...balSockets]) {
      const sy = Units.mToMm(s.localPos_m[1]) - pH * 0.12;
      const sz = -Units.mToMm(s.localPos_m[2]); // rotateY(PI/2) maps +X -> -Z
      const sr = Units.mToMm(s.bore_m) * 0.52;
      if (Math.abs(sz) < pW * 0.48 && Math.abs(sy) < pH * 0.48) {
        const ah = new THREE.Path();
        ah.absarc(sz, sy, sr, 0, Math.PI * 2, true);
        sh.holes.push(ah);
      }
    }
    const geo = new THREE.ExtrudeGeometry(sh, { depth: pT, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.6, bevelSegments: 1, curveSegments: 18 });
    geo.rotateY(Math.PI / 2);
    const plate = new THREE.Mesh(geo, plateMat);
    plate.position.set(sideTag === "front" ? xPosMm : xPosMm - pT, pH * 0.12, 0);
    plate.userData.drillable = true;
    plate.name = `TimingGearPlate_${sideTag}`;
    plateGrp.add(plate);

    const sockX = sideTag === "front" ? (xPosMm + pT + 6) : (xPosMm - pT - 6);
    restoreAssign(socketReg.addSocket({
      id: `timing_${sideTag}`,
      label: sideTag === "front" ? "Timing Drive Front (+X)" : "Timing Drive Rear (-X)",
      kind: "timing_drive",
      physicsInterface: "rotational",
      localPos_m: Units.vecMmToM([sockX, 0, 0]),
      axis: [sideTag === "front" ? 1 : -1, 0, 0],
      bore_m: Units.mmToM(cfg.mainBoreMm * 0.72),
      meta: { side: sideTag }
    }));
  };

  if (cfg.timingPlatePos === "front" || cfg.timingPlatePos === "both") buildTimingPlateAt("front", frontX);
  if (cfg.timingPlatePos === "rear" || cfg.timingPlatePos === "both") buildTimingPlateAt("rear", rearX - 14);
  if (cfg.timingPlatePos === "none") {
    // Still register primary crankshaft front snout socket for rotational drive
    restoreAssign(socketReg.addSocket({
      id: "timing_front",
      label: "Crank Front Drive (+X)",
      kind: "timing_drive",
      physicsInterface: "rotational",
      localPos_m: Units.vecMmToM([frontX + 8, 0, 0]),
      axis: [1, 0, 0],
      bore_m: Units.mmToM(cfg.mainBoreMm * 0.72),
      meta: { side: "front" }
    }));
  }

  // Primary Crankshaft Main Axis Socket
  restoreAssign(socketReg.addSocket({
    id: "crank_axis_main",
    label: "Crankshaft Main Axis",
    kind: "crank_main",
    physicsInterface: "rotational",
    localPos_m: [0, 0, 0],
    axis: [1, 0, 0],
    bore_m: Units.mmToM(cfg.mainBoreMm)
  }));

  // --- 3. MAIN BULKHEAD WEBS & MAIN CAP SOCKETS ---
  const hwZ = ccWidthZ * 0.5 - cfg.wallThickMm * 0.6;
  const webSh = new THREE.Shape();
  webSh.moveTo(-hwZ, 0); webSh.lineTo(-rMain, 0);
  webSh.absarc(0, 0, rMain, Math.PI, 0, true);
  webSh.lineTo(hwZ, 0); webSh.lineTo(hwZ, ccTopY); webSh.lineTo(-hwZ, ccTopY); webSh.closePath();

  // Cut any custom cam/balancer tunnels through bulkhead webs
  for (const s of [...camSockets, ...balSockets]) {
    const cy = Units.mToMm(s.localPos_m[1]);
    const cz = Units.mToMm(s.localPos_m[2]);
    const r = Units.mToMm(s.bore_m) * 0.5;
    if (cy > -2 && cy < ccTopY - r && Math.abs(cz) < hwZ - r) {
      const h = new THREE.Path(); h.absarc(-cz, cy, r, 0, Math.PI * 2, true); webSh.holes.push(h);
    }
  }
  const webGeo = new THREE.ExtrudeGeometry(webSh, { depth: cfg.webThickMm, bevelEnabled: false, curveSegments: 16 });
  webGeo.translate(0, 0, -cfg.webThickMm * 0.5); webGeo.rotateY(Math.PI / 2);

  mainXs.forEach((mx, idx) => {
    const web = new THREE.Mesh(webGeo, castMat);
    web.position.set(mx, 0, 0);
    web.userData.drillable = true;
    castGrp.add(web);

    restoreAssign(socketReg.addSocket({
      id: `cap_${idx + 1}`,
      label: `Main Saddle #${idx + 1}`,
      kind: "main_cap",
      physicsInterface: "structural_bolt",
      localPos_m: Units.vecMmToM([mx, 0, 0]),
      axis: [0, -1, 0],
      bore_m: Units.mmToM(cfg.mainBoreMm),
      meta: { index: idx }
    }));
  });

  // --- 4. CYLINDER BANKS, WATER JACKETS, DECK & BORE SOCKETS ---
  const cylindersMeta = [];
  const oilPipesMeta = [];
  let cylNum = 1;

  banks.forEach(bank => {
    const bCast = new THREE.Group(); bCast.rotation.x = bank.tiltX; castGrp.add(bCast);
    const bWat = new THREE.Group(); bWat.rotation.x = bank.tiltX; waterGrp.add(bWat);
    const rotM = new THREE.Matrix4().makeRotationX(bank.tiltX);

    const oRect = makeRoundedRect(bankSpanX, bankWidthZ, 11);
    const iRect = makeRoundedRect(bankSpanX - cfg.wallThickMm * 2, bankWidthZ - cfg.wallThickMm * 2, 7);
    oRect.holes.push(iRect);
    const wallGeo = new THREE.ExtrudeGeometry(oRect, { depth: actualLinerLen - 10, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.6, bevelSegments: 1, curveSegments: 14 });
    wallGeo.rotateX(-Math.PI / 2);
    const wMesh = new THREE.Mesh(wallGeo, castMat);
    wMesh.position.set(bank.xShift, bankBaseY, 0);
    wMesh.userData.drillable = true;
    bCast.add(wMesh);

    const flSh = makeRoundedRect(bankSpanX - 2, bankWidthZ - 2, 9);
    bankLocalXs.forEach(lx => { const h = new THREE.Path(); h.absarc(lx, 0, linerOutR + 0.5, 0, Math.PI * 2, true); flSh.holes.push(h); });
    const flGeo = new THREE.ExtrudeGeometry(flSh, { depth: Math.max(8, jacketBotY - bankBaseY), bevelEnabled: false, curveSegments: 18 });
    flGeo.rotateX(-Math.PI / 2);
    const flM = new THREE.Mesh(flGeo, castMat); flM.position.set(bank.xShift, bankBaseY, 0); bCast.add(flM);

    const deckT = 10;
    const dSh = makeRoundedRect(bankSpanX, bankWidthZ, 9);
    bankLocalXs.forEach(lx => {
      const bh = new THREE.Path();
      bh.absarc(lx, 0, cfg.deckStyle === "open_deck" ? jacketOutR : (linerOutR + 0.5), 0, Math.PI * 2, true);
      dSh.holes.push(bh);
      if (cfg.deckStyle !== "open_deck") {
        const cnt = cfg.deckStyle === "closed_deck" ? 6 : 4;
        const hr = cfg.deckStyle === "closed_deck" ? Math.min(3.8, cfg.jacketGapMm * 0.34) : Math.min(5.5, cfg.jacketGapMm * 0.44);
        for (let k = 0; k < cnt; k++) {
          const a = (k / cnt) * Math.PI * 2 + Math.PI / cnt;
          const pr = waterInR + cfg.jacketGapMm * 0.5;
          const ch = new THREE.Path(); ch.absarc(lx + Math.cos(a) * pr, Math.sin(a) * pr, hr, 0, Math.PI * 2, true); dSh.holes.push(ch);
        }
      }
    });
    const dGeo = new THREE.ExtrudeGeometry(dSh, { depth: deckT, bevelEnabled: true, bevelThickness: 0.4, bevelSize: 0.35, bevelSegments: 1, curveSegments: 18 });
    dGeo.rotateX(-Math.PI / 2);
    const dMesh = new THREE.Mesh(dGeo, deckMat);
    dMesh.position.set(bank.xShift, cfg.deckHeightMm - deckT, 0);
    dMesh.userData.drillable = true;
    bCast.add(dMesh);

    const deckSocketPos = new THREE.Vector3(bank.xShift, cfg.deckHeightMm, 0).applyMatrix4(rotM);
    restoreAssign(socketReg.addSocket({
      id: `deck_${bank.id}`,
      label: `Cylinder Head Deck (${bank.id})`,
      kind: "deck_mount",
      physicsInterface: "structural_bolt",
      localPos_m: Units.vecMmToM([deckSocketPos.x, deckSocketPos.y, deckSocketPos.z]),
      axis: [0, Math.cos(bank.tiltX), Math.sin(bank.tiltX)],
      bore_m: Units.mmToM(cfg.boreMm)
    }));

    const bankWatPts = [];
    bankLocalXs.forEach((lx, ci) => {
      const cx = lx + bank.xShift;
      if (cfg.linerType === "dry_sleeve") {
        const pSh = new THREE.Shape(); pSh.absarc(0, 0, waterInR, 0, Math.PI * 2, false);
        const pH = new THREE.Path(); pH.absarc(0, 0, linerOutR + 0.25, 0, Math.PI * 2, true); pSh.holes.push(pH);
        const pGeo = new THREE.ExtrudeGeometry(pSh, { depth: actualLinerLen - 2, bevelEnabled: false, curveSegments: 22 });
        pGeo.rotateX(-Math.PI / 2);
        const pm = new THREE.Mesh(pGeo, castMat); pm.position.set(cx, bankBaseY, 0); bCast.add(pm);
      }

      const wSh = new THREE.Shape(); wSh.absarc(0, 0, jacketOutR - 0.5, 0, Math.PI * 2, false);
      const wH = new THREE.Path(); wH.absarc(0, 0, waterInR + 0.3, 0, Math.PI * 2, true); wSh.holes.push(wH);
      const wGeo = new THREE.ExtrudeGeometry(wSh, { depth: jacketH, bevelEnabled: false, curveSegments: 22 });
      wGeo.rotateX(-Math.PI / 2);
      const jm = new THREE.Mesh(wGeo, waterMat.clone()); jm.position.set(cx, jacketBotY, 0); jm.userData.__fx = true;
      bWat.add(jm); jacketMeshes.push(jm);

      const sPts = [];
      const midR = waterInR + cfg.jacketGapMm * 0.5;
      for (let s = 0; s <= 12; s++) {
        const t = s / 12, ang = t * Math.PI * 2 + ci * 0.8;
        sPts.push(new THREE.Vector3(cx + Math.cos(ang) * midR, jacketBotY + 5 + t * (jacketH - 10), Math.sin(ang) * midR).applyMatrix4(rotM));
      }
      addPipeStream(waterStreams, waterGrp, flowGrp, sPts, Math.min(2.6, cfg.jacketGapMm * 0.25), 0x38bdf8, 12, "water");
      bankWatPts.push(new THREE.Vector3(cx, jacketBotY + jacketH * 0.35, 0).applyMatrix4(rotM));

      // Brass core plugs
      (isDual ? [bank.zSign] : [-1, 1]).forEach(ps => {
        const plug = new THREE.Mesh(new THREE.CylinderGeometry(14, 13, 5, 16), brassMat);
        plug.rotation.x = Math.PI / 2; plug.position.set(cx, jacketBotY + jacketH * 0.5, ps * (bankWidthZ * 0.5 + 0.5));
        bCast.add(plug);
      });

      const seatPos = new THREE.Vector3(cx, bankBaseY, 0).applyMatrix4(rotM);
      restoreAssign(socketReg.addSocket({
        id: `bore_${cylNum}`,
        label: `Cylinder Bore #${cylNum} (${bank.id})`,
        kind: "bore_seat",
        physicsInterface: "structural_bolt",
        localPos_m: Units.vecMmToM([seatPos.x, seatPos.y, seatPos.z]),
        axis: [0, Math.cos(bank.tiltX), Math.sin(bank.tiltX)],
        bore_m: Units.mmToM(cfg.boreMm),
        meta: { cylIndex: cylNum, tiltX: bank.tiltX, linerLenMm: actualLinerLen }
      }));

      cylindersMeta.push({
        x_m: Units.mmToM(cx), baseY_m: Units.mmToM(bankBaseY), topY_m: Units.mmToM(cfg.deckHeightMm),
        tiltX: bank.tiltX, linerOutR_m: Units.mmToM(linerOutR), waterInR_m: Units.mmToM(waterInR),
        jacketOutR_m: Units.mmToM(jacketOutR), jacketBotY_m: Units.mmToM(jacketBotY), jacketTopY_m: Units.mmToM(jacketBotY + jacketH)
      });
      cylNum++;
    });

    const wpInMm = new THREE.Vector3(frontX + 8, bankBaseY + actualLinerLen * 0.35, 0);
    addPipeStream(waterStreams, waterGrp, flowGrp, [wpInMm, ...bankWatPts.slice().reverse()], 5.0, 0x38bdf8, 16, "water");
  });

  // Water Inlet Socket at Front (+X)
  restoreAssign(socketReg.addSocket({
    id: "water_pump_inlet",
    label: "Water Pump Inlet (+X)",
    kind: "water_inlet",
    physicsInterface: "fluid_water",
    localPos_m: Units.vecMmToM([frontX + 10, bankBaseY + actualLinerLen * 0.35, 0]),
    axis: [1, 0, 0],
    bore_m: 0.036
  }));

  // --- 5. REAL OIL GALLERY NETWORK ---
  const rOil = cfg.oilMainDMm * 0.5;
  const pOilF = new THREE.Vector3(frontX - 4, cfg.oilMainYMm, cfg.oilMainZMm);
  const pOilR = new THREE.Vector3(rearX + 4, cfg.oilMainYMm, cfg.oilMainZMm);
  addPipeStream(oilStreams, oilGrp, flowGrp, [pOilF, pOilR], rOil, 0xf59e0b, 20, "oil");
  oilPipesMeta.push({ a_m: Units.vecMmToM(pOilF.toArray()), b_m: Units.vecMmToM(pOilR.toArray()), r_m: Units.mmToM(rOil) });

  mainXs.forEach(mx => {
    const a = new THREE.Vector3(mx, cfg.oilMainYMm, cfg.oilMainZMm);
    const b = new THREE.Vector3(mx, rMain + 1.5, 0);
    addPipeStream(oilStreams, oilGrp, flowGrp, [a, b], Math.max(2.4, rOil * 0.5), 0xfbbf24, 6, "oil");
    oilPipesMeta.push({ a_m: Units.vecMmToM(a.toArray()), b_m: Units.vecMmToM(b.toArray()), r_m: Units.mmToM(Math.max(2.4, rOil * 0.5)) });
  });

  // --- 6. RENDER CUSTOM USER-PLACED SOCKETS (CAM BORES, BALANCERS, OIL COOLER PADS, DRILLED BOLT HOLES) ---
  const bronzeMat = new THREE.MeshStandardMaterial({ color: "#c89b3c", metalness: 0.88, roughness: 0.28 });
  bronzeMat.userData.rho_kg_m3 = 8800;

  // Custom In-Block Cam & Balancer Tunnels + Bearings + Oil Feed Drillings!
  for (const s of [...camSockets, ...balSockets]) {
    const cy = Units.mToMm(s.localPos_m[1]);
    const cz = Units.mToMm(s.localPos_m[2]);
    const dMm = Units.mToMm(s.bore_m);
    const r = dMm * 0.5;
    const isCam = s.kind === "cam_bore";

    const sh = new THREE.Shape(); sh.absarc(0, 0, r + 7.5, 0, Math.PI * 2, false);
    const h = new THREE.Path(); h.absarc(0, 0, r, 0, Math.PI * 2, true); sh.holes.push(h);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: totalLenX - 6, bevelEnabled: false, curveSegments: 20 });
    geo.translate(0, 0, -(totalLenX - 6) * 0.5); geo.rotateY(Math.PI / 2);
    const tun = new THREE.Mesh(geo, castMat);
    tun.position.set(0, cy, cz);
    tun.name = `Tunnel_${s.id}`;
    customFeatGrp.add(tun);

    // Bronze bearing bushings at end & center bulkheads + oil feed drillings
    const bSh = new THREE.Shape(); bSh.absarc(0, 0, r, 0, Math.PI * 2, false);
    const bH = new THREE.Path(); bH.absarc(0, 0, Math.max(4, r - 2.2), 0, Math.PI * 2, true); bSh.holes.push(bH);
    const bGeo = new THREE.ExtrudeGeometry(bSh, { depth: cfg.webThickMm, bevelEnabled: false, curveSegments: 18 });
    bGeo.translate(0, 0, -cfg.webThickMm * 0.5); bGeo.rotateY(Math.PI / 2);
    mainXs.forEach(mx => {
      const bush = new THREE.Mesh(bGeo, bronzeMat);
      bush.position.set(mx, cy, cz);
      customFeatGrp.add(bush);
      const feedA = new THREE.Vector3(mx, cfg.oilMainYMm, cfg.oilMainZMm);
      const feedB = new THREE.Vector3(mx, cy, cz);
      if (feedA.distanceTo(feedB) > 4) addPipeStream(oilStreams, oilGrp, flowGrp, [feedA, feedB], 2.2, 0xf59e0b, 5, "oil");
    });

    // Align socket drive face X to active Timing Plate plane!
    const driveXMm = cfg.timingPlatePos === "rear" ? (rearX - 14 - (cfg.timingPlateThickMm || 12) - 6) : (frontX + (cfg.timingPlatePos === "none" ? 8 : (cfg.timingPlateThickMm || 12) + 6));
    s.localPos_m[0] = Units.mmToM(driveXMm);
    s.axis = [cfg.timingPlatePos === "rear" ? -1 : 1, 0, 0];
  }

  // Custom Oil Cooler Pads + In/Out Oil Ports linked to Main Oil Gallery!
  for (const s of coolerSockets) {
    const pMm = Units.vecMToMm(s.localPos_m);
    const zSign = pMm[2] >= 0 ? 1 : -1;
    const pad = new THREE.Mesh(new THREE.BoxGeometry(78, 52, 10), deckMat);
    pad.position.set(pMm[0], pMm[1], pMm[2]);
    pad.userData.socketId = s.id;
    customFeatGrp.add(pad);

    // Dual brass Oil In / Oil Out ports + pipes connected to Main Oil Gallery
    [-18, 18].forEach((dx, pi) => {
      const port = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 14, 14), brassMat);
      port.rotation.x = Math.PI / 2;
      port.position.set(pMm[0] + dx, pMm[1], pMm[2] + zSign * 4);
      customFeatGrp.add(port);

      const gJoin = new THREE.Vector3(pMm[0] + dx, cfg.oilMainYMm, cfg.oilMainZMm);
      const pPort = new THREE.Vector3(pMm[0] + dx, pMm[1], pMm[2]);
      addPipeStream(oilStreams, oilGrp, flowGrp, pi === 0 ? [gJoin, pPort] : [pPort, gJoin], 4.2, pi === 0 ? 0xf59e0b : 0xfbbf24, 8, "oil");
    });
  }

  // Custom Drilled Bolt Holes
  for (const s of boltSockets) {
    const pMm = Units.vecMToMm(s.localPos_m);
    const r = Units.mToMm(s.bore_m) * 0.5;
    const depth = Units.mToMm(s.meta.depth_m || 0.024);
    const g = new THREE.Group();
    g.position.set(pMm[0], pMm[1], pMm[2]);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...s.axis).normalize());

    const bore = new THREE.Mesh(new THREE.CylinderGeometry(r, r, depth, 14), new THREE.MeshStandardMaterial({ color: "#0a1019", roughness: 0.7 }));
    bore.position.y = -depth * 0.5 + 0.5;
    g.add(bore);

    const col = new THREE.Mesh(new THREE.TorusGeometry(r + 0.7, 0.8, 8, 16), plateMat);
    col.rotation.x = Math.PI / 2; col.position.y = 0.4;
    g.add(col);

    if (s.meta.bolted) {
      const head = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.55, r * 1.55, r * 1.15, 6), brassMat);
      head.position.y = r * 0.65;
      g.add(head);
    }
    g.userData.socketId = s.id;
    customFeatGrp.add(g);
  }

  // Visual interactive Socket Guide Markers for all sockets
  const colorByInterface = {
    rotational: 0xf59e0b,
    structural_bolt: 0x22c55e,
    fluid_oil: 0xf97316,
    fluid_water: 0x38bdf8,
    mount_support: 0xa78bfa
  };
  for (const s of socketReg.listSockets()) {
    const pMm = Units.vecMToMm(s.localPos_m);
    const col = colorByInterface[s.physicsInterface] || 0x38bdf8;
    const ring = new THREE.Mesh(
      new THREE.SphereGeometry(s.kind === "bolt_hole" ? 2.6 : 5.2, 12, 10),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.78 })
    );
    ring.position.set(pMm[0], pMm[1], pMm[2]);
    ring.userData.socketId = s.id;
    ring.userData.__fx = true;
    sockGrp.add(ring);
  }

  const pedTopMm = Math.max(120, cfg.skirtDepthMm + 76);

  const geomMetaSI = {
    totalLen_m: Units.mmToM(totalLenX),
    totalHeight_m: Units.mmToM(cfg.deckHeightMm + cfg.skirtDepthMm),
    ccWidth_m: Units.mmToM(ccWidthZ),
    deckHeight_m: Units.mmToM(cfg.deckHeightMm),
    skirtDepth_m: Units.mmToM(cfg.skirtDepthMm),
    bore_m: Units.mmToM(cfg.boreMm),
    mainBore_m: Units.mmToM(cfg.mainBoreMm),
    wallThick_m: Units.mmToM(cfg.wallThickMm),
    webThick_m: Units.mmToM(cfg.webThickMm),
    linerThick_m: Units.mmToM(cfg.linerThickMm),
    oilMainD_m: Units.mmToM(cfg.oilMainDMm),
    crankSweepR_m: Units.mmToM(cfg.strokeMm * 0.5 + cfg.mainBoreMm * 0.45 + 14),
    nominalCrankY_m: Units.mmToM(pedTopMm + 19),
    pedestalH_m: Units.mmToM(pedTopMm),
    cylCount: cfg.cylCount,
    expectedCaps: mainXs.length,
    material: cfg.material,
    deckStyle: cfg.deckStyle,
    mainBoltStyle: cfg.mainBoltStyle,
    sideRibs: cfg.sideRibs,
    linerType: cfg.linerType,
    linerSeals: cfg.linerSeals,
    bankBaseYMm: bankBaseY,
    cylinders: cylindersMeta,
    oilPipes: oilPipesMeta
  };

  return {
    root,
    geomMetaSI,
    layers: { castGrp, plateGrp, waterGrp, oilGrp, flowGrp, sockGrp, customFeatGrp, crackGrp },
    materials: { castMat, deckMat, plateMat },
    streams: { oil: oilStreams, water: waterStreams },
    jacketMeshes
  };
}

export function buildLinerPartMesh(cfg, linerLenMm) {
  const grp = new THREE.Group();
  const boreR = cfg.boreMm * 0.5, outR = boreR + cfg.linerThickMm;
  const flR = outR + (cfg.linerType === "wet_liner" ? 5.5 : 3.0), flT = cfg.linerFlangeMm;
  const steelMat = new THREE.MeshStandardMaterial({ color: "#cbd5e1", metalness: 0.92, roughness: 0.18 });
  steelMat.userData.rho_kg_m3 = 7850;
  const pts = [
    new THREE.Vector2(boreR, 0), new THREE.Vector2(outR, 0), new THREE.Vector2(outR, linerLenMm - flT),
    new THREE.Vector2(flR, linerLenMm - flT), new THREE.Vector2(flR, linerLenMm),
    new THREE.Vector2(boreR, linerLenMm), new THREE.Vector2(boreR, 0)
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 30), steelMat);
  body.castShadow = true; body.receiveShadow = true;
  grp.add(body);

  if (cfg.linerSeals) {
    const sMat = new THREE.MeshStandardMaterial({ color: "#22c55e", metalness: 0.08, roughness: 0.72 });
    sMat.userData.rho_kg_m3 = 1800;
    for (let i = 0; i < (Number(cfg.linerSealCount) || 2); i++) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(outR + 0.6, 1.8, 10, 26), sMat);
      r.rotation.x = Math.PI / 2; r.position.y = 10 + i * 6.5; grp.add(r);
    }
  }
  if (cfg.linerFireRing) {
    const cu = new THREE.MeshStandardMaterial({ color: "#c26b38", metalness: 0.90, roughness: 0.25 });
    cu.userData.rho_kg_m3 = 8960;
    const fr = new THREE.Mesh(new THREE.TorusGeometry(outR + 1.5, 1.2, 8, 26), cu);
    fr.rotation.x = Math.PI / 2; fr.position.y = linerLenMm + 0.6; grp.add(fr);
  }
  return grp;
}

export function buildMainCapPartMesh(cfg) {
  const grp = new THREE.Group();
  const rMain = cfg.mainBoreMm * 0.5;
  const capHalfZ = rMain + (cfg.mainBoltStyle === "2bolt" ? 26 : 42);
  const capDepthY = Math.min(cfg.skirtDepthMm - 8, rMain + 26);

  const sh = new THREE.Shape();
  sh.moveTo(-capHalfZ, -0.3); sh.lineTo(-rMain, -0.3);
  sh.absarc(0, 0, rMain, Math.PI, Math.PI * 2, false);
  sh.lineTo(capHalfZ, -0.3); sh.lineTo(capHalfZ, -capDepthY); sh.lineTo(-capHalfZ, -capDepthY); sh.closePath();

  const geo = new THREE.ExtrudeGeometry(sh, { depth: cfg.webThickMm, bevelEnabled: true, bevelThickness: 0.6, bevelSize: 0.5, bevelSegments: 1, curveSegments: 18 });
  geo.translate(0, 0, -cfg.webThickMm * 0.5); geo.rotateY(Math.PI / 2);

  const capMat = new THREE.MeshStandardMaterial({ color: "#4b5563", metalness: 0.85, roughness: 0.35 });
  capMat.userData.rho_kg_m3 = 7850;
  const m = new THREE.Mesh(geo, capMat); m.castShadow = true; grp.add(m);

  const boltGrp = new THREE.Group();
  const bMat = new THREE.MeshStandardMaterial({ color: "#1e293b", metalness: 0.9, roughness: 0.24 });
  bMat.userData.rho_kg_m3 = 7850;
  const iZ = rMain + 12;
  const bZs = cfg.mainBoltStyle === "2bolt" ? [-iZ, iZ] : [-iZ, iZ, -(rMain + 28), (rMain + 28)];
  bZs.forEach(bz => {
    const bLen = capDepthY + 26;
    const s = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, bLen, 10), bMat); s.position.set(0, -capDepthY + bLen * 0.5 - 3, bz); boltGrp.add(s);
    const h = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 7.6, 7, 6), bMat); h.position.set(0, -capDepthY - 4, bz); boltGrp.add(h);
  });
  grp.add(boltGrp);
  grp.userData.boltGrp = boltGrp;
  return grp;
}

export function buildEngineMountPartMesh(side, mountType = "rubber") {
  const grp = new THREE.Group();
  const spec = MOUNT_SPECS[mountType] || MOUNT_SPECS.rubber;
  const brkMat = new THREE.MeshStandardMaterial({ color: "#475569", metalness: 0.82, roughness: 0.36 });
  brkMat.userData.rho_kg_m3 = 7850;
  const isoMat = new THREE.MeshStandardMaterial({ color: spec.color, metalness: mountType === "solid" ? 0.88 : 0.12, roughness: mountType === "solid" ? 0.24 : 0.8 });
  isoMat.userData.rho_kg_m3 = mountType === "solid" ? 2700 : 1250;

  const bot = new THREE.Mesh(new THREE.BoxGeometry(52, 6, 42), brkMat); bot.position.y = 3; grp.add(bot);
  const iso = new THREE.Mesh(new THREE.CylinderGeometry(18, 20, 18, 16), isoMat); iso.position.y = 15; grp.add(iso);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(46, 30, 26), brkMat); arm.position.set(0, 24, -side * 12); grp.add(arm);

  const boltGrp = new THREE.Group();
  const bMat = new THREE.MeshStandardMaterial({ color: "#f59e0b", metalness: 0.88, roughness: 0.25 });
  [-14, 14].forEach(bx => {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 18, 6), bMat);
    b.rotation.x = Math.PI / 2; b.position.set(bx, 24, -side * 22); boltGrp.add(b);
  });
  grp.add(boltGrp);
  grp.userData.boltGrp = boltGrp;
  return grp;
}

/** Lightweight Physics-Only Proxy Badge for Reserved Phase 2+ Module Lanes */
export function buildLaneProxyMesh(spec) {
  const grp = new THREE.Group();
  const wire = new THREE.Mesh(
    new THREE.OctahedronGeometry(16, 0),
    new THREE.MeshStandardMaterial({ color: "#a78bfa", emissive: "#7c3aed", emissiveIntensity: 0.35, wireframe: true })
  );
  wire.userData.__fx = true;
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(7, 12, 10),
    new THREE.MeshStandardMaterial({ color: "#a78bfa", metalness: 0.6, roughness: 0.3 })
  );
  core.userData.__fx = true;
  grp.add(wire, core);
  grp.name = `LaneProxy_${spec.type}`;
  return grp;
}
