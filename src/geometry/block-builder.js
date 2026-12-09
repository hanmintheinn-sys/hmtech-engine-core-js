// src/geometry/block-builder.js — parametric block builder, rewritten
// line-by-line vs Phase 1 buildBlockMeshAndMeta (Phase 1 file lines
// 1038-1423). Phase 1 layers: Casting / WaterJacket / OilGallery /
// PipeFlow / SocketGuides / DrilledHoles / DamageCracks. New vs the old
// builder: V/boxer banks, wet/dry liner (dry parent bore wall), side
// ribs, cfg.webThick webs, mount pads + mount sockets, bore/cap sockets
// with guide rings, drill-solver tables (cylCentersLocal, jacketZones,
// oilPipesMeta), pedestals via rebuildPedestals.
//
// PUBLIC RETURN SHAPE KEPT (src/main.js + src/builder/parts.js keep
// working): buildEngineBlockFoundation(cfgInput) -> buildState with
// { layers, oilStreams, waterStreams, linerMeshes, deckMeshes,
//   jacketMeshes, castingMaterials, hardpoints, clearances, massReport,
//   mounts }. NEW: buildState.blockMeta (Phase 1 meta: socket lists +
//   drill tables + nominalCrankY) and buildState.mountSockets /
//   capSockets / boreSockets (same arrays, top-level for convenience).
//
// What Phase 1's builder does NOT build (dropped vs the old builder,
// recorded not silently lost): liner meshes, main-cap meshes and head
// bolts are NOT part of the block — liners/caps are separate parts from
// src/geometry/part-generators.js (Part 3 seats them on bore/cap
// sockets); no oil squirters, no cam/balancer bearing bushes, no oil
// filter pad boss, no water-pump flange. Mass therefore counts the
// CASTING layer only (breakdown liners/caps/bolts = 0 until parts are
// seated — the registry in src/physics/world-state.js owns part masses).
// Freeze plugs use Phase 1's FIXED r15/r14 (cfg.freezePlugD is ignored
// by the Phase 1 builder — flagged for Part 2, not silently fixed here).
// Coordinate: Option-A as before (no mirror bake, no Twin rename).
// Hardpoints carry coordinate_standard (see COORDINATE_STANDARD).

