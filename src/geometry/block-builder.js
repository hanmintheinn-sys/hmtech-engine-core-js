// src/geometry/block-builder.js — parametric block builder, sections 4A-4G (basis §4, verbatim).
// buildEngineBlockFoundation(cfgInput) -> buildState.
// Sections: 4A bank/cylinder coords (Option-A), 4B skirt/bulkheads/caps,
// 4C per-bank blocks/liners/jackets/deck/head bolts, 4D cam/balancer,
// 4E oil gallery, 4F hardpoint datums, 4G clearances + mass/CG/inertia.
// Coordinate: Option-A as in the basis (no mirror bake, no Twin rename).
// Hardpoints carry coordinate_standard (see COORDINATE_STANDARD).

import * as THREE from "three";
import { appState } from "../state.js";
import { sanitizeConfig } from "../config/sanitize.js";
import { METAL_MATERIALS } from "../materials/index.js";
import { COORDINATE_STANDARD } from "../config/coordinate.js";
import { DEG2RAD } from "../utils.js";
import { makeRoundedRectShape, makeTubeBetween, signedVolumeMm3 } from "./helpers.js";
import { addFlowStream } from "./flow-stream.js";
import { disposeObject, applyWireframe, applyEdges } from "../three/view-tools.js";

export function buildEngineBlockFoundation(cfgInput) {
  const cfg = sanitizeConfig(cfgInput);
  appState.activeConfig = cfg;
  const blockRoot = appState.blockRoot;
  const uiState = appState.uiState;
  let buildState = appState.buildState;

  // Clear previous build
  while (blockRoot.children.length) {
    const ch = blockRoot.children[0];
    blockRoot.remove(ch);
    disposeObject(ch);
  }

  const layerNames = ["casting", "liners", "caps", "bolts", "water", "oil", "flow", "hardpoints"];
  const layers = {};
  for (const ln of layerNames) {
    const g = new THREE.Group();
    g.name = `Layer_${ln}`;
    g.visible = uiState.layers[ln];
    blockRoot.add(g);
    layers[ln] = g;
  }

  const matSpec = METAL_MATERIALS[cfg.material];
  const isTransparentCasting = uiState.viewMode !== "solid";
  const castOpac = uiState.viewMode === "glass" ? 0.12 : (uiState.viewMode === "xray" ? uiState.castingOpacity : 1.0);

  const castMat = new THREE.MeshStandardMaterial({
    name: `Block_${matSpec.code}`,
    color: new THREE.Color(matSpec.color),
    metalness: matSpec.metalness,
    roughness: matSpec.roughness,
    transparent: isTransparentCasting,
    opacity: castOpac,
    depthWrite: !isTransparentCasting
  });
  castMat.userData.density = matSpec.density_g_cm3;

  const machDeckMat = new THREE.MeshStandardMaterial({
    name: `Machined_${matSpec.code}`,
    color: new THREE.Color(matSpec.color).lerp(new THREE.Color("#e2e8f0"), 0.42),
    metalness: Math.min(0.95, matSpec.metalness + 0.12),
    roughness: 0.22,
    transparent: isTransparentCasting,
    opacity: Math.min(1.0, castOpac + 0.18),
    depthWrite: !isTransparentCasting
  });
  machDeckMat.userData.density = matSpec.density_g_cm3;

  const linerMat = new THREE.MeshStandardMaterial({
    name: "Honed_Steel_Liner", color: "#cbd5e1", metalness: 0.92, roughness: 0.18
  });
  linerMat.userData.density = 7.85;

  const capMat = new THREE.MeshStandardMaterial({
    name: "Forged_Main_Cap", color: "#4b5563", metalness: 0.84, roughness: 0.36
  });
  capMat.userData.density = 7.85;

  const boltMat = new THREE.MeshStandardMaterial({
    name: "Grade12_9_Bolt", color: "#1e293b", metalness: 0.88, roughness: 0.24
  });
  boltMat.userData.density = 7.85;

  const bronzeMat = new THREE.MeshStandardMaterial({
    name: "Bronze_Bushing", color: "#c89b3c", metalness: 0.88, roughness: 0.28
  });
  bronzeMat.userData.density = 8.80;

  const brassMat = new THREE.MeshStandardMaterial({
    name: "Brass_CorePlug", color: "#d4a63a", metalness: 0.86, roughness: 0.30
  });
  brassMat.userData.density = 8.50;

  const waterMat = new THREE.MeshStandardMaterial({
    name: "Coolant_Jacket", color: "#38bdf8", emissive: "#0284c7", emissiveIntensity: 0.25,
    transparent: true, opacity: 0.36, roughness: 0.22, metalness: 0.05, depthWrite: false
  });

  const oilPipeMat = new THREE.MeshStandardMaterial({
    name: "Oil_Gallery", color: "#f59e0b", emissive: "#d97706", emissiveIntensity: 0.28,
    transparent: true, opacity: 0.42, roughness: 0.25, metalness: 0.10, depthWrite: false
  });

  buildState = {
    layers, oilStreams: [], waterStreams: [], linerMeshes: [], deckMeshes: [],
    jacketMeshes: [], castingMaterials: [castMat, machDeckMat],
    hardpoints: {}, clearances: [], massReport: null, mounts: []
  };
  appState.buildState = buildState; // publish early: addFlowStream reads appState.buildState

  /* ---- 4A. BANK & CYLINDER COORDINATE COMPUTATION (OPTION A) ---- */
  const isV = cfg.layout === "v_angle";
  const isBoxer = cfg.layout === "boxer";
  const isDualBank = isV || isBoxer;
  const cylPerBank = isDualBank ? Math.round(cfg.cylCount / 2) : cfg.cylCount;
  const halfBankRad = isDualBank ? (cfg.bankAngleDeg * 0.5) * DEG2RAD : 0;

  // Bank definitions: angle around X axis (in Option A: rotX(-a) tilts +Y toward -Z; rotX(+a) tilts +Y toward +Z)
  const banks = isDualBank
    ? [
        { id: "L", name: "Bank_L_NegZ", tiltX: -halfBankRad, xShift: +cfg.bankOffsetX * 0.5, zSign: -1 },
        { id: "R", name: "Bank_R_PosZ", tiltX: +halfBankRad, xShift: -cfg.bankOffsetX * 0.5, zSign: +1 }
      ]
    : [
        { id: "I", name: "Bank_Inline", tiltX: 0, xShift: 0, zSign: 0 }
      ];

  const bankLocalXs = [];
  const halfSpanCyl = ((cylPerBank - 1) * cfg.boreSpacing) / 2;
  for (let i = 0; i < cylPerBank; i++) bankLocalXs.push(i * cfg.boreSpacing - halfSpanCyl);

  const bankSpanX = (cylPerBank - 1) * cfg.boreSpacing + cfg.bore + (cfg.linerThick + cfg.jacketGap + cfg.wallThick) * 2 + 18;
  const totalBlockLenX = bankSpanX + Math.abs(cfg.bankOffsetX);
  const bankWidthZ = cfg.bore + (cfg.linerThick + cfg.jacketGap + cfg.wallThick) * 2;
  const crankcaseWidthZ = Math.max(
    bankWidthZ + (isDualBank ? 36 : 16),
    cfg.mainBore + 96,
    cfg.balancerMode !== "na" ? (Math.max(Math.abs(cfg.bal1Z), Math.abs(cfg.bal2Z)) * 2 + cfg.balBoreD + 28) : 0,
    cfg.inBlockCam === "enabled" ? (Math.abs(cfg.camZ) * 2 + cfg.camBoreD + 26) : 0
  );

  // Main bulkhead X coordinates (cylPerBank + 1 main bearings)
  const endMarginX = cylPerBank > 1 ? cfg.boreSpacing * 0.5 : (cfg.bore * 0.5 + 22);
  const mainXs = [bankLocalXs[0] - endMarginX - Math.abs(cfg.bankOffsetX) * 0.35];
  for (let i = 0; i < cylPerBank - 1; i++) mainXs.push((bankLocalXs[i] + bankLocalXs[i + 1]) * 0.5);
  mainXs.push(bankLocalXs[cylPerBank - 1] + endMarginX + Math.abs(cfg.bankOffsetX) * 0.35);

  const frontFaceX = totalBlockLenX * 0.5;
  const rearFaceX = -totalBlockLenX * 0.5;
  const boreR = cfg.bore * 0.5;
  const linerOutR = boreR + cfg.linerThick;
  const jacketOutR = linerOutR + cfg.jacketGap;
  const linerLen = Math.min(cfg.deckHeight - cfg.mainBore * 0.72 - 12, cfg.stroke * 1.48 + 30);
  const bankBaseY = Math.max(cfg.mainBore * 0.72 + 6, cfg.deckHeight - linerLen);
  const actualLinerLen = cfg.deckHeight - bankBaseY;
  const jacketH = actualLinerLen * (cfg.jacketDepthPct / 100);
  const jacketBotY = cfg.deckHeight - 10 - jacketH;

  const hp = {
    coordinate_standard: COORDINATE_STANDARD.id,
    engine_name: cfg.engine_name,
    crankshaft_axis: { origin_mm: [0, 0, 0], axis: [1, 0, 0], main_bore_mm: cfg.mainBore, main_journal_xs_mm: mainXs.map(v => Number(v.toFixed(2))) },
    cylinders: [],
    head_bolts_mm: [],
    in_block_cam: cfg.inBlockCam === "enabled" ? { status: "ACTIVE", center_yz_mm: [cfg.camY, cfg.camZ], bore_mm: cfg.camBoreD, axis: [1, 0, 0] } : { status: "NOT_APPLICABLE" },
    balancers: cfg.balancerMode === "na" ? { status: "NOT_APPLICABLE" } : {
      status: cfg.balancerMode.toUpperCase(),
      bore_mm: cfg.balBoreD,
      shafts_yz_mm: cfg.balancerMode === "single" ? [[cfg.bal1Y, cfg.bal1Z]] : [[cfg.bal1Y, cfg.bal1Z], [cfg.bal2Y, cfg.bal2Z]]
    },
    oil_ports_mm: {
      main_gallery_start_front: [Number(frontFaceX.toFixed(1)), cfg.oilMainY, cfg.oilMainZ],
      main_gallery_end_rear: [Number(rearFaceX.toFixed(1)), cfg.oilMainY, cfg.oilMainZ],
      filter_pad_center: [Number((totalBlockLenX * 0.14).toFixed(1)), Math.max(24, cfg.oilMainY - 12), Number((cfg.oilFilterSide * (crankcaseWidthZ * 0.5 + 8)).toFixed(1))]
    },
    water_ports_mm: {
      front_pump_inlet: [Number((frontFaceX + 10).toFixed(1)), Number((bankBaseY + actualLinerLen * 0.35).toFixed(1)), 0]
    },
    bellhousing_rear_x_mm: Number(rearFaceX.toFixed(1)),
    front_timing_x_mm: Number(frontFaceX.toFixed(1))
  };

  /* ---- 4B. CRANKCASE SKIRT, MAIN BULKHEADS, CAPS, PAN RAIL & BELLHOUSING ---- */
  const skirtWallT = Math.max(10, cfg.wallThick);
  const crankcaseTopY = isBoxer ? (cfg.mainBore * 0.85 + 22) : Math.max(bankBaseY + 6, cfg.mainBore * 0.85 + 18);
  const skirtH = crankcaseTopY + cfg.skirtDepth;

  // Side skirt walls (±Z) + Pan Rail Flanges + Side Stiffening Ribs
  [-1, 1].forEach((side, idx) => {
    const zWall = side * (crankcaseWidthZ * 0.5 - skirtWallT * 0.5);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(totalBlockLenX, skirtH, skirtWallT), castMat);
    wall.position.set(0, crankcaseTopY - skirtH * 0.5, zWall);
    wall.name = idx === 0 ? "Crankcase_Skirt_Intake_NegZ" : "Crankcase_Skirt_Exhaust_PosZ";
    layers.casting.add(wall);

    // Lower machined oil pan rail flange
    const rail = new THREE.Mesh(new THREE.BoxGeometry(totalBlockLenX + 14, 11, 24), machDeckMat);
    rail.position.set(0, -cfg.skirtDepth + 5.5, side * (crankcaseWidthZ * 0.5 - 3));
    rail.name = `OilPan_MountRail_${idx + 1}`;
    layers.casting.add(rail);

    // Pan rail bolt bosses along X
    const panBoltCount = Math.max(4, cylPerBank * 2 + 2);
    for (let b = 0; b < panBoltCount; b++) {
      const bx = rearFaceX + 12 + (b / (panBoltCount - 1)) * (totalBlockLenX - 24);
      const boss = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 6.2, 13, 10), castMat);
      boss.position.set(bx, -cfg.skirtDepth + 6.5, side * (crankcaseWidthZ * 0.5 + 3));
      boss.name = `PanBoltBoss_${idx + 1}_${b + 1}`;
      layers.casting.add(boss);
    }

    // Engine Mount Triangular 3-Bolt Pad on each side + its 3 bolts.
    // The pad is bolted to the chassis rail through the pad face (Z).
    const mntX = totalBlockLenX * 0.05, mntY = Math.max(15, crankcaseTopY * 0.45);
    const mntZ = side * (crankcaseWidthZ * 0.5 + 4);
    const mntPad = new THREE.Mesh(new THREE.BoxGeometry(62, 46, 12), machDeckMat);
    mntPad.position.set(mntX, mntY, mntZ);
    mntPad.name = `EngineMount_Boss_${idx === 0 ? "NegZ" : "PosZ"}`;
    layers.casting.add(mntPad);
    buildState.mounts.push({ name: mntPad.name, pos: [mntX, mntY, mntZ] });
    [[-18, 12], [18, 12], [0, -14]].forEach(([dx, dy], bi) => {
      const bn = `${idx === 0 ? "NegZ" : "PosZ"}_${bi + 1}`;
      const shank = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 4.8, 16, 10), boltMat);
      shank.rotation.x = Math.PI / 2;
      shank.position.set(mntX + dx, mntY + dy, mntZ);
      shank.name = `EngineMount_Bolt_${bn}`;
      layers.bolts.add(shank);
      const head = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.2, 7.5, 6), boltMat);
      head.rotation.x = Math.PI / 2;
      head.position.set(mntX + dx, mntY + dy, mntZ + side * 9.75);
      head.name = `EngineMount_BoltHead_${bn}`;
      layers.bolts.add(head);
    });
  });

  // End walls (+X Front Timing & -X Rear Bellhousing)
  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(12, skirtH, crankcaseWidthZ), machDeckMat);
  frontPlate.position.set(frontFaceX - 6, crankcaseTopY - skirtH * 0.5, 0);
  frontPlate.name = "Front_Timing_Face_PosX";
  layers.casting.add(frontPlate);

  // Rear Bellhousing Flange (-X) with Crank Bore, Alignment Dowels & 6 Perimeter Bolts
  const bellW = crankcaseWidthZ + 52;
  const bellH = Math.max(skirtH + 45, cfg.deckHeight * 0.78);
  const bellSh = makeRoundedRectShape(bellW, bellH, 26);
  const crankRearH = new THREE.Path();
  crankRearH.absarc(0, -bellH * 0.14, cfg.mainBore * 0.62, 0, Math.PI * 2, true);
  bellSh.holes.push(crankRearH);
  const bellGeo = new THREE.ExtrudeGeometry(bellSh, { depth: 15, bevelEnabled: true, bevelThickness: 1.0, bevelSize: 0.8, bevelSegments: 1, curveSegments: 16 });
  bellGeo.rotateY(Math.PI / 2);
  const bellMesh = new THREE.Mesh(bellGeo, castMat);
  bellMesh.position.set(rearFaceX - 15, bellH * 0.14, 0);
  bellMesh.name = "Rear_Bellhousing_Flange_NegX";
  layers.casting.add(bellMesh);

  [-1, 1].forEach((zs, di) => {
    const dow = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 16, 12), linerMat);
    dow.rotation.z = Math.PI / 2;
    dow.position.set(rearFaceX - 20, 14, zs * (crankcaseWidthZ * 0.5 + 14));
    dow.name = `Bellhousing_Dowel_${di + 1}`;
    layers.bolts.add(dow);
  });

  // Main Bearing Bulkhead Webs + Lower Forged Main Caps + 2/4/6-Bolt Fasteners
  const webThick = Math.min(22, Math.max(12, cfg.boreSpacing * 0.17));
  const rMain = cfg.mainBore * 0.5;
  const hwZ = crankcaseWidthZ * 0.5 - skirtWallT * 0.6;
  const webSh = new THREE.Shape();
  webSh.moveTo(-hwZ, 0);
  webSh.lineTo(-rMain, 0);
  webSh.absarc(0, 0, rMain, Math.PI, 0, true);
  webSh.lineTo(hwZ, 0);
  webSh.lineTo(hwZ, crankcaseTopY);
  webSh.lineTo(-hwZ, crankcaseTopY);
  webSh.closePath();

  // Cut In-Block Cam & Balancer bore tunnels cleanly inside bulkhead webs if they fall in web zone
  const cutCircleInWeb = (cy, cz, diam) => {
    if (cy > -2 && cy < crankcaseTopY - diam * 0.55 && Math.abs(cz) < hwZ - diam * 0.52) {
      const h = new THREE.Path();
      h.absarc(-cz, cy, diam * 0.5, 0, Math.PI * 2, true); // rotateY(PI/2) maps shape +X -> -Z
      webSh.holes.push(h);
    }
  };
  if (cfg.inBlockCam === "enabled") cutCircleInWeb(cfg.camY, cfg.camZ, cfg.camBoreD);
  if (cfg.balancerMode === "single" || cfg.balancerMode === "dual") cutCircleInWeb(cfg.bal1Y, cfg.bal1Z, cfg.balBoreD);
  if (cfg.balancerMode === "dual") cutCircleInWeb(cfg.bal2Y, cfg.bal2Z, cfg.balBoreD);

  const webGeo = new THREE.ExtrudeGeometry(webSh, { depth: webThick, bevelEnabled: false, curveSegments: 16 });
  webGeo.translate(0, 0, -webThick * 0.5);
  webGeo.rotateY(Math.PI / 2);

  // Lower Main Bearing Cap Shape
  const capHalfZ = Math.min(hwZ - 2, rMain + (cfg.mainBoltStyle === "2bolt" ? 26 : 44));
  const capDepthY = Math.min(cfg.skirtDepth - 8, rMain + 28);
  const capSh = new THREE.Shape();
  capSh.moveTo(-capHalfZ, -0.3);
  capSh.lineTo(-rMain, -0.3);
  capSh.absarc(0, 0, rMain, Math.PI, Math.PI * 2, false);
  capSh.lineTo(capHalfZ, -0.3);
  capSh.lineTo(capHalfZ, -capDepthY);
  capSh.lineTo(-capHalfZ, -capDepthY);
  capSh.closePath();
  const capGeo = new THREE.ExtrudeGeometry(capSh, { depth: webThick, bevelEnabled: true, bevelThickness: 0.6, bevelSize: 0.5, bevelSegments: 1, curveSegments: 16 });
  capGeo.translate(0, 0, -webThick * 0.5);
  capGeo.rotateY(Math.PI / 2);

  mainXs.forEach((mx, idx) => {
    const web = new THREE.Mesh(webGeo, castMat);
    web.position.set(mx, 0, 0);
    web.name = `Main_Bulkhead_${idx + 1}`;
    layers.casting.add(web);

    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.set(mx, 0, 0);
    cap.name = `Main_Bearing_Cap_${idx + 1}`;
    layers.caps.add(cap);

    // Main Cap Vertical Bolts (Inner pair + optional Outer splayed pair)
    const innerBoltZ = rMain + 12;
    const boltZs = cfg.mainBoltStyle === "2bolt" ? [-innerBoltZ, innerBoltZ] : [-innerBoltZ, innerBoltZ, -(rMain + 28), (rMain + 28)];
    boltZs.forEach((bz, bi) => {
      const bLen = capDepthY + 34;
      const shank = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 4.8, bLen, 10), boltMat);
      shank.position.set(mx, -capDepthY + bLen * 0.5 - 3, bz);
      shank.name = `MainCap_Bolt_${idx + 1}_${bi + 1}`;
      layers.bolts.add(shank);

      const head = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.2, 7.5, 6), boltMat);
      head.position.set(mx, -capDepthY - 4.5, bz);
      head.name = `MainCap_BoltHead_${idx + 1}_${bi + 1}`;
      layers.bolts.add(head);
    });

    // 6-Bolt Cross-Bolted Side Skirt Bolts
    if (cfg.mainBoltStyle === "6bolt_cross") {
      [-1, 1].forEach((side, ci) => {
        const xBolt = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, (crankcaseWidthZ * 0.5 - capHalfZ) + 26, 8), boltMat);
        xBolt.rotation.x = Math.PI / 2;
        xBolt.position.set(mx, -capDepthY * 0.52, side * (crankcaseWidthZ * 0.5 - 6));
        xBolt.name = `CrossBolt_${idx + 1}_${ci + 1}`;
        layers.bolts.add(xBolt);
      });
    }
  });

  /* ---- 4C. PER-BANK CYLINDER BLOCKS, LINERS, WATER JACKETS, DECK & HEAD BOLTS ---- */
  let cylGlobalIdx = 1;
  const bankWaterFeedPts = [];
  const bankHeadOilRiserPts = [];

  banks.forEach((bank) => {
    const bankGroup = new THREE.Group();
    bankGroup.rotation.x = bank.tiltX;
    bankGroup.name = bank.name;

    const bankCastGrp = new THREE.Group(); bankCastGrp.rotation.x = bank.tiltX; layers.casting.add(bankCastGrp);
    const bankLinerGrp = new THREE.Group(); bankLinerGrp.rotation.x = bank.tiltX; layers.liners.add(bankLinerGrp);
    const bankWaterGrp = new THREE.Group(); bankWaterGrp.rotation.x = bank.tiltX; layers.water.add(bankWaterGrp);
    const bankBoltGrp = new THREE.Group(); bankBoltGrp.rotation.x = bank.tiltX; layers.bolts.add(bankBoltGrp);

    // Outer bank casting wall (hollow shell enclosing water jacket cavity so internal water jacket is genuinely inside!)
    const outerRect = makeRoundedRectShape(bankSpanX, bankWidthZ, 12);
    const innerJacketRect = makeRoundedRectShape(bankSpanX - cfg.wallThick * 2, bankWidthZ - cfg.wallThick * 2, 7);
    outerRect.holes.push(innerJacketRect);
    const shellH = actualLinerLen - 10;
    const shellGeo = new THREE.ExtrudeGeometry(outerRect, { depth: shellH, bevelEnabled: true, bevelThickness: 0.9, bevelSize: 0.7, bevelSegments: 1, curveSegments: 16 });
    shellGeo.rotateX(-Math.PI / 2);
    const shellMesh = new THREE.Mesh(shellGeo, castMat);
    shellMesh.position.set(bank.xShift, bankBaseY, 0);
    shellMesh.name = `${bank.name}_Outer_WaterJacket_Wall`;
    bankCastGrp.add(shellMesh);

    // Lower cylinder support floor plate (seals bottom of water jacket around liners)
    const floorSh = makeRoundedRectShape(bankSpanX - 2, bankWidthZ - 2, 10);
    for (const lx of bankLocalXs) {
      const bh = new THREE.Path();
      bh.absarc(lx, 0, boreR, 0, Math.PI * 2, true);
      floorSh.holes.push(bh);
    }
    const floorGeo = new THREE.ExtrudeGeometry(floorSh, { depth: Math.max(8, jacketBotY - bankBaseY), bevelEnabled: false, curveSegments: 18 });
    floorGeo.rotateX(-Math.PI / 2);
    const floorMesh = new THREE.Mesh(floorGeo, castMat);
    floorMesh.position.set(bank.xShift, bankBaseY, 0);
    floorMesh.name = `${bank.name}_Jacket_Floor`;
    bankCastGrp.add(floorMesh);

    // Top Machined Cylinder Deck Plate (Closed / Semi-Closed / Open Deck)
    const deckThick = 11.0;
    const deckSh = makeRoundedRectShape(bankSpanX, bankWidthZ, 10);
    for (const lx of bankLocalXs) {
      const boreH = new THREE.Path();
      boreH.absarc(lx, 0, cfg.deckStyle === "open_deck" ? jacketOutR : boreR, 0, Math.PI * 2, true);
      deckSh.holes.push(boreH);

      if (cfg.deckStyle === "closed_deck") {
        // Precision circular coolant transfer ports around each bore
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
          const pr = linerOutR + cfg.jacketGap * 0.5;
          const ch = new THREE.Path();
          ch.absarc(lx + Math.cos(a) * pr, Math.sin(a) * pr, Math.min(4.2, cfg.jacketGap * 0.36), 0, Math.PI * 2, true);
          deckSh.holes.push(ch);
        }
      } else if (cfg.deckStyle === "semi_closed") {
        // 4 large kidney-style coolant transfer windows around each bore
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
          const pr = linerOutR + cfg.jacketGap * 0.52;
          const ch = new THREE.Path();
          ch.absarc(lx + Math.cos(a) * pr, Math.sin(a) * pr, Math.min(6.0, cfg.jacketGap * 0.45), 0, Math.PI * 2, true);
          deckSh.holes.push(ch);
        }
      }
    }
    const deckGeo = new THREE.ExtrudeGeometry(deckSh, { depth: deckThick, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.4, bevelSegments: 1, curveSegments: 20 });
    deckGeo.rotateX(-Math.PI / 2);
    const deckMesh = new THREE.Mesh(deckGeo, machDeckMat);
    deckMesh.position.set(bank.xShift, cfg.deckHeight - deckThick, 0);
    deckMesh.name = `${bank.name}_Machined_Deck_${cfg.deckStyle}`;
    bankCastGrp.add(deckMesh);
    buildState.deckMeshes.push(deckMesh);

    // Per-Cylinder Liner, Annular 3D Water Jacket, Freeze Plugs & Head Bolts
    const bankJacketCenterPtsWorld = [];
    const rotMat = new THREE.Matrix4().makeRotationX(bank.tiltX);

    bankLocalXs.forEach((lx, ci) => {
      const cx = lx + bank.xShift;
      const deckCenterW = new THREE.Vector3(cx, cfg.deckHeight, 0).applyMatrix4(rotMat);
      const boreAxisW = new THREE.Vector3(0, 1, 0).applyMatrix4(rotMat).normalize();

      hp.cylinders.push({
        cylinder_index: cylGlobalIdx++,
        bank: bank.id,
        deck_center_mm: [Number(deckCenterW.x.toFixed(2)), Number(deckCenterW.y.toFixed(2)), Number(deckCenterW.z.toFixed(2))],
        bore_axis: [Number(boreAxisW.x.toFixed(4)), Number(boreAxisW.y.toFixed(4)), Number(boreAxisW.z.toFixed(4))],
        bore_mm: cfg.bore,
        stroke_mm: cfg.stroke
      });

      // Thick-walled Hollow Honed Cylinder Liner / Sleeve
      const lSh = new THREE.Shape();
      lSh.absarc(0, 0, linerOutR, 0, Math.PI * 2, false);
      const lHole = new THREE.Path();
      lHole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
      lSh.holes.push(lHole);
      const lGeo = new THREE.ExtrudeGeometry(lSh, { depth: actualLinerLen, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.4, bevelSegments: 1, curveSegments: 26 });
      lGeo.rotateX(-Math.PI / 2);
      const lMatClone = linerMat.clone();
      lMatClone.userData.density = 7.85;
      const linerMesh = new THREE.Mesh(lGeo, lMatClone);
      linerMesh.position.set(cx, bankBaseY, 0);
      linerMesh.name = `${bank.name}_Cylinder_Liner_${ci + 1}`;
      bankLinerGrp.add(linerMesh);
      buildState.linerMeshes.push(linerMesh);

      // Annular 3D Water Jacket Volume wrapping around each liner
      const wSh = new THREE.Shape();
      wSh.absarc(0, 0, jacketOutR - 0.5, 0, Math.PI * 2, false);
      const wHole = new THREE.Path();
      wHole.absarc(0, 0, linerOutR + 0.4, 0, Math.PI * 2, true);
      wSh.holes.push(wHole);
      const wGeo = new THREE.ExtrudeGeometry(wSh, { depth: jacketH, bevelEnabled: false, curveSegments: 22 });
      wGeo.rotateX(-Math.PI / 2);
      const jMat = waterMat.clone();
      const jacketMesh = new THREE.Mesh(wGeo, jMat);
      jacketMesh.position.set(cx, jacketBotY, 0);
      jacketMesh.name = `${bank.name}_WaterJacket_C${ci + 1}`;
      bankWaterGrp.add(jacketMesh);
      buildState.jacketMeshes.push(jacketMesh);

      // World-space helical coolant flow stream wrapping around this cylinder liner!
      const spiralPts = [];
      const midR = linerOutR + cfg.jacketGap * 0.5;
      for (let s = 0; s <= 12; s++) {
        const t = s / 12;
        const ang = t * Math.PI * 2.0 + ci * 0.8;
        const lp = new THREE.Vector3(cx + Math.cos(ang) * midR, jacketBotY + 4 + t * (jacketH - 8), Math.sin(ang) * midR);
        spiralPts.push(lp.applyMatrix4(rotMat));
      }
      addFlowStream(buildState.waterStreams, layers.water, spiralPts, Math.min(3.0, cfg.jacketGap * 0.28), 0x38bdf8, 12, "water", `${bank.id}_JacketSpiral_C${ci + 1}`);
      bankJacketCenterPtsWorld.push(new THREE.Vector3(cx, jacketBotY + jacketH * 0.35, 0).applyMatrix4(rotMat));

      // Brass Core / Freeze Plugs on exposed outer bank wall(s)
      const plugSides = isDualBank ? [bank.zSign] : [-1, 1];
      plugSides.forEach((ps, pi) => {
        const plug = new THREE.Mesh(new THREE.CylinderGeometry(cfg.freezePlugD * 0.5, cfg.freezePlugD * 0.46, 5.5, 18), brassMat);
        plug.rotation.x = Math.PI / 2;
        plug.position.set(cx, jacketBotY + jacketH * 0.52, ps * (bankWidthZ * 0.5 + 0.5));
        plug.name = `${bank.name}_FreezePlug_C${ci + 1}_${pi + 1}`;
        bankCastGrp.add(plug);
      });

      // Head Bolts / Studs around every cylinder bore (4-bolt or 6-bolt pattern)
      const hbX = cfg.boreSpacing * 0.49;
      const hbZ = Math.min(bankWidthZ * 0.5 - 8.5, jacketOutR + 5.5);
      const boltPattern = cfg.headBoltsPerCyl === 6
        ? [[-hbX, -hbZ], [0, -hbZ], [hbX, -hbZ], [-hbX, hbZ], [0, hbZ], [hbX, hbZ]]
        : [[-hbX, -hbZ], [hbX, -hbZ], [-hbX, hbZ], [hbX, hbZ]];

      boltPattern.forEach(([bxOff, bzOff], bi) => {
        const bx = cx + bxOff;
        // Deduplicate shared inter-bore bolts by rounding key
        const key = `${bank.id}_${Math.round(bx)}_${Math.round(bzOff)}`;
        if (bankBoltGrp.userData[key]) return;
        bankBoltGrp.userData[key] = true;

        const studLen = Math.min(54, actualLinerLen * 0.45);
        const stud = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.2, studLen, 10), boltMat);
        stud.position.set(bx, cfg.deckHeight - studLen * 0.38, bzOff);
        stud.name = `${bank.name}_HeadBolt_${ci + 1}_${bi + 1}`;
        bankBoltGrp.add(stud);

        const washer = new THREE.Mesh(new THREE.CylinderGeometry(9.2, 9.2, 2.5, 12), linerMat);
        washer.position.set(bx, cfg.deckHeight + 1.25, bzOff);
        bankBoltGrp.add(washer);

        const hex = new THREE.Mesh(new THREE.CylinderGeometry(8.0, 8.0, 8.5, 6), boltMat);
        hex.position.set(bx, cfg.deckHeight + 6.5, bzOff);
        bankBoltGrp.add(hex);

        const wPt = new THREE.Vector3(bx, cfg.deckHeight, bzOff).applyMatrix4(rotMat);
        hp.head_bolts_mm.push([Number(wPt.x.toFixed(1)), Number(wPt.y.toFixed(1)), Number(wPt.z.toFixed(1))]);
      });

      // Piston Cooling Oil Squirter Jet (Banjo + Aimed Nozzle under each bore)
      if (cfg.oilSquirters) {
        const sqBaseLocal = new THREE.Vector3(cx, bankBaseY - 4, cfg.oilFilterSide * (boreR * 0.72));
        const sqTipLocal = new THREE.Vector3(cx, bankBaseY + actualLinerLen * 0.45, 0);
        const sqBaseW = sqBaseLocal.clone().applyMatrix4(rotMat);
        const sqTipW = sqTipLocal.clone().applyMatrix4(rotMat);

        const banjo = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.2, 7, 10), brassMat);
        banjo.position.copy(sqBaseW);
        banjo.name = `OilSquirter_Banjo_${bank.id}${ci + 1}`;
        layers.oil.add(banjo);

        const nozzle = makeTubeBetween(sqBaseW, sqBaseW.clone().lerp(sqTipW, 0.25), 2.1, linerMat, `OilSquirter_Nozzle_${bank.id}${ci + 1}`, 8);
        if (nozzle) layers.oil.add(nozzle);

        // Animated oil jet spray stream shooting up into the cylinder bore!
        addFlowStream(buildState.oilStreams, layers.oil, [sqBaseW, sqTipW], 1.6, 0xfbbf24, 6, "oil", `SquirterJet_${bank.id}${ci + 1}`);
      }
    });

    // Bank longitudinal water distribution rail from Front (+X) Water Pump Inlet
    const wInletW = new THREE.Vector3(...hp.water_ports_mm.front_pump_inlet);
    const bankWaterEntry = new THREE.Vector3(frontFaceX - 10, jacketBotY + jacketH * 0.35, 0).applyMatrix4(rotMat);
    const bankWaterRear = new THREE.Vector3(rearFaceX + 18, jacketBotY + jacketH * 0.35, 0).applyMatrix4(rotMat);
    addFlowStream(buildState.waterStreams, layers.water, [wInletW, bankWaterEntry, ...bankJacketCenterPtsWorld.slice().reverse(), bankWaterRear], Math.min(6.5, cfg.waterInletD * 0.20), 0x38bdf8, 22, "water", `${bank.id}_CoolantBus`);
    bankWaterFeedPts.push(bankWaterEntry);

    // Bank Cylinder Head Oil Feed Riser (from Main Oil Gallery up to Deck)
    const riserTopW = new THREE.Vector3(rearFaceX + 26, cfg.deckHeight + 2, -bankWidthZ * 0.36).applyMatrix4(rotMat);
    bankHeadOilRiserPts.push(riserTopW);
  });

  // Front +X Water Pump Transfer Volute Flange
  const wpPos = new THREE.Vector3(...hp.water_ports_mm.front_pump_inlet);
  const wpFlange = new THREE.Mesh(new THREE.CylinderGeometry(cfg.waterInletD * 0.72, cfg.waterInletD * 0.78, 14, 20), machDeckMat);
  wpFlange.rotation.z = Math.PI / 2;
  wpFlange.position.copy(wpPos);
  wpFlange.name = "WaterPump_Inlet_Boss_PosX";
  layers.casting.add(wpFlange);

  /* ---- 4D. OPTIONAL IN-BLOCK CAMSHAFT & BALANCER SHAFTS ---- */
  const auxBearingFeedTargets = [];

  if (cfg.inBlockCam === "enabled") {
    // Longitudinal Camshaft Bearing Tunnel & Bronze Cam Shells at every Bulkhead
    const camTunnelMat = castMat;
    const camOutR = cfg.camBoreD * 0.5 + 8.5;
    const camInR = cfg.camBoreD * 0.5;
    const cSh = new THREE.Shape();
    cSh.absarc(0, 0, camOutR, 0, Math.PI * 2, false);
    const cHole = new THREE.Path();
    cHole.absarc(0, 0, camInR, 0, Math.PI * 2, true);
    cSh.holes.push(cHole);
    const cGeo = new THREE.ExtrudeGeometry(cSh, { depth: webThick + 6, bevelEnabled: false, curveSegments: 20 });
    cGeo.translate(0, 0, -(webThick + 6) * 0.5);
    cGeo.rotateY(Math.PI / 2);

    const bushSh = new THREE.Shape();
    bushSh.absarc(0, 0, camInR, 0, Math.PI * 2, false);
    const bHole = new THREE.Path();
    bHole.absarc(0, 0, camInR - 2.2, 0, Math.PI * 2, true);
    bushSh.holes.push(bHole);
    const bushGeo = new THREE.ExtrudeGeometry(bushSh, { depth: webThick + 2, bevelEnabled: false, curveSegments: 20 });
    bushGeo.translate(0, 0, -(webThick + 2) * 0.5);
    bushGeo.rotateY(Math.PI / 2);

    mainXs.forEach((mx, i) => {
      const boss = new THREE.Mesh(cGeo, camTunnelMat);
      boss.position.set(mx, cfg.camY, cfg.camZ);
      boss.name = `InBlockCam_Boss_${i + 1}`;
      layers.casting.add(boss);

      const bush = new THREE.Mesh(bushGeo, bronzeMat);
      bush.position.set(mx, cfg.camY, cfg.camZ);
      bush.name = `InBlockCam_Bearing_${i + 1}`;
      layers.liners.add(bush);

      auxBearingFeedTargets.push({ pos: new THREE.Vector3(mx, cfg.camY, cfg.camZ), name: `CamOilFeed_${i + 1}` });
    });

    // Rear Cam Welch Core Plug (-X)
    const camPlug = new THREE.Mesh(new THREE.CylinderGeometry(camInR + 1, camInR + 1, 4, 18), brassMat);
    camPlug.rotation.z = Math.PI / 2;
    camPlug.position.set(rearFaceX - 16, cfg.camY, cfg.camZ);
    camPlug.name = "InBlockCam_Rear_WelchPlug";
    layers.casting.add(camPlug);

    // Lifter / Tappet Guide Bosses rising toward cylinder bank(s)
    if (cfg.camLifterBosses) {
      bankLocalXs.forEach((lx, ci) => {
        [-14, 14].forEach((dx, li) => {
          const boss = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 10.5, 42, 12), castMat);
          boss.position.set(lx + dx, cfg.camY + camOutR + 18, cfg.camZ);
          boss.name = `LifterBoss_C${ci + 1}_${li + 1}`;
          layers.casting.add(boss);
        });
      });
    }
  }

  if (cfg.balancerMode === "single" || cfg.balancerMode === "dual") {
    const balList = cfg.balancerMode === "single"
      ? [{ id: 1, y: cfg.bal1Y, z: cfg.bal1Z }]
      : [{ id: 1, y: cfg.bal1Y, z: cfg.bal1Z }, { id: 2, y: cfg.bal2Y, z: cfg.bal2Z }];

    const bOutR = cfg.balBoreD * 0.5 + 7.5;
    const bInR = cfg.balBoreD * 0.5;
    const tSh = new THREE.Shape();
    tSh.absarc(0, 0, bOutR, 0, Math.PI * 2, false);
    const tHole = new THREE.Path();
    tHole.absarc(0, 0, bInR, 0, Math.PI * 2, true);
    tSh.holes.push(tHole);
    const tGeo = new THREE.ExtrudeGeometry(tSh, { depth: totalBlockLenX - 10, bevelEnabled: false, curveSegments: 18 });
    tGeo.translate(0, 0, -(totalBlockLenX - 10) * 0.5);
    tGeo.rotateY(Math.PI / 2);

    const bbSh = new THREE.Shape();
    bbSh.absarc(0, 0, bInR, 0, Math.PI * 2, false);
    const bbHole = new THREE.Path();
    bbHole.absarc(0, 0, bInR - 2.0, 0, Math.PI * 2, true);
    bbSh.holes.push(bbHole);
    const bbGeo = new THREE.ExtrudeGeometry(bbSh, { depth: webThick, bevelEnabled: false, curveSegments: 18 });
    bbGeo.translate(0, 0, -webThick * 0.5);
    bbGeo.rotateY(Math.PI / 2);

    balList.forEach(bal => {
      const tunnel = new THREE.Mesh(tGeo, castMat);
      tunnel.position.set(0, bal.y, bal.z);
      tunnel.name = `Balancer_${bal.id}_Tunnel`;
      layers.casting.add(tunnel);

      // Front, Mid & Rear Balancer Bearings + Oil Feed Drillings
      const bXs = [mainXs[0], mainXs[Math.floor(mainXs.length / 2)], mainXs[mainXs.length - 1]];
      bXs.forEach((bx, bi) => {
        const bush = new THREE.Mesh(bbGeo, bronzeMat);
        bush.position.set(bx, bal.y, bal.z);
        bush.name = `Balancer_${bal.id}_Bearing_${bi + 1}`;
        layers.liners.add(bush);
        auxBearingFeedTargets.push({ pos: new THREE.Vector3(bx, bal.y, bal.z), name: `Bal${bal.id}_OilFeed_${bi + 1}` });
      });
    });
  }

  /* ---- 4E. REAL 3D OIL GALLERY NETWORK & VISIBLE INTERNAL PIPE FLOW ---- */
  const rOilMain = cfg.oilMainD * 0.5;
  const pOilFront = new THREE.Vector3(frontFaceX - 4, cfg.oilMainY, cfg.oilMainZ);
  const pOilRear = new THREE.Vector3(rearFaceX + 4, cfg.oilMainY, cfg.oilMainZ);

  // Front & Rear Oil Gallery Threaded Hex Plugs
  [frontFaceX + 2, rearFaceX - 17].forEach((px, pi) => {
    const plug = new THREE.Mesh(new THREE.CylinderGeometry(rOilMain + 2.5, rOilMain + 2.5, 7, 6), brassMat);
    plug.rotation.z = Math.PI / 2;
    plug.position.set(px, cfg.oilMainY, cfg.oilMainZ);
    plug.name = pi === 0 ? "OilGallery_FrontPlug_PosX" : "OilGallery_RearPlug_NegX";
    layers.bolts.add(plug);
  });

  // Oil Pump Supply Riser (+X front bottom -> Oil Filter Pad -> Main Oil Gallery)
  const pPumpOut = new THREE.Vector3(frontFaceX - 18, -cfg.skirtDepth * 0.55, cfg.oilMainZ * 0.5);
  const pFilterPad = new THREE.Vector3(...hp.oil_ports_mm.filter_pad_center);
  const pFilterBoss = new THREE.Mesh(new THREE.CylinderGeometry(36, 38, 12, 20), machDeckMat);
  pFilterBoss.rotation.x = Math.PI / 2;
  pFilterBoss.position.copy(pFilterPad);
  pFilterBoss.name = "OilFilter_MountPad";
  layers.casting.add(pFilterBoss);

  const pGalleryFilterJoin = new THREE.Vector3(pFilterPad.x, cfg.oilMainY, cfg.oilMainZ);
  addFlowStream(buildState.oilStreams, layers.oil, [pPumpOut, new THREE.Vector3(pPumpOut.x, pFilterPad.y, pFilterPad.z * 0.7), pFilterPad], rOilMain * 0.85, 0xf59e0b, 14, "oil", "OilPump_To_Filter");
  addFlowStream(buildState.oilStreams, layers.oil, [pFilterPad, pGalleryFilterJoin, pOilRear], rOilMain, 0xf59e0b, 26, "oil", "Main_Oil_Gallery_Rear");
  addFlowStream(buildState.oilStreams, layers.oil, [pGalleryFilterJoin, pOilFront], rOilMain, 0xf59e0b, 14, "oil", "Main_Oil_Gallery_Front");

  // Transverse Oil Feed Drillings to EVERY Main Bearing Saddle
  mainXs.forEach((mx, idx) => {
    const pFrom = new THREE.Vector3(mx, cfg.oilMainY, cfg.oilMainZ);
    const pTo = new THREE.Vector3(mx, rMain + 1.5, 0);
    addFlowStream(buildState.oilStreams, layers.oil, [pFrom, pTo], Math.max(2.6, rOilMain * 0.52), 0xfbbf24, 7, "oil", `MainBearing_OilFeed_${idx + 1}`);
  });

  // Oil Feed Drillings to In-Block Cam & Balancer Bearings
  auxBearingFeedTargets.forEach((t) => {
    const pFrom = new THREE.Vector3(t.pos.x, cfg.oilMainY, cfg.oilMainZ);
    if (pFrom.distanceTo(t.pos) > 4) {
      addFlowStream(buildState.oilStreams, layers.oil, [pFrom, t.pos], Math.max(2.4, rOilMain * 0.45), 0xf59e0b, 6, "oil", t.name);
    }
  });

  // Vertical Oil Feed Risers to Cylinder Head Deck(s)
  bankHeadOilRiserPts.forEach((topPt, bi) => {
    const pFrom = new THREE.Vector3(topPt.x, cfg.oilMainY, cfg.oilMainZ);
    addFlowStream(buildState.oilStreams, layers.oil, [pFrom, topPt], Math.max(3.0, rOilMain * 0.58), 0xf59e0b, 10, "oil", `Head_OilRiser_B${bi + 1}`);
  });

  /* ---- 4F. HARDPOINT DATUM MARKERS (OPTIONAL LAYER) ---- */
  const addDatumMarker = (pt, col, name) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(4.2, 10, 10), new THREE.MeshBasicMaterial({ color: col }));
    m.position.set(pt[0], pt[1], pt[2]);
    m.name = name;
    layers.hardpoints.add(m);
  };
  addDatumMarker([0, 0, 0], 0x22c55e, "Datum_CrankOrigin");
  hp.cylinders.forEach(c => addDatumMarker(c.deck_center_mm, 0x38bdf8, `Datum_Cyl${c.cylinder_index}`));
  addDatumMarker(hp.oil_ports_mm.filter_pad_center, 0xf59e0b, "Datum_OilFilter");
  addDatumMarker(hp.water_ports_mm.front_pump_inlet, 0x0ea5e9, "Datum_WaterInlet");

  /* ---- 4G. PACKAGING CLEARANCE CHECKS & VOLUMETRIC METAL MASS / CG / INERTIA ---- */
  const clearances = [];
  const crankSwingR = cfg.stroke * 0.5 + cfg.mainBore * 0.45 + 14;
  const skirtInnerHalfZ = crankcaseWidthZ * 0.5 - skirtWallT;
  clearances.push({
    ok: skirtInnerHalfZ - crankSwingR >= 2.0,
    title: "Crank Counterweight vs. Skirt Wall",
    detail: `Swing R=${crankSwingR.toFixed(1)} mm vs Inner Half-Z=${skirtInnerHalfZ.toFixed(1)} mm (Clearance ${(skirtInnerHalfZ - crankSwingR).toFixed(1)} mm)`
  });

  if (cfg.inBlockCam === "enabled") {
    const dCrank = Math.hypot(cfg.camY, cfg.camZ) - (crankSwingR + cfg.camBoreD * 0.5 + 8);
    clearances.push({
      ok: dCrank >= 2.0,
      title: "In-Block Cam vs. Crank Envelope",
      detail: `Cam (${cfg.camY}, ${cfg.camZ}) Ø${cfg.camBoreD} → Radial margin = ${dCrank.toFixed(1)} mm`
    });
  } else {
    clearances.push({ ok: true, title: "In-Block Camshaft", detail: "NOT_APPLICABLE (OHC/DOHC configuration)" });
  }

  if (cfg.balancerMode !== "na") {
    const dB1 = Math.hypot(cfg.bal1Y, cfg.bal1Z) - (crankSwingR + cfg.balBoreD * 0.5 + 6);
    clearances.push({
      ok: dB1 >= 2.0,
      title: "Balancer #1 vs. Crank Envelope",
      detail: `Bal1 (${cfg.bal1Y}, ${cfg.bal1Z}) Ø${cfg.balBoreD} → Margin = ${dB1.toFixed(1)} mm`
    });
    if (cfg.balancerMode === "dual") {
      const dB2 = Math.hypot(cfg.bal2Y, cfg.bal2Z) - (crankSwingR + cfg.balBoreD * 0.5 + 6);
      clearances.push({
        ok: dB2 >= 2.0,
        title: "Balancer #2 vs. Crank Envelope",
        detail: `Bal2 (${cfg.bal2Y}, ${cfg.bal2Z}) Ø${cfg.balBoreD} → Margin = ${dB2.toFixed(1)} mm`
      });
    }
  } else {
    clearances.push({ ok: true, title: "Balancer Shafts", detail: "NOT_APPLICABLE" });
  }
  buildState.clearances = clearances;

  // Exact Volumetric Mass, CG & Moment of Inertia Tensor
  blockRoot.updateMatrixWorld(true);
  const breakdown = { casting_g: 0, liners_g: 0, caps_g: 0, bolts_g: 0 };
  let totalMassG = 0;
  const cgAcc = new THREE.Vector3();
  let Ixx = 0, Iyy = 0, Izz = 0;

  const accumulateLayer = (grp, bucketKey, defaultDens) => {
    grp.traverse(c => {
      if (!c.isMesh || c.userData.__edge || !c.geometry) return;
      const volMm3 = Math.abs(signedVolumeMm3(c.geometry));
      const dens = c.material?.userData?.density || defaultDens;
      const massG = (volMm3 / 1000.0) * dens;
      if (!Number.isFinite(massG) || massG <= 0) return;

      breakdown[bucketKey] += massG;
      totalMassG += massG;

      const box = new THREE.Box3().setFromObject(c);
      const ctr = box.getCenter(new THREE.Vector3());
      const sz = box.getSize(new THREE.Vector3());
      cgAcc.addScaledVector(ctr, massG);

      // Parallel-axis approximation in kg*m^2
      const mKg = massG * 0.001;
      const sx = sz.x * 0.001, sy = sz.y * 0.001, szz = sz.z * 0.001;
      const cx = ctr.x * 0.001, cy = ctr.y * 0.001, cz = ctr.z * 0.001;
      Ixx += mKg * ((sy * sy + szz * szz) / 12 + cy * cy + cz * cz);
      Iyy += mKg * ((sx * sx + szz * szz) / 12 + cx * cx + cz * cz);
      Izz += mKg * ((sx * sx + sy * sy) / 12 + cx * cx + cy * cy);
    });
  };

  accumulateLayer(layers.casting, "casting_g", matSpec.density_g_cm3);
  accumulateLayer(layers.liners, "liners_g", 7.85);
  accumulateLayer(layers.caps, "caps_g", 7.85);
  accumulateLayer(layers.bolts, "bolts_g", 7.85);

  const cgMm = totalMassG > 0 ? cgAcc.divideScalar(totalMassG) : new THREE.Vector3();
  // Shift Inertia to CG via parallel axis theorem
  const totKg = totalMassG * 0.001;
  const cgx = cgMm.x * 0.001, cgy = cgMm.y * 0.001, cgz = cgMm.z * 0.001;
  Ixx = Math.max(0.001, Ixx - totKg * (cgy * cgy + cgz * cgz));
  Iyy = Math.max(0.001, Iyy - totKg * (cgx * cgx + cgz * cgz));
  Izz = Math.max(0.001, Izz - totKg * (cgx * cgx + cgy * cgy));

  // Analytical Water Jacket & Oil Gallery Fluid Capacities
  const waterVolCm3 = (cfg.cylCount * Math.PI * (jacketOutR * jacketOutR - linerOutR * linerOutR) * jacketH * 0.86) / 1000.0;
  const waterVolL = waterVolCm3 / 1000.0;
  const oilGalleryLenMm = totalBlockLenX + mainXs.length * Math.hypot(cfg.oilMainY, cfg.oilMainZ) + auxBearingFeedTargets.length * 60 + 180;
  const oilVolMl = (Math.PI * rOilMain * rOilMain * oilGalleryLenMm) / 1000.0;
  const wetMassKg = totKg + waterVolL * 1.04 + (oilVolMl * 0.001) * 0.87;

  const dispL = (cfg.cylCount * Math.PI * boreR * boreR * cfg.stroke) / 1e6;

  buildState.massReport = {
    material: matSpec,
    displacement_L: Number(dispL.toFixed(3)),
    dry_mass_kg: Number(totKg.toFixed(2)),
    wet_mass_kg: Number(wetMassKg.toFixed(2)),
    breakdown_kg: {
      casting: Number((breakdown.casting_g / 1000).toFixed(2)),
      liners: Number((breakdown.liners_g / 1000).toFixed(2)),
      main_caps: Number((breakdown.caps_g / 1000).toFixed(2)),
      bolts_plugs: Number((breakdown.bolts_g / 1000).toFixed(2))
    },
    water_jacket_L: Number(waterVolL.toFixed(2)),
    oil_gallery_mL: Number(oilVolMl.toFixed(1)),
    cg_mm: [Number(cgMm.x.toFixed(1)), Number(cgMm.y.toFixed(1)), Number(cgMm.z.toFixed(1))],
    inertia_kg_m2: { Ixx: Number(Ixx.toFixed(4)), Iyy: Number(Iyy.toFixed(4)), Izz: Number(Izz.toFixed(4)) }
  };

  buildState.hardpoints = hp;

  if (uiState.wireframe) applyWireframe(blockRoot, true);
  if (uiState.edges) applyEdges(blockRoot, true);

  // NOTE (refactor): the basis called updateAllStaticReadouts() +
  // physicsCore.step(0.016) here. main.js rebuild() does that now, so the
  // builder stays a pure geometry pass (no UI / physics calls).
  appState.buildState = buildState;
  return buildState;
}