import * as THREE from "three";
import { appState } from "../state.js";
import { sanitizeConfig } from "../config/sanitize.js";
import { METAL_MATERIALS } from "../materials/index.js";
import { COORDINATE_STANDARD } from "../config/coordinate.js";
import { DEG2RAD } from "../utils.js";
import { makeRoundedRectShape, signedVolumeMm3 } from "./helpers.js";
import { addFlowStream } from "./flow-stream.js";
import { rebuildPedestals } from "./pedestals.js";
import { buildDrilledHoleVisual } from "./part-generators.js";
import { worldState } from "../physics/world-state.js";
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

  // Phase 1 groups (names verbatim) + the 8 compat layers the UI toggles
  // (bindings.js wires vis_casting/liners/caps/bolts/water/oil/flow/
  // hardpoints). liners/caps/bolts stay EMPTY groups here: liners and
  // caps are separate parts in Phase 1, not block geometry.
  const layerNames = ["casting", "liners", "caps", "bolts", "water", "oil", "flow", "hardpoints"];
  const layers = {};
  for (const ln of layerNames) {
    const g = new THREE.Group();
    g.name = `Layer_${ln}`;
    g.visible = uiState.layers[ln];
    blockRoot.add(g);
    layers[ln] = g;
  }
  const sockGrp = new THREE.Group();
  sockGrp.name = "SocketGuides";
  sockGrp.visible = uiState.layers.sockets !== false;
  blockRoot.add(sockGrp);
  const holesGrp = new THREE.Group();
  holesGrp.name = "DrilledHoles";
  blockRoot.add(holesGrp);
  const crackGrp = new THREE.Group();
  crackGrp.name = "DamageCracks";
  blockRoot.add(crackGrp);
  layers.sockets = sockGrp;
  layers.drilledHoles = holesGrp;
  layers.damageCracks = crackGrp;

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
  castMat.userData.rho = matSpec.density_g_cm3;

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
  machDeckMat.userData.rho = matSpec.density_g_cm3;

  const brassMat = new THREE.MeshStandardMaterial({
    name: "Brass_CorePlug", color: "#d4a63a", metalness: 0.86, roughness: 0.30
  });
  brassMat.userData.density = 8.50;
  brassMat.userData.rho = 8.5;

  const waterMat = new THREE.MeshStandardMaterial({
    name: "Coolant_Jacket", color: "#38bdf8", emissive: "#0284c7", emissiveIntensity: 0.25,
    transparent: true, opacity: 0.34, roughness: 0.20, metalness: 0.05, depthWrite: false
  });

  buildState = {
    layers, oilStreams: [], waterStreams: [], linerMeshes: [], deckMeshes: [],
    jacketMeshes: [], castingMaterials: [castMat, machDeckMat],
    hardpoints: {}, clearances: [], massReport: null, mounts: [],
    blockMeta: null, mountSockets: [], capSockets: [], boreSockets: []
  };
  appState.buildState = buildState; // publish early: addFlowStream reads appState.buildState

  // Phase 1 addStream (line ~1024): tube into the pipe parent, particles
  // into the flow layer — our addFlowStream does exactly that.
  const addStream = (arr, parentPipe, pts, radius, colorHex, count, medium, name) =>
    addFlowStream(arr, parentPipe, pts, radius, colorHex, count, medium, name);

  /* ---- Phase 1 §4.1 BANK & CYLINDER COORDINATES ---- */
  const isDual = cfg.layout !== "inline";
  const cylPerBank = isDual ? Math.round(cfg.cylCount / 2) : cfg.cylCount;
  const halfBankRad = isDual ? ((cfg.layout === "boxer" ? 180 : cfg.bankAngleDeg) * 0.5) * DEG2RAD : 0;
  const banks = isDual
    ? [
        { id: "L", tiltX: -halfBankRad, xShift: +cfg.bankOffsetX * 0.5, zSign: -1 },
        { id: "R", tiltX: +halfBankRad, xShift: -cfg.bankOffsetX * 0.5, zSign: +1 }
      ]
    : [{ id: "I", tiltX: 0, xShift: 0, zSign: 0 }];

  const bankLocalXs = [];
  const halfSpan = ((cylPerBank - 1) * cfg.boreSpacing) / 2;
  for (let i = 0; i < cylPerBank; i++) bankLocalXs.push(i * cfg.boreSpacing - halfSpan);

  const boreR = cfg.bore * 0.5;
  const linerOutR = boreR + cfg.linerThick;
  const parentBoreWall = cfg.linerType === "dry_sleeve" ? 4.5 : 0; // dry sleeve has cast parent bore wall between sleeve & water
  const waterInnerR = linerOutR + parentBoreWall;
  const jacketOutR = waterInnerR + cfg.jacketGap;

  const bankSpanX = (cylPerBank - 1) * cfg.boreSpacing + jacketOutR * 2 + cfg.wallThick * 2 + 16;
  const totalLenX = bankSpanX + (isDual ? cfg.bankOffsetX : 0);
  const bankWidthZ = jacketOutR * 2 + cfg.wallThick * 2;
  const ccWidthZ = Math.max(
    bankWidthZ + (isDual ? 34 : 14),
    cfg.mainBore + 92,
    cfg.balancerMode !== "na" ? Math.max(Math.abs(cfg.bal1Z), Math.abs(cfg.bal2Z)) * 2 + cfg.balBoreD + 26 : 0,
    cfg.inBlockCam === "enabled" ? Math.abs(cfg.camZ) * 2 + cfg.camBoreD + 24 : 0
  );

  const endMargin = cylPerBank > 1 ? cfg.boreSpacing * 0.5 : (jacketOutR + 14);
  const mainXs = [bankLocalXs[0] - endMargin];
  for (let i = 0; i < cylPerBank - 1; i++) mainXs.push((bankLocalXs[i] + bankLocalXs[i + 1]) * 0.5);
  mainXs.push(bankLocalXs[cylPerBank - 1] + endMargin);

  const frontX = totalLenX * 0.5, rearX = -totalLenX * 0.5;
  const linerLen = Math.min(cfg.deckHeight - cfg.mainBore * 0.72 - 10, cfg.stroke * 1.45 + 32);
  const bankBaseY = Math.max(cfg.mainBore * 0.72 + 6, cfg.deckHeight - linerLen);
  const actualLinerLen = cfg.deckHeight - bankBaseY;
  const jacketH = actualLinerLen * (cfg.jacketDepthPct / 100);
  const jacketBotY = cfg.deckHeight - 10 - jacketH;
  const ccTopY = cfg.layout === "boxer" ? (cfg.mainBore * 0.85 + 22) : Math.max(bankBaseY + 6, cfg.mainBore * 0.85 + 18);
  const skirtH = ccTopY + cfg.skirtDepth;
  const rMain = cfg.mainBore * 0.5;

  const hp = {
    coordinate_standard: COORDINATE_STANDARD.id,
    engine_name: cfg.engine_name,
    crankshaft_axis: { origin_mm: [0, 0, 0], axis: [1, 0, 0], main_bore_mm: cfg.mainBore, main_journal_xs_mm: mainXs.map(v => Number(v.toFixed(2))) },
    cylinders: [],
    head_bolts_mm: [], // Phase 1 builds no head bolts — empty, not invented
    in_block_cam: cfg.inBlockCam === "enabled" ? { status: "ACTIVE", center_yz_mm: [cfg.camY, cfg.camZ], bore_mm: cfg.camBoreD, axis: [1, 0, 0] } : { status: "NOT_APPLICABLE" },
    balancers: cfg.balancerMode === "na" ? { status: "NOT_APPLICABLE" } : {
      status: cfg.balancerMode.toUpperCase(),
      bore_mm: cfg.balBoreD,
      shafts_yz_mm: cfg.balancerMode === "single" ? [[cfg.bal1Y, cfg.bal1Z]] : [[cfg.bal1Y, cfg.bal1Z], [cfg.bal2Y, cfg.bal2Z]]
    },
    oil_ports_mm: {
      main_gallery_start_front: [Number(frontX.toFixed(1)), cfg.oilMainY, cfg.oilMainZ],
      main_gallery_end_rear: [Number(rearX.toFixed(1)), cfg.oilMainY, cfg.oilMainZ]
    },
    water_ports_mm: {
      front_pump_inlet: [Number((frontX + 8).toFixed(1)), Number((bankBaseY + actualLinerLen * 0.35).toFixed(1)), 0]
    },
    bellhousing_rear_x_mm: Number(rearX.toFixed(1)),
    front_timing_x_mm: Number(frontX.toFixed(1))
  };

  /* ---- Phase 1 §1. CRANKCASE SIDE WALLS, PAN RAIL, RIBS & MOUNT PADS ---- */
  const mountSockets = [];
  [-1, 1].forEach((side, idx) => {
    const zWall = side * (ccWidthZ * 0.5 - cfg.wallThick * 0.5);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(totalLenX, skirtH, cfg.wallThick), castMat);
    wall.position.set(0, ccTopY - skirtH * 0.5, zWall);
    wall.castShadow = true; wall.receiveShadow = true;
    wall.userData.drillable = true;
    wall.name = idx === 0 ? "SkirtWall_NegZ" : "SkirtWall_PosZ";
    layers.casting.add(wall);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(totalLenX + 12, 10, 22), machDeckMat);
    rail.position.set(0, -cfg.skirtDepth + 5, side * (ccWidthZ * 0.5 - 3));
    rail.userData.drillable = true;
    rail.name = `OilPan_Rail_${idx + 1}`;
    layers.casting.add(rail);

    // Optional structural external ribs (Phase 1: 3 per side)
    if (cfg.sideRibs) {
      for (let r = 0; r < 3; r++) {
        const ry = -cfg.skirtDepth + 24 + r * (skirtH * 0.28);
        const rib = new THREE.Mesh(new THREE.BoxGeometry(totalLenX - 10, 4.5, 5.5), castMat);
        rib.position.set(0, ry, side * (ccWidthZ * 0.5 + 2.2));
        rib.name = `SideRib_${idx + 1}_${r + 1}`;
        layers.casting.add(rib);
      }
    }

    // Engine Mount Boss Pad (±Z side)
    const padY = 18;
    const padZ = side * (ccWidthZ * 0.5 + 4);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(58, 38, 10), machDeckMat);
    pad.position.set(0, padY, padZ);
    pad.userData.drillable = true;
    // Tagged with its seat id so the Part 3 connect tool can raycast it.
    pad.userData.socketId = side < 0 ? "mount_L" : "mount_R";
    pad.name = `MountPad_${side < 0 ? "L" : "R"}`;
    layers.casting.add(pad);

    mountSockets.push({
      id: side < 0 ? "mount_L" : "mount_R",
      side,
      localPos: new THREE.Vector3(0, padY - 19, side * (ccWidthZ * 0.5 + 22))
    });
  });
  buildState.mountSockets = mountSockets;
  buildState.mounts = mountSockets.map(s => ({
    name: `MountPad_${s.side < 0 ? "L" : "R"}`,
    pos: [s.localPos.x, s.localPos.y, s.localPos.z]
  }));

  // Front Timing Face (+X) & Rear Bellhousing Flange (-X)
  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(11, skirtH, ccWidthZ), machDeckMat);
  frontPlate.position.set(frontX - 5.5, ccTopY - skirtH * 0.5, 0);
  frontPlate.userData.drillable = true;
  frontPlate.name = "Front_Timing_Face_PosX";
  layers.casting.add(frontPlate);

  const bellW = ccWidthZ + 44, bellH = Math.max(skirtH + 34, cfg.deckHeight * 0.72);
  const bellSh = makeRoundedRectShape(bellW, bellH, 22);
  const cRearH = new THREE.Path();
  cRearH.absarc(0, -bellH * 0.14, rMain * 1.15, 0, Math.PI * 2, true);
  bellSh.holes.push(cRearH);
  const bellGeo = new THREE.ExtrudeGeometry(bellSh, { depth: 14, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.6, bevelSegments: 1, curveSegments: 16 });
  bellGeo.rotateY(Math.PI / 2);
  const bell = new THREE.Mesh(bellGeo, castMat);
  bell.position.set(rearX - 14, bellH * 0.14, 0);
  bell.userData.drillable = true;
  bell.name = "Rear_Bellhousing_Flange_NegX";
  layers.casting.add(bell);

  /* ---- Phase 1 §2. MAIN BULKHEAD WEBS + CAP SADDLES ---- */
  const hwZ = ccWidthZ * 0.5 - cfg.wallThick * 0.6;
  const webSh = new THREE.Shape();
  webSh.moveTo(-hwZ, 0); webSh.lineTo(-rMain, 0);
  webSh.absarc(0, 0, rMain, Math.PI, 0, true);
  webSh.lineTo(hwZ, 0); webSh.lineTo(hwZ, ccTopY); webSh.lineTo(-hwZ, ccTopY); webSh.closePath();

  const cutWebTunnel = (cy, cz, diam) => {
    if (cy > -2 && cy < ccTopY - diam * 0.55 && Math.abs(cz) < hwZ - diam * 0.52) {
      const h = new THREE.Path(); h.absarc(-cz, cy, diam * 0.5, 0, Math.PI * 2, true); webSh.holes.push(h);
    }
  };
  if (cfg.inBlockCam === "enabled") cutWebTunnel(cfg.camY, cfg.camZ, cfg.camBoreD);
  if (cfg.balancerMode !== "na") cutWebTunnel(cfg.bal1Y, cfg.bal1Z, cfg.balBoreD);
  if (cfg.balancerMode === "dual") cutWebTunnel(cfg.bal2Y, cfg.bal2Z, cfg.balBoreD);

  const webGeo = new THREE.ExtrudeGeometry(webSh, { depth: cfg.webThick, bevelEnabled: false, curveSegments: 16 });
  webGeo.translate(0, 0, -cfg.webThick * 0.5);
  webGeo.rotateY(Math.PI / 2);

  const capSockets = [];
  mainXs.forEach((mx, idx) => {
    const web = new THREE.Mesh(webGeo, castMat);
    web.position.set(mx, 0, 0);
    web.userData.drillable = true;
    web.name = `MainBulkhead_${idx + 1}`;
    layers.casting.add(web);

    capSockets.push({ id: `cap_${idx + 1}`, index: idx, localPos: new THREE.Vector3(mx, 0, 0) });

    // Visual socket guide ring on main saddle (tagged with its seat id
    // so the Part 3 connect tool can raycast it).
    const ring = new THREE.Mesh(new THREE.RingGeometry(rMain - 1.5, rMain + 1.5, 20), new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.45 }));
    ring.rotation.y = Math.PI / 2;
    ring.position.set(mx, 0, 0);
    ring.userData.__fx = true;
    ring.userData.socketId = `cap_${idx + 1}`;
    sockGrp.add(ring);
  });
  buildState.capSockets = capSockets;

  /* ---- Phase 1 §3. CYLINDER BANKS, DRY PARENT BORE, WATER JACKETS & DECK ---- */
  const boreSockets = [];
  const cylCentersLocal = []; // for drill solver
  const jacketZones = [];     // for drill solver
  const jacketMeshes = [];
  const deckMeshes = [];
  const oilPipesMeta = [];

  let cIdx = 1;
  banks.forEach((bank) => {
    const bCast = new THREE.Group(); bCast.rotation.x = bank.tiltX; layers.casting.add(bCast);
    const bWat = new THREE.Group(); bWat.rotation.x = bank.tiltX; layers.water.add(bWat);
    const rotM = new THREE.Matrix4().makeRotationX(bank.tiltX);

    // Outer hollow bank wall enclosing water jacket
    const oRect = makeRoundedRectShape(bankSpanX, bankWidthZ, 11);
    const iRect = makeRoundedRectShape(bankSpanX - cfg.wallThick * 2, bankWidthZ - cfg.wallThick * 2, 7);
    oRect.holes.push(iRect);
    const wallGeo = new THREE.ExtrudeGeometry(oRect, { depth: actualLinerLen - 10, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.6, bevelSegments: 1, curveSegments: 14 });
    wallGeo.rotateX(-Math.PI / 2);
    const wallMesh = new THREE.Mesh(wallGeo, castMat);
    wallMesh.position.set(bank.xShift, bankBaseY, 0);
    wallMesh.userData.drillable = true;
    wallMesh.name = `Bank_${bank.id}_OuterWall`;
    bCast.add(wallMesh);

    // Lower water jacket floor sealing plate
    const flSh = makeRoundedRectShape(bankSpanX - 2, bankWidthZ - 2, 9);
    bankLocalXs.forEach((lx) => {
      const h = new THREE.Path(); h.absarc(lx, 0, linerOutR + 0.5, 0, Math.PI * 2, true); flSh.holes.push(h);
    });
    const flGeo = new THREE.ExtrudeGeometry(flSh, { depth: Math.max(8, jacketBotY - bankBaseY), bevelEnabled: false, curveSegments: 18 });
    flGeo.rotateX(-Math.PI / 2);
    const flMesh = new THREE.Mesh(flGeo, castMat);
    flMesh.position.set(bank.xShift, bankBaseY, 0);
    flMesh.name = `Bank_${bank.id}_Jacket_Floor`;
    bCast.add(flMesh);

    // Top Machined Deck Plate (Closed / Semi-Closed / Open)
    const deckT = 10;
    const dSh = makeRoundedRectShape(bankSpanX, bankWidthZ, 9);
    bankLocalXs.forEach((lx) => {
      const bh = new THREE.Path();
      bh.absarc(lx, 0, cfg.deckStyle === "open_deck" ? jacketOutR : (linerOutR + 0.5), 0, Math.PI * 2, true);
      dSh.holes.push(bh);
      if (cfg.deckStyle !== "open_deck") {
        const cnt = cfg.deckStyle === "closed_deck" ? 6 : 4;
        const hr = cfg.deckStyle === "closed_deck" ? Math.min(3.8, cfg.jacketGap * 0.34) : Math.min(5.6, cfg.jacketGap * 0.44);
        for (let k = 0; k < cnt; k++) {
          const a = (k / cnt) * Math.PI * 2 + Math.PI / cnt;
          const pr = waterInnerR + cfg.jacketGap * 0.5;
          const ch = new THREE.Path(); ch.absarc(lx + Math.cos(a) * pr, Math.sin(a) * pr, hr, 0, Math.PI * 2, true);
          dSh.holes.push(ch);
        }
      }
    });
    const dGeo = new THREE.ExtrudeGeometry(dSh, { depth: deckT, bevelEnabled: true, bevelThickness: 0.4, bevelSize: 0.35, bevelSegments: 1, curveSegments: 18 });
    dGeo.rotateX(-Math.PI / 2);
    const dMesh = new THREE.Mesh(dGeo, machDeckMat);
    dMesh.position.set(bank.xShift, cfg.deckHeight - deckT, 0);
    dMesh.userData.drillable = true;
    dMesh.name = `Bank_${bank.id}_Deck`;
    bCast.add(dMesh);
    deckMeshes.push(dMesh);

    const bankWaterPts = [];
    bankLocalXs.forEach((lx, ci) => {
      const cx = lx + bank.xShift;

      // Dry sleeve: cast parent bore sleeve separating sleeve from water
      if (cfg.linerType === "dry_sleeve") {
        const pSh = new THREE.Shape();
        pSh.absarc(0, 0, waterInnerR, 0, Math.PI * 2, false);
        const pH = new THREE.Path(); pH.absarc(0, 0, linerOutR + 0.25, 0, Math.PI * 2, true);
        pSh.holes.push(pH);
        const pGeo = new THREE.ExtrudeGeometry(pSh, { depth: actualLinerLen - 2, bevelEnabled: false, curveSegments: 22 });
        pGeo.rotateX(-Math.PI / 2);
        const pMesh = new THREE.Mesh(pGeo, castMat);
        pMesh.position.set(cx, bankBaseY, 0);
        pMesh.name = `Bank_${bank.id}_ParentBore_C${ci + 1}`;
        bCast.add(pMesh);
      }

      // 3D Annular Water Jacket around the liner
      const wSh = new THREE.Shape();
      wSh.absarc(0, 0, jacketOutR - 0.5, 0, Math.PI * 2, false);
      const wH = new THREE.Path(); wH.absarc(0, 0, waterInnerR + 0.3, 0, Math.PI * 2, true);
      wSh.holes.push(wH);
      const wGeo = new THREE.ExtrudeGeometry(wSh, { depth: jacketH, bevelEnabled: false, curveSegments: 22 });
      wGeo.rotateX(-Math.PI / 2);
      const jm = new THREE.Mesh(wGeo, waterMat.clone());
      jm.position.set(cx, jacketBotY, 0);
      jm.userData.__fx = true;
      jm.name = `Bank_${bank.id}_WaterJacket_C${ci + 1}`;
      bWat.add(jm);
      jacketMeshes.push(jm);

      // Helical 3D coolant pipe flow wrapping around the liner
      const sPts = [];
      const midR = waterInnerR + cfg.jacketGap * 0.5;
      for (let s = 0; s <= 12; s++) {
        const t = s / 12, ang = t * Math.PI * 2 + ci * 0.8;
        sPts.push(new THREE.Vector3(cx + Math.cos(ang) * midR, jacketBotY + 5 + t * (jacketH - 10), Math.sin(ang) * midR).applyMatrix4(rotM));
      }
      addStream(buildState.waterStreams, layers.water, sPts, Math.min(2.8, cfg.jacketGap * 0.26), 0x38bdf8, 12, "water", `${bank.id}_JacketSpiral_C${ci + 1}`);
      bankWaterPts.push(new THREE.Vector3(cx, jacketBotY + jacketH * 0.35, 0).applyMatrix4(rotM));

      // Brass freeze plugs on exposed outer bank walls.
      // Phase 1 FIXED r15/r14 (cfg.freezePlugD ignored) — kept verbatim,
      // flagged for Part 2; do not "fix" silently here.
      const pSides = isDual ? [bank.zSign] : [-1, 1];
      pSides.forEach((ps) => {
        const plug = new THREE.Mesh(new THREE.CylinderGeometry(15, 14, 5, 16), brassMat);
        plug.rotation.x = Math.PI / 2;
        plug.position.set(cx, jacketBotY + jacketH * 0.5, ps * (bankWidthZ * 0.5 + 0.5));
        plug.name = `Bank_${bank.id}_FreezePlug_C${ci + 1}`;
        bCast.add(plug);
      });

      const localSeat = new THREE.Vector3(cx, bankBaseY, 0).applyMatrix4(rotM);
      const deckCtr = new THREE.Vector3(cx, cfg.deckHeight, 0).applyMatrix4(rotM);
      const boreAxisW = new THREE.Vector3(0, 1, 0).applyMatrix4(rotM).normalize();
      boreSockets.push({ id: `bore_${cIdx}`, cylIndex: cIdx, bankId: bank.id, tiltX: bank.tiltX, localSeat, deckCenter: deckCtr, linerLen: actualLinerLen });
      cylCentersLocal.push({ x: cx, baseY: bankBaseY, topY: cfg.deckHeight, tiltX: bank.tiltX, boreR: linerOutR });
      jacketZones.push({ x: cx, botY: jacketBotY, topY: jacketBotY + jacketH, tiltX: bank.tiltX, rIn: waterInnerR, rOut: jacketOutR });
      hp.cylinders.push({
        cylinder_index: cIdx,
        bank: bank.id,
        deck_center_mm: [Number(deckCtr.x.toFixed(2)), Number(deckCtr.y.toFixed(2)), Number(deckCtr.z.toFixed(2))],
        bore_axis: [Number(boreAxisW.x.toFixed(4)), Number(boreAxisW.y.toFixed(4)), Number(boreAxisW.z.toFixed(4))],
        bore_mm: cfg.bore,
        stroke_mm: cfg.stroke
      });

      // Bore socket guide ring on deck (tagged with its seat id so the
      // Part 3 connect tool can raycast it).
      const bRing = new THREE.Mesh(new THREE.RingGeometry(linerOutR - 1, linerOutR + 2, 22), new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.45 }));
      bRing.rotation.x = -Math.PI / 2 + bank.tiltX;
      bRing.position.copy(deckCtr).addScaledVector(new THREE.Vector3(0, 1, 0).applyMatrix4(rotM), 0.6);
      bRing.userData.__fx = true;
      bRing.userData.socketId = `bore_${cIdx}`;
      sockGrp.add(bRing);

      cIdx++;
    });

    // Longitudinal coolant supply bus from Front (+X) Water Pump Inlet
    const wpIn = new THREE.Vector3(frontX + 8, bankBaseY + actualLinerLen * 0.35, 0);
    addStream(buildState.waterStreams, layers.water, [wpIn, ...bankWaterPts.slice().reverse()], 5.2, 0x38bdf8, 18, "water", `${bank.id}_CoolantBus`);
  });
  buildState.boreSockets = boreSockets;
  buildState.deckMeshes = deckMeshes;
  buildState.jacketMeshes = jacketMeshes;

  /* ---- Phase 1 §4. OPTIONAL IN-BLOCK CAMSHAFT & BALANCER TUNNELS ---- */
  if (cfg.inBlockCam === "enabled") {
    const cSh = new THREE.Shape(); cSh.absarc(0, 0, cfg.camBoreD * 0.5 + 8, 0, Math.PI * 2, false);
    const cH = new THREE.Path(); cH.absarc(0, 0, cfg.camBoreD * 0.5, 0, Math.PI * 2, true); cSh.holes.push(cH);
    const cGeo = new THREE.ExtrudeGeometry(cSh, { depth: cfg.webThick + 5, bevelEnabled: false, curveSegments: 18 });
    cGeo.translate(0, 0, -(cfg.webThick + 5) * 0.5); cGeo.rotateY(Math.PI / 2);
    mainXs.forEach((mx, i) => {
      const boss = new THREE.Mesh(cGeo, castMat);
      boss.position.set(mx, cfg.camY, cfg.camZ);
      boss.name = `InBlockCam_Boss_${i + 1}`;
      layers.casting.add(boss);
    });
  }
  if (cfg.balancerMode !== "na") {
    const list = cfg.balancerMode === "single" ? [[cfg.bal1Y, cfg.bal1Z]] : [[cfg.bal1Y, cfg.bal1Z], [cfg.bal2Y, cfg.bal2Z]];
    const bSh = new THREE.Shape(); bSh.absarc(0, 0, cfg.balBoreD * 0.5 + 7, 0, Math.PI * 2, false);
    const bH = new THREE.Path(); bH.absarc(0, 0, cfg.balBoreD * 0.5, 0, Math.PI * 2, true); bSh.holes.push(bH);
    const bGeo = new THREE.ExtrudeGeometry(bSh, { depth: totalLenX - 8, bevelEnabled: false, curveSegments: 16 });
    bGeo.translate(0, 0, -(totalLenX - 8) * 0.5); bGeo.rotateY(Math.PI / 2);
    list.forEach(([by, bz], bi) => {
      const tun = new THREE.Mesh(bGeo, castMat);
      tun.position.set(0, by, bz);
      tun.name = `Balancer_${bi + 1}_Tunnel`;
      layers.casting.add(tun);
    });
  }

  /* ---- Phase 1 §5. OIL GALLERY NETWORK + MAIN FEED DRILLINGS ---- */
  const rOil = cfg.oilMainD * 0.5;
  const pOilF = new THREE.Vector3(frontX - 4, cfg.oilMainY, cfg.oilMainZ);
  const pOilR = new THREE.Vector3(rearX + 4, cfg.oilMainY, cfg.oilMainZ);
  addStream(buildState.oilStreams, layers.oil, [pOilF, pOilR], rOil, 0xf59e0b, 22, "oil", "Main_Oil_Gallery");
  oilPipesMeta.push({ a: pOilF, b: pOilR, r: rOil });

  [frontX + 2, rearX - 16].forEach((px, pi) => {
    const pl = new THREE.Mesh(new THREE.CylinderGeometry(rOil + 2.5, rOil + 2.5, 6, 6), brassMat);
    pl.rotation.z = Math.PI / 2; pl.position.set(px, cfg.oilMainY, cfg.oilMainZ);
    pl.name = pi === 0 ? "OilGallery_FrontPlug_PosX" : "OilGallery_RearPlug_NegX";
    layers.casting.add(pl);
  });

  mainXs.forEach((mx, idx) => {
    const a = new THREE.Vector3(mx, cfg.oilMainY, cfg.oilMainZ);
    const b = new THREE.Vector3(mx, rMain + 1.5, 0);
    addStream(buildState.oilStreams, layers.oil, [a, b], Math.max(2.5, rOil * 0.5), 0xfbbf24, 7, "oil", `MainBearing_OilFeed_${idx + 1}`);
    oilPipesMeta.push({ a, b, r: Math.max(2.5, rOil * 0.5) });
  });

  // Re-attach any existing user-drilled holes onto the rebuilt block
  // (registry owns them; the builder only re-visualises them).
  worldState.drilledHoles.forEach((dh) => {
    const g = buildDrilledHoleVisual(dh);
    dh.visualGroup = g;
    holesGrp.add(g);
  });

  // Pedestals live in the SCENE (world), not in the block: rebuild them
  // under blockRoot's parent when there is one. A detached staging build
  // (builder.html palette staging) has no parent — pedestals are skipped
  // there and rebuilt by the live app build instead.
  const pedTopY = Math.max(120, cfg.skirtDepth + 76);
  if (blockRoot.parent) rebuildPedestals(blockRoot.parent, ccWidthZ * 0.5, pedTopY);

  const blockMeta = {
    totalLenX, ccWidthZ, bankWidthZ, bankBaseY, actualLinerLen, jacketBotY, jacketH,
    frontX, rearX, mainXs, rMain, mountSockets, capSockets, boreSockets,
    cylCentersLocal, jacketZones, oilPipesMeta,
    layers: { castGrp: layers.casting, waterGrp: layers.water, oilGrp: layers.oil, flowGrp: layers.flow, sockGrp, holesGrp },
    materials: { castMat, deckMat: machDeckMat },
    jacketMeshes, deckMeshes,
    pedestalH: pedTopY,
    nominalCrankY: pedTopY + 19 // so Mount pads align cleanly onto Floor Pedestals!
  };
  buildState.blockMeta = blockMeta;
  worldState.blockMeta = blockMeta;

  /* ---- HARDPOINT DATUM MARKERS (OPTIONAL LAYER, kept from old §4F) ---- */
  const addDatumMarker = (pt, col, name) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(4.2, 10, 10), new THREE.MeshBasicMaterial({ color: col }));
    m.position.set(pt[0], pt[1], pt[2]);
    m.name = name;
    layers.hardpoints.add(m);
  };
  addDatumMarker([0, 0, 0], 0x22c55e, "Datum_CrankOrigin");
  hp.cylinders.forEach(c => addDatumMarker(c.deck_center_mm, 0x38bdf8, `Datum_Cyl${c.cylinder_index}`));
  addDatumMarker(hp.water_ports_mm.front_pump_inlet, 0x0ea5e9, "Datum_WaterInlet");

  /* ---- PACKAGING CLEARANCE CHECKS & VOLUMETRIC METAL MASS / CG / INERTIA ---- */
  const clearances = [];
  const crankSwingR = cfg.stroke * 0.5 + cfg.mainBore * 0.45 + 14;
  const skirtInnerHalfZ = ccWidthZ * 0.5 - cfg.wallThick;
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

  // Exact volumetric mass, CG & inertia — CASTING layer only in Phase 1
  // (liners/caps/bolts are separate parts; their masses live in the
  // registry, not in the block's mass report).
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

      const mKg = massG * 0.001;
      const sx = sz.x * 0.001, sy = sz.y * 0.001, szz = sz.z * 0.001;
      const cx = ctr.x * 0.001, cy = ctr.y * 0.001, cz = ctr.z * 0.001;
      Ixx += mKg * ((sy * sy + szz * szz) / 12 + cy * cy + cz * cz);
      Iyy += mKg * ((sx * sx + szz * szz) / 12 + cx * cx + cz * cz);
      Izz += mKg * ((sx * sx + sy * sy) / 12 + cx * cx + cy * cy);
    });
  };

  accumulateLayer(layers.casting, "casting_g", matSpec.density_g_cm3);

  const cgMm = totalMassG > 0 ? cgAcc.divideScalar(totalMassG) : new THREE.Vector3();
  const totKg = totalMassG * 0.001;
  const cgx = cgMm.x * 0.001, cgy = cgMm.y * 0.001, cgz = cgMm.z * 0.001;
  Ixx = Math.max(0.001, Ixx - totKg * (cgy * cgy + cgz * cgz));
  Iyy = Math.max(0.001, Iyy - totKg * (cgx * cgx + cgz * cgz));
  Izz = Math.max(0.001, Izz - totKg * (cgx * cgx + cgy * cgy));

  // Analytical Water Jacket & Oil Gallery Fluid Capacities
  const waterVolCm3 = (cfg.cylCount * Math.PI * (jacketOutR * jacketOutR - waterInnerR * waterInnerR) * jacketH * 0.86) / 1000.0;
  const waterVolL = waterVolCm3 / 1000.0;
  const oilGalleryLenMm = totalLenX + mainXs.length * Math.hypot(cfg.oilMainY, cfg.oilMainZ) + 180;
  const oilVolMl = (Math.PI * rOil * rOil * oilGalleryLenMm) / 1000.0;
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

  // NOTE: main.js rebuild() does the post-build sequence (static
  // readouts + physics step + animation + telemetry), so the builder
  // stays a pure geometry pass (no UI / physics calls).
  appState.buildState = buildState;
  return buildState;
}
