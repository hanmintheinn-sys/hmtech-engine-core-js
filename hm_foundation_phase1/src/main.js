import * as THREE from "three";
import { Units, clamp } from "./core/units_adapter.js";
import { COORD_STANDARD, METAL_ALLOYS, MOUNT_SPECS, createDefaultFoundationConfig } from "./core/constants.js";
import { VirtualEnvironment } from "./core/environment.js";
import { FoundationPhysicsEngine } from "./core/physics_engine.js";
import { SocketRegistry } from "./core/sockets_registry.js";
import { PlacementAndDrillSolver } from "./core/drill_solver.js";
import { HistoryAndClipboard } from "./core/history_clipboard.js";
import { ModuleLaneRegistry } from "./modules/lane_registry.js";
import {
  buildEngineBlockFoundation, buildLinerPartMesh, buildMainCapPartMesh,
  buildEngineMountPartMesh, buildLaneProxyMesh, measureGroupSI, sanitizeFoundationConfig
} from "./modules/block_foundation.js";
import { StudioSceneController, disposeObj } from "./viewer/scene_controller.js";

const el = (id) => document.getElementById(id);

/* =========================================================================
   1. INSTANTIATE CORE ES MODULES
   ========================================================================= */
const env = new VirtualEnvironment();
const physics = new FoundationPhysicsEngine(env);
const socketReg = new SocketRegistry();
const laneReg = new ModuleLaneRegistry();
const history = new HistoryAndClipboard(45);
const viewer = new StudioSceneController(el("viewportHost"));

let cfg = createDefaultFoundationConfig();
let blockBuild = null; // return value of buildEngineBlockFoundation()
const bodies = new Map(); // id -> { id, kind, name, mesh, socketId, bolted, side, mass_kg, localBottomY_m, cgLocal_m, pos_m, vel_m_s, rot_rad, rotVel_rad_s, grounded, dragging }
let bodySeq = 1;
let solverLog = [];

const ui = {
  mode: "select", // select | place | connect | bolt
  viewMode: "xray",
  overlayMode: "pbr",
  simRunning: true,
  selectedSocketId: null,
  selectedBodyId: null,
  pendingLinkFromSocketId: null
};

let toastTimer = null;
function showToast(msg) {
  const t = el("toastEl"); t.textContent = msg; t.classList.add("show");
  el("statusMsg").textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}

function getBlockBody() {
  for (const b of bodies.values()) if (b.kind === "engine_block") return b;
  return null;
}

/* =========================================================================
   2. SNAPSHOT HISTORY (UNDO / REDO) & CLIPBOARD (COPY / PASTE)
   ========================================================================= */
function captureSnapshot() {
  return {
    cfg: structuredClone(cfg),
    sockets: socketReg.exportState(),
    boltedStates: [...bodies.values()].filter(b => b.kind !== "engine_block").map(b => ({ kind: b.kind, socketId: b.socketId, bolted: b.bolted, moduleType: b.moduleType || null }))
  };
}

function pushUndoPoint() {
  history.pushSnapshot(captureSnapshot());
}

function restoreSnapshot(snap) {
  if (!snap) return;
  cfg = sanitizeFoundationConfig(structuredClone(snap.cfg));
  socketReg.clearAll();
  for (const cs of (snap.sockets?.customSockets || [])) {
    socketReg.addSocket({ ...cs, custom: true });
  }
  rebuildFoundationWorld(false);
  for (const a of (snap.sockets?.assignments || [])) {
    const s = socketReg.get(a.id);
    if (s) s.assignedModuleType = a.assignedModuleType;
  }
  for (const l of (snap.sockets?.links || [])) {
    try { socketReg.createLink({ id: l.id, fromSocketId: l.fromSocketId, toSocketId: l.toSocketId, linkKind: l.linkKind, driveType: l.driveType, ...l.params }); } catch {}
  }
  for (const bs of (snap.boltedStates || [])) {
    for (const b of bodies.values()) {
      if (b.kind === bs.kind && b.socketId === bs.socketId) {
        b.bolted = bs.bolted;
        if (b.mesh.userData.boltGrp) b.mesh.userData.boltGrp.visible = b.bolted;
      }
    }
  }
  viewer.rebuildDriveLinks3D(socketReg, getBlockBody()?.mesh);
  syncAllUI();
}

/* =========================================================================
   3. RIGID BODY SPAWNING & WORLD BUILDER (PURE SI PHYSICS <-> MM VIEWPORT)
   ========================================================================= */
function registerBody({ kind, name, mesh, socketId = null, bolted = false, side = 0, pos_m = [0, 0.18, 0], defaultRho = 7200, moduleType = null, overrideMassKg = null }) {
  const id = `B_${String(bodySeq++).padStart(3, "0")}_${kind}`;
  mesh.userData.bodyId = id;
  mesh.position.set(...Units.vecMToMm(pos_m));
  viewer.worldRoot.add(mesh);

  const mSI = measureGroupSI(mesh, defaultRho);
  const body = {
    id, kind, name, mesh, socketId, bolted, side, moduleType,
    mass_kg: overrideMassKg ?? mSI.mass_kg,
    localBottomY_m: mSI.localBottomY_m,
    cgLocal_m: mSI.cgLocal_m,
    pos_m: [...pos_m],
    vel_m_s: [0, 0, 0],
    rot_rad: [0, 0, 0],
    rotVel_rad_s: [0, 0, 0],
    grounded: false,
    dragging: false
  };
  if (mesh.userData.boltGrp) mesh.userData.boltGrp.visible = bolted;
  bodies.set(id, body);
  return body;
}

function removeBody(id) {
  const b = bodies.get(id);
  if (!b) return;
  if (b.socketId) {
    const s = socketReg.get(b.socketId);
    if (s && s.attachedPartId === id) { s.attachedPartId = null; if (b.kind === "lane_proxy") s.assignedModuleType = null; }
  }
  viewer.worldRoot.remove(b.mesh);
  disposeObj(b.mesh);
  bodies.delete(id);
  if (ui.selectedBodyId === id) ui.selectedBodyId = null;
  syncAllUI();
}

function rebuildFoundationWorld(spawnDefaults = true) {
  const existingBlock = getBlockBody();
  const prevBlockPos = existingBlock ? [...existingBlock.pos_m] : null;
  const prevBlockRot = existingBlock ? [...existingBlock.rot_rad] : [0, 0, 0];

  // Clear all current Three.js bodies
  for (const b of bodies.values()) {
    viewer.worldRoot.remove(b.mesh);
    disposeObj(b.mesh);
  }
  bodies.clear();

  // Build engine block foundation + auto/custom sockets
  blockBuild = buildEngineBlockFoundation(cfg, socketReg, ui.viewMode, 0.28);
  const meta = blockBuild.geomMetaSI;
  env.pedestal_height_m = meta.pedestalH_m;
  viewer.rebuildPedestals(meta.ccWidth_m, meta.pedestalH_m);

  const blk = registerBody({
    kind: "engine_block",
    name: `Block_${cfg.cylCount}Cyl_${cfg.layout.toUpperCase()}`,
    mesh: blockBuild.root,
    pos_m: prevBlockPos || [0, meta.nominalCrankY_m, 0],
    defaultRho: (METAL_ALLOYS[cfg.material] || METAL_ALLOYS.cast_iron_gg25).rho_kg_m3
  });
  blk.rot_rad = prevBlockRot;

  // Spawn mounts, liners, main caps on their sockets
  for (const s of socketReg.listSockets()) {
    if (s.kind === "engine_mount") {
      const mMesh = buildEngineMountPartMesh(s.meta.side, env.mount_type);
      const b = registerBody({
        kind: "engine_mount", name: s.meta.side < 0 ? "Mount_Left" : "Mount_Right",
        mesh: mMesh, socketId: s.id, bolted: true, side: s.meta.side,
        pos_m: [0, env.pedestal_height_m, s.localPos_m[2]], defaultRho: 4500
      });
      s.attachedPartId = b.id;
    } else if (s.kind === "bore_seat" && spawnDefaults) {
      const lMesh = buildLinerPartMesh(cfg, s.meta.linerLenMm);
      lMesh.rotation.x = s.meta.tiltX || 0;
      const b = registerBody({
        kind: "liner", name: `${cfg.linerType === "wet_liner" ? "WetLiner" : "DrySleeve"}_C${s.meta.cylIndex}`,
        mesh: lMesh, socketId: s.id, bolted: true,
        pos_m: [blk.pos_m[0] + s.localPos_m[0], blk.pos_m[1] + s.localPos_m[1], blk.pos_m[2] + s.localPos_m[2]],
        defaultRho: 7850
      });
      s.attachedPartId = b.id;
    } else if (s.kind === "main_cap" && spawnDefaults) {
      const cMesh = buildMainCapPartMesh(cfg);
      const b = registerBody({
        kind: "main_cap", name: `MainCap_${s.meta.index + 1}`,
        mesh: cMesh, socketId: s.id, bolted: true,
        pos_m: [blk.pos_m[0] + s.localPos_m[0], blk.pos_m[1] + s.localPos_m[1], blk.pos_m[2] + s.localPos_m[2]],
        defaultRho: 7850
      });
      s.attachedPartId = b.id;
    } else if (s.assignedModuleType) {
      attachLaneModuleToSocket(s, s.assignedModuleType, false);
    }
  }

  socketReg.recomputeAllLinks();
  viewer.rebuildDriveLinks3D(socketReg, blk.mesh);
  if (viewer.edgesOn) viewer.setEdges(true);
  syncAllUI();
}

/**
 * Attach a Phase 1 part OR reserve a Phase 2+ Module Lane physics proxy onto a Socket!
 */
function attachLaneModuleToSocket(sock, partType, recordHistory = true) {
  const spec = laneReg.getSpec(partType);
  if (!spec) return;
  const blk = getBlockBody();
  if (!blk) return;

  // Remove existing attached body on this socket first
  if (sock.attachedPartId && bodies.has(sock.attachedPartId)) removeBody(sock.attachedPartId);

  const wPos = [blk.pos_m[0] + sock.localPos_m[0], blk.pos_m[1] + sock.localPos_m[1], blk.pos_m[2] + sock.localPos_m[2]];

  if (partType === "wet_liner" || partType === "dry_sleeve") {
    cfg.linerType = partType;
    el("cfg_linerType").value = partType;
    const lMesh = buildLinerPartMesh(cfg, sock.meta.linerLenMm || 150);
    const b = registerBody({ kind: "liner", name: `${spec.name}_${sock.id}`, mesh: lMesh, socketId: sock.id, bolted: true, pos_m: wPos, defaultRho: 7850 });
    sock.attachedPartId = b.id;
  } else if (partType === "main_cap") {
    const b = registerBody({ kind: "main_cap", name: `MainCap_${sock.id}`, mesh: buildMainCapPartMesh(cfg), socketId: sock.id, bolted: false, pos_m: [wPos[0], wPos[1] - 0.01, wPos[2]], defaultRho: 7850 });
    sock.attachedPartId = b.id;
  } else if (partType === "engine_mount") {
    const b = registerBody({ kind: "engine_mount", name: `Mount_${sock.id}`, mesh: buildEngineMountPartMesh(sock.meta.side || -1, env.mount_type), socketId: sock.id, bolted: true, side: sock.meta.side || -1, pos_m: [0, env.pedestal_height_m, sock.localPos_m[2]], defaultRho: 4500 });
    sock.attachedPartId = b.id;
  } else if (partType === "bolt_fastener" && sock.kind === "bolt_hole") {
    sock.meta.bolted = true;
    rebuildFoundationWorld(false);
  } else {
    // Phase 2+ Reserved Module Lane -> mount lightweight physics-only proxy (real mass + inertia + oil cooler physics!)
    const pMesh = buildLaneProxyMesh(spec);
    const b = registerBody({
      kind: "lane_proxy", name: `[Lane] ${spec.name}`, mesh: pMesh,
      socketId: sock.id, bolted: true, pos_m: wPos,
      moduleType: partType, overrideMassKg: spec.mass_kg
    });
    sock.attachedPartId = b.id;
    sock.assignedModuleType = partType;
    showToast(`Reserved Phase ${spec.phase} Lane "${spec.name}" (${spec.mass_kg} kg) on ${sock.id}`);
  }

  if (recordHistory) pushUndoPoint();
  syncAllUI();
}

/* =========================================================================
   4. UI SYNC & SOCKET COMPATIBLE PART PICKER
   ========================================================================= */
function syncAllUI() {
  const dispL = (cfg.cylCount * Math.PI * (cfg.boreMm * 0.5) ** 2 * cfg.strokeMm) / 1e6;
  el("dispBadge").textContent = `${dispL.toFixed(2)} L`;
  el("rowVBank").style.display = cfg.layout !== "inline" ? "grid" : "none";
  el("cfgJsonBox").value = JSON.stringify(cfg, null, 2);

  // Sync sockets list
  const socks = socketReg.listSockets();
  el("sockCountBadge").textContent = String(socks.length);
  el("socketsListHost").innerHTML = socks.map(s => `
    <div class="item-row ${ui.selectedSocketId === s.id ? "selected" : ""}" data-sid="${s.id}">
      <span class="i-name">${s.label}</span>
      <span class="badge ${s.custom ? "badge-orange" : "badge-muted"}" style="font-size:8px;">${s.kind.slice(0, 8)}</span>
      ${s.custom ? `<button class="icon-btn" data-delsock="${s.id}">✕</button>` : ""}
    </div>
  `).join("");

  // Sync rotational drive dropdowns (only rotational sockets)
  const rotSocks = socks.filter(s => s.physicsInterface === "rotational");
  const optsHtml = rotSocks.map(s => `<option value="${s.id}">${s.label} (${s.id})</option>`).join("");
  const prevFrom = el("drv_from").value, prevTo = el("drv_to").value;
  el("drv_from").innerHTML = optsHtml;
  el("drv_to").innerHTML = optsHtml;
  if (rotSocks.some(s => s.id === prevFrom)) el("drv_from").value = prevFrom;
  if (rotSocks.some(s => s.id === prevTo)) el("drv_to").value = prevTo;
  else if (rotSocks.length >= 2) el("drv_to").value = rotSocks[rotSocks.length - 1].id;

  // Sync drive links list
  const links = socketReg.listLinks();
  el("linkCountBadge").textContent = String(links.length);
  el("linksListHost").innerHTML = links.map(l => `
    <div class="val-item pass mono" style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
      <div style="min-width:0;overflow:hidden;">
        <strong>${l.id}: ${l.fromSocketId} → ${l.toSocketId}</strong>
        <div style="color:var(--text-sec);font-size:9px;">${l.solved?.summary || l.linkKind}</div>
      </div>
      <button class="icon-btn" data-dellink="${l.id}">✕</button>
    </div>
  `).join("") || `<div style="font-size:10px;color:var(--text-muted);">No links yet. Place a Cam or Balancer socket, then connect from Timing Drive!</div>`;

  // Sync bodies list
  el("bodyCountBadge").textContent = String(bodies.size);
  el("bodiesListHost").innerHTML = [...bodies.values()].map(b => `
    <div class="item-row ${ui.selectedBodyId === b.id ? "selected" : ""}" data-bid="${b.id}">
      <span class="i-name">${b.name}</span>
      <span class="mono" style="font-size:9px;color:var(--text-sec);">${b.mass_kg.toFixed(1)}kg</span>
      <span class="badge ${b.bolted || b.kind === "engine_block" ? "badge-green" : (b.grounded ? "badge-red" : "badge-orange")}" style="font-size:8px;">${b.kind === "engine_block" ? "BASE" : (b.bolted ? "BOLT" : (b.grounded ? "FLOOR" : "DROP"))}</span>
      ${b.kind !== "engine_block" ? `<button class="icon-btn" data-delbody="${b.id}">✕</button>` : ""}
    </div>
  `).join("");

  // Solver audit log
  el("solverLogHost").innerHTML = solverLog.slice(0, 14).map(l =>
    `<div class="val-item ${l.ok ? "pass" : "fail"} mono">${l.ok ? "✓" : "✕"} ${l.msg}</div>`
  ).join("") || `<div style="font-size:10px;color:var(--text-muted);">Click block in 🎯 Place Socket mode to test clearance solver.</div>`;

  syncContextInspector();
}

function syncContextInspector() {
  const sock = ui.selectedSocketId ? socketReg.get(ui.selectedSocketId) : null;
  const body = ui.selectedBodyId ? bodies.get(ui.selectedBodyId) : null;

  el("ctxEmpty").style.display = (!sock && !body) ? "block" : "none";
  el("ctxSocketBox").style.display = sock ? "block" : "none";
  el("ctxPartBox").style.display = (!sock && body) ? "block" : "none";

  if (sock) {
    el("ctxSockTitle").textContent = `${sock.label} (${sock.id})`;
    el("ctxSockIface").textContent = sock.physicsInterface.toUpperCase();
    const pMm = Units.vecMToMm(sock.localPos_m);
    if (document.activeElement !== el("sock_x")) el("sock_x").value = pMm[0].toFixed(1);
    if (document.activeElement !== el("sock_y")) el("sock_y").value = pMm[1].toFixed(1);
    if (document.activeElement !== el("sock_z")) el("sock_z").value = pMm[2].toFixed(1);
    el("btnSockDelete").style.display = sock.custom ? "inline-flex" : "none";

    // Compatible Parts List from Module Lane Registry!
    const compat = laneReg.getCompatiblePartsForSocket(sock.kind);
    el("ctxCompatList").innerHTML = compat.map(c => {
      const isAssigned = sock.assignedModuleType === c.type;
      return `
        <div class="compat-card">
          <div style="min-width:0;">
            <strong>${c.name} <span class="badge ${c.phase === 1 ? "badge-green" : "badge-purple"}" style="font-size:8px;margin-left:3px;">${c.phase === 1 ? "PH1" : `PH${c.phase} LANE`}</span></strong>
            <span>${c.desc} • ${c.mass_kg} kg</span>
          </div>
          <button class="btn btn-sm ${isAssigned ? "btn-green" : (c.phase === 1 ? "btn-cyan" : "btn-purple")}" data-attach-type="${c.type}">
            ${c.phase === 1 ? "+ Mount" : (isAssigned ? "✓ Reserved" : "+ Lane")}
          </button>
        </div>`;
    }).join("") || `<div style="font-size:10px;color:var(--text-muted);">No compatible modules defined for ${sock.kind}.</div>`;
  } else if (body) {
    el("ctxPartTitle").textContent = body.name;
    el("ctxPartBadge").textContent = body.bolted ? "BOLTED" : (body.grounded ? "FLOORED" : "FREE");
    el("ctxPartInfo").textContent =
      `ID        : ${body.id}\n` +
      `MASS (SI) : ${body.mass_kg.toFixed(3)} kg (${(body.mass_kg * env.gravity_m_s2).toFixed(1)} N)\n` +
      `POS (m)   : (${body.pos_m.map(v => v.toFixed(4)).join(", ")})\n` +
      `VEL (m/s) : (${body.vel_m_s.map(v => v.toFixed(3)).join(", ")})\n` +
      `SOCKET    : ${body.socketId || "WORLD_FREE"}\n` +
      `BOLTED    : ${body.bolted ? "YES" : "NO (Gravity Active)"}`;
  }
}

/* =========================================================================
   5. INTERACTIVE POINTER / TOUCH HANDLERS (DRAG, PLACE SOCKET, LINK CHAIN, BOLT)
   ========================================================================= */
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
const dragPlane = new THREE.Plane(), dragOffsetMm = new THREE.Vector3();
let draggingBody = null;
let downPt = { x: 0, y: 0 };

function setPtrNdc(e) {
  const rect = viewer.renderer.domElement.getBoundingClientRect();
  ptr.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  ptr.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
}

function setMode(m) {
  ui.mode = m;
  ui.pendingLinkFromSocketId = null;
  ["select", "place", "connect", "bolt"].forEach(k => {
    el(`mode${k[0].toUpperCase() + k.slice(1)}`).classList.toggle("active", k === m);
  });
  viewer.previewGroup.visible = false;
  const msgs = {
    select:  "MODE: DRAG / SELECT — Click socket sphere to see compatible parts, or drag parts directly",
    place:   "MODE: PLACE SOCKET — Click/tap Block surface to bore Cam/Balancer, place Oil Cooler, or drill Bolt Hole",
    connect: "MODE: LINK CHAIN — Click Driver Socket A, then click Driven Socket B to solve Gear/Chain/Belt teeth!",
    bolt:    "MODE: BOLT / UNBOLT — Click any Cap, Mount, Liner, or Drilled Hole to toggle fasteners"
  };
  el("modeBanner").textContent = msgs[m];
  el("modeBanner").style.color = "var(--cyan)";
}

viewer.renderer.domElement.addEventListener("pointermove", e => {
  setPtrNdc(e);
  ray.setFromCamera(ptr, viewer.camera);

  // Live clearance preview in Place Socket mode
  if (ui.mode === "place" && blockBuild) {
    const blk = getBlockBody();
    if (!blk) return;
    const hits = ray.intersectObjects(blockBuild.layers.castGrp.children, true).filter(h => h.object.isMesh && h.object.userData.drillable);
    if (!hits.length) { viewer.previewGroup.visible = false; return; }
    const hit = hits[0];
    const wNorm = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
    const invBlk = blk.mesh.matrixWorld.clone().invert();
    const localPtMm = hit.point.clone().applyMatrix4(invBlk);
    const localNorm = wNorm.clone().transformDirection(invBlk).normalize();
    const ptM = Units.vecMmToM(localPtMm.toArray());
    const pKind = el("place_kind").value;
    const diamM = Units.mmToM(Number(el("place_diamMm").value) || 24);
    const depthM = Units.mmToM(Number(el("place_depthMm").value) || 24);

    let res;
    if (pKind === "bolt_hole") res = PlacementAndDrillSolver.validateBoltHole(ptM, localNorm.toArray(), diamM, depthM, blockBuild.geomMetaSI, socketReg.listSockets());
    else if (pKind === "oil_cooler_pad") res = PlacementAndDrillSolver.validateOilCoolerPad(ptM, localNorm.toArray(), blockBuild.geomMetaSI);
    else res = PlacementAndDrillSolver.validateLongitudinalBore(pKind, ptM[1], ptM[2], diamM, blockBuild.geomMetaSI, socketReg.listSockets());

    viewer.previewGroup.visible = true;
    viewer.previewGroup.position.copy(hit.point);
    viewer.previewGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), wNorm);
    const radScale = Math.max(0.5, (Units.mToMm(diamM) * 0.5) / 8);
    viewer.previewMesh.scale.set(radScale, 1, radScale);
    viewer.previewMesh.material.color.setHex(res.ok ? 0x22c55e : 0xef4444);
    el("modeBanner").textContent = res.ok ? `✓ ${res.reason}` : `✕ ${res.reason}`;
    el("modeBanner").style.color = res.ok ? "var(--green)" : "#f87171";
    return;
  }

  // Direct Drag-Drop of Rigid Bodies
  if (draggingBody) {
    const hitMm = new THREE.Vector3();
    if (ray.ray.intersectPlane(dragPlane, hitMm)) {
      const nextMm = hitMm.sub(dragOffsetMm);
      const minYMm = Units.mToMm(env.floor_y_m - draggingBody.localBottomY_m);
      nextMm.y = Math.max(minYMm, nextMm.y);
      draggingBody.pos_m = Units.vecMmToM(nextMm.toArray());
      draggingBody.vel_m_s = [0, 0, 0];
      draggingBody.mesh.position.copy(nextMm);

      // Magnetic snap to matching sockets
      const blk = getBlockBody();
      if (blk && draggingBody.kind !== "engine_block") {
        const wantKind = draggingBody.kind === "main_cap" ? "main_cap" : (draggingBody.kind === "liner" ? "bore_seat" : "engine_mount");
        for (const s of socketReg.listSockets()) {
          if (s.kind !== wantKind) continue;
          const wSockM = [blk.pos_m[0] + s.localPos_m[0], blk.pos_m[1] + s.localPos_m[1], blk.pos_m[2] + s.localPos_m[2]];
          const d = Math.hypot(draggingBody.pos_m[0] - wSockM[0], draggingBody.pos_m[1] - wSockM[1], draggingBody.pos_m[2] - wSockM[2]);
          if (d < 0.032) {
            draggingBody.pos_m = wSockM;
            draggingBody.mesh.position.set(...Units.vecMToMm(wSockM));
            draggingBody.socketId = s.id;
            el("modeBanner").textContent = `🧲 SEATED IN SOCKET [${s.id}] — Bolt to lock against gravity!`;
            break;
          }
        }
      }
      syncContextInspector();
    }
  }
});

viewer.renderer.domElement.addEventListener("pointerdown", e => {
  downPt = { x: e.clientX, y: e.clientY };
  if (ui.mode !== "select") return;
  setPtrNdc(e);
  ray.setFromCamera(ptr, viewer.camera);

  // Check if user clicked a Socket Sphere first!
  if (blockBuild) {
    const sHits = ray.intersectObjects(blockBuild.layers.sockGrp.children, true);
    if (sHits.length && sHits[0].object.userData.socketId) {
      ui.selectedSocketId = sHits[0].object.userData.socketId;
      ui.selectedBodyId = null;
      document.querySelector('[data-right-tab="context"]')?.click();
      syncAllUI();
      return;
    }
  }

  // Otherwise pick & drag a 3D Rigid Body
  const hits = ray.intersectObjects(viewer.worldRoot.children, true).filter(h => h.object.visible && h.object.isMesh && !h.object.userData.__fx && !h.object.userData.__edge);
  if (!hits.length) return;
  let cur = hits[0].object;
  while (cur && !cur.userData.bodyId) cur = cur.parent;
  if (!cur?.userData.bodyId) return;

  const body = bodies.get(cur.userData.bodyId);
  if (!body) return;
  ui.selectedBodyId = body.id;
  ui.selectedSocketId = null;
  syncAllUI();

  draggingBody = body;
  body.dragging = true;
  viewer.orbit.enabled = false;
  const camDir = new THREE.Vector3();
  viewer.camera.getWorldDirection(camDir);
  dragPlane.setFromNormalAndCoplanarPoint(camDir.negate(), hits[0].point);
  const plHit = new THREE.Vector3();
  ray.ray.intersectPlane(dragPlane, plHit);
  dragOffsetMm.subVectors(plHit, body.mesh.position);
});

viewer.renderer.domElement.addEventListener("pointerup", e => {
  if (draggingBody) {
    draggingBody.dragging = false;
    draggingBody = null;
    viewer.orbit.enabled = true;
    pushUndoPoint();
    syncAllUI();
    return;
  }
  if (Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) > 8) return;
  setPtrNdc(e);
  ray.setFromCamera(ptr, viewer.camera);

  // PLACE SOCKET MODE (Cam Bore, Balancer Bore, Oil Cooler Pad, Bolt Hole)
  if (ui.mode === "place" && blockBuild) {
    const blk = getBlockBody(); if (!blk) return;
    const hits = ray.intersectObjects(blockBuild.layers.castGrp.children, true).filter(h => h.object.isMesh && h.object.userData.drillable);
    if (!hits.length) return;
    const hit = hits[0];
    const wNorm = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
    const invBlk = blk.mesh.matrixWorld.clone().invert();
    const localPtMm = hit.point.clone().applyMatrix4(invBlk);
    const localNorm = wNorm.clone().transformDirection(invBlk).normalize();
    placeCustomSocketAt(el("place_kind").value, Units.vecMmToM(localPtMm.toArray()), localNorm.toArray());
    return;
  }

  // CONNECTION TOOL CHAIN MODE (Click Socket A -> Click Socket B)
  if (ui.mode === "connect" && blockBuild) {
    const sHits = ray.intersectObjects(blockBuild.layers.sockGrp.children, true);
    if (!sHits.length || !sHits[0].object.userData.socketId) return;
    const sid = sHits[0].object.userData.socketId;
    if (!ui.pendingLinkFromSocketId) {
      ui.pendingLinkFromSocketId = sid;
      el("drv_from").value = sid;
      el("modeBanner").textContent = `🔗 FROM [${sid}] selected — Now click target Socket B to connect & solve teeth!`;
    } else if (ui.pendingLinkFromSocketId !== sid) {
      el("drv_from").value = ui.pendingLinkFromSocketId;
      el("drv_to").value = sid;
      runSolveAndConnectUI();
      ui.pendingLinkFromSocketId = null;
    }
    return;
  }

  // BOLT / UNBOLT MODE
  if (ui.mode === "bolt") {
    const hits = ray.intersectObjects(viewer.worldRoot.children, true).filter(h => h.object.visible && h.object.isMesh && !h.object.userData.__fx);
    if (!hits.length) return;
    let cur = hits[0].object;
    while (cur && !cur.userData.bodyId && !cur.userData.socketId) cur = cur.parent;
    if (cur?.userData.socketId) {
      const s = socketReg.get(cur.userData.socketId);
      if (s && s.kind === "bolt_hole") {
        s.meta.bolted = !s.meta.bolted;
        rebuildFoundationWorld(false);
        pushUndoPoint();
        showToast(s.meta.bolted ? `Torqued bolt in ${s.id}` : `Unbolted ${s.id}`);
        return;
      }
    }
    if (cur?.userData.bodyId) {
      const b = bodies.get(cur.userData.bodyId);
      if (b && b.kind !== "engine_block") toggleBodyBolt(b);
    }
  }
});

function placeCustomSocketAt(kind, ptM, normArr) {
  const diamM = Units.mmToM(Number(el("place_diamMm").value) || 24);
  const depthM = Units.mmToM(Number(el("place_depthMm").value) || 24);

  let res, iface = "rotational", label = "";
  if (kind === "bolt_hole") {
    res = PlacementAndDrillSolver.validateBoltHole(ptM, normArr, diamM, depthM, blockBuild.geomMetaSI, socketReg.listSockets());
    iface = "structural_bolt"; label = `Bolt M${Math.round(diamM * 1000)}`;
  } else if (kind === "oil_cooler_pad") {
    res = PlacementAndDrillSolver.validateOilCoolerPad(ptM, normArr, blockBuild.geomMetaSI);
    iface = "fluid_oil"; label = "Oil Cooler Pad";
  } else {
    res = PlacementAndDrillSolver.validateLongitudinalBore(kind, ptM[1], ptM[2], diamM, blockBuild.geomMetaSI, socketReg.listSockets());
    iface = "rotational"; label = kind === "cam_bore" ? "In-Block Cam Bore" : "Balancer Shaft Bore";
  }

  solverLog.unshift({ ok: res.ok, msg: res.reason });
  if (!res.ok) {
    syncAllUI();
    showToast(`REJECTED: ${res.reason}`);
    return null;
  }

  const sock = socketReg.addSocket({
    label, kind, physicsInterface: iface,
    localPos_m: ptM, axis: normArr, bore_m: diamM, custom: true,
    meta: { depth_m: depthM, bolted: false }
  });
  ui.selectedSocketId = sock.id;
  ui.selectedBodyId = null;
  rebuildFoundationWorld(false);
  pushUndoPoint();
  document.querySelector('[data-right-tab="context"]')?.click();
  showToast(`Placed ${sock.label} (${sock.id}) — See compatible parts on right panel!`);
  return sock;
}

function toggleBodyBolt(b, force = null) {
  b.bolted = force !== null ? force : !b.bolted;
  if (b.mesh.userData.boltGrp) b.mesh.userData.boltGrp.visible = b.bolted;
  if (!b.bolted) b.vel_m_s[1] = -0.02;
  else { b.vel_m_s = [0, 0, 0]; b.rotVel_rad_s = [0, 0, 0]; }
  pushUndoPoint();
  syncAllUI();
  showToast(b.bolted ? `Bolted ${b.name}` : `Unbolted ${b.name} — Gravity Active!`);
}

function runSolveAndConnectUI() {
  const fromId = el("drv_from").value;
  const toId = el("drv_to").value;
  const driveType = el("drv_type").value;
  const z1 = Number(el("drv_z1").value) || 24;
  const z2 = Number(el("drv_z2").value) || 48;
  const ratio = Number(el("drv_ratio").value) || (z2 / z1);
  const pitchOrMod_mm = Number(el("drv_pitchMm").value) || 2.5;
  const dirA = Number(el("drv_dirA").value) || -1;
  const desiredDirMode = el("drv_dirMode").value;
  const autoIdler = el("drv_autoIdler").checked;

  try {
    const link = socketReg.createLink({ fromSocketId: fromId, toSocketId: toId, linkKind: "rotational", driveType, z1, z2, targetRatio: ratio, pitchOrMod_mm, dirA, desiredDirMode, autoIdler });
    viewer.rebuildDriveLinks3D(socketReg, getBlockBody()?.mesh);
    el("drvSolverResult").innerHTML = `<div class="val-item pass mono">${link.solved.summary}</div>`;
    pushUndoPoint();
    syncAllUI();
    showToast(`Connected ${fromId} → ${toId} (${driveType.toUpperCase()})`);
  } catch (err) {
    el("drvSolverResult").innerHTML = `<div class="val-item fail mono">${err.message}</div>`;
    showToast(err.message);
  }
}

/* =========================================================================
   6. EVENT WIRING (TOOLBAR, CONFIG, CUTAWAY, KEYBOARD SHORTCUTS, BACKEND API)
   ========================================================================= */
el("modeSelect").addEventListener("click", () => setMode("select"));
el("modePlace").addEventListener("click", () => setMode("place"));
el("modeConnect").addEventListener("click", () => setMode("connect"));
el("modeBolt").addEventListener("click", () => setMode("bolt"));

el("btnUndo").addEventListener("click", () => { const s = history.undo(); if (s) { restoreSnapshot(s); showToast("Undo"); } else showToast("Nothing to undo"); });
el("btnRedo").addEventListener("click", () => { const s = history.redo(); if (s) { restoreSnapshot(s); showToast("Redo"); } else showToast("Nothing to redo"); });

el("btnCopy").addEventListener("click", () => {
  if (ui.selectedSocketId) {
    const s = socketReg.get(ui.selectedSocketId);
    if (s && s.custom) { history.copyItem({ type: "socket", data: s }); showToast(`Copied socket ${s.id}`); return; }
  }
  showToast("Select a custom socket (Cam, Balancer, Oil Cooler, Bolt Hole) to copy");
});
el("btnPaste").addEventListener("click", () => {
  const clip = history.getClipboard();
  if (!clip || clip.type !== "socket") return showToast("Clipboard empty");
  const d = clip.data;
  // Paste with smart mirrored Z (for dual balancer!) or +X offset for holes/coolers
  const nextPos = d.kind === "balancer_bore" || d.kind === "cam_bore"
    ? [d.localPos_m[0], d.localPos_m[1], -d.localPos_m[2]]
    : [d.localPos_m[0] + 0.032, d.localPos_m[1], d.localPos_m[2]];
  el("place_diamMm").value = String(Units.mToMm(d.bore_m).toFixed(1));
  placeCustomSocketAt(d.kind, nextPos, d.axis);
});
el("btnClear").addEventListener("click", () => {
  socketReg.clearAll();
  solverLog = [];
  ui.selectedSocketId = null; ui.selectedBodyId = null;
  physics.resetDamage();
  rebuildFoundationWorld(true);
  pushUndoPoint();
  showToast("Cleared custom sockets & drive links — Foundation reset");
});

el("btnQuickPlaceCoord").addEventListener("click", () => {
  const kind = el("place_kind").value;
  const x = Number(el("place_xMm").value) || 0;
  const y = Number(el("place_yMm").value) || 92;
  const z = Number(el("place_zMm").value) || -68;
  const norm = kind === "oil_cooler_pad" ? [0, 0, z >= 0 ? 1 : -1] : [1, 0, 0];
  placeCustomSocketAt(kind, Units.vecMmToM([x, y, z]), norm);
});

el("btnSolveCreateLink").addEventListener("click", runSolveAndConnectUI);
el("linksListHost").addEventListener("click", e => {
  const del = e.target.closest("[data-dellink]");
  if (!del) return;
  socketReg.removeLink(del.dataset.dellink);
  viewer.rebuildDriveLinks3D(socketReg, getBlockBody()?.mesh);
  pushUndoPoint();
  syncAllUI();
});

el("socketsListHost").addEventListener("click", e => {
  const del = e.target.closest("[data-delsock]");
  if (del) { socketReg.removeSocket(del.dataset.delsock); rebuildFoundationWorld(false); pushUndoPoint(); return; }
  const row = e.target.closest("[data-sid]");
  if (row) { ui.selectedSocketId = row.dataset.sid; ui.selectedBodyId = null; document.querySelector('[data-right-tab="context"]')?.click(); syncAllUI(); }
});
el("bodiesListHost").addEventListener("click", e => {
  const del = e.target.closest("[data-delbody]");
  if (del) { removeBody(del.dataset.delbody); pushUndoPoint(); return; }
  const row = e.target.closest("[data-bid]");
  if (row) { ui.selectedBodyId = row.dataset.bid; ui.selectedSocketId = null; syncAllUI(); }
});

el("ctxCompatList").addEventListener("click", e => {
  const btn = e.target.closest("[data-attach-type]");
  if (!btn || !ui.selectedSocketId) return;
  const sock = socketReg.get(ui.selectedSocketId);
  if (sock) attachLaneModuleToSocket(sock, btn.dataset.attachType, true);
});
el("btnSockStartLink").addEventListener("click", () => {
  if (!ui.selectedSocketId) return;
  setMode("connect");
  ui.pendingLinkFromSocketId = ui.selectedSocketId;
  el("drv_from").value = ui.selectedSocketId;
  el("modeBanner").textContent = `🔗 FROM [${ui.selectedSocketId}] — Click target Socket B!`;
});
el("btnSockDelete").addEventListener("click", () => {
  if (!ui.selectedSocketId) return;
  socketReg.removeSocket(ui.selectedSocketId);
  ui.selectedSocketId = null;
  rebuildFoundationWorld(false);
  pushUndoPoint();
});

["sock_x", "sock_y", "sock_z"].forEach((id, idx) => {
  el(id).addEventListener("change", e => {
    const s = ui.selectedSocketId ? socketReg.get(ui.selectedSocketId) : null;
    if (!s || !s.custom) return;
    s.localPos_m[idx] = Units.mmToM(Number(e.target.value) || 0);
    rebuildFoundationWorld(false);
    pushUndoPoint();
  });
});

el("btnPartBolt").addEventListener("click", () => { const b = bodies.get(ui.selectedBodyId); if (b && b.kind !== "engine_block") toggleBodyBolt(b, true); });
el("btnPartUnbolt").addEventListener("click", () => { const b = bodies.get(ui.selectedBodyId); if (b && b.kind !== "engine_block") toggleBodyBolt(b, false); });
el("btnPartRemove").addEventListener("click", () => { if (ui.selectedBodyId && bodies.get(ui.selectedBodyId)?.kind !== "engine_block") { removeBody(ui.selectedBodyId); pushUndoPoint(); } });

// Add Part buttons
el("btnAddLiner").addEventListener("click", () => {
  const free = socketReg.listSockets().find(s => s.kind === "bore_seat" && !s.attachedPartId) || socketReg.listSockets().find(s => s.kind === "bore_seat");
  if (free) attachLaneModuleToSocket(free, cfg.linerType, true);
});
el("btnAddCap").addEventListener("click", () => {
  const free = socketReg.listSockets().find(s => s.kind === "main_cap" && !s.attachedPartId) || socketReg.listSockets().find(s => s.kind === "main_cap");
  if (free) { attachLaneModuleToSocket(free, "main_cap", true); showToast("Spawned UNBOLTED Main Cap (Gravity Active!)"); }
});
el("btnAddMount").addEventListener("click", () => {
  const free = socketReg.listSockets().find(s => s.kind === "engine_mount" && !s.attachedPartId);
  if (free) attachLaneModuleToSocket(free, "engine_mount", true);
  else showToast("Both Left & Right Mounts already mounted");
});
el("btnBoltAll").addEventListener("click", () => {
  for (const b of bodies.values()) if (b.kind !== "engine_block") { b.bolted = true; b.vel_m_s = [0,0,0]; b.rotVel_rad_s = [0,0,0]; if (b.mesh.userData.boltGrp) b.mesh.userData.boltGrp.visible = true; }
  pushUndoPoint(); syncAllUI(); showToast("All fasteners torqued");
});
el("btnUnboltAll").addEventListener("click", () => {
  for (const b of bodies.values()) if (b.kind !== "engine_block") { b.bolted = false; b.vel_m_s[1] = -0.02; if (b.mesh.userData.boltGrp) b.mesh.userData.boltGrp.visible = false; }
  pushUndoPoint(); syncAllUI(); showToast("Unbolted ALL — Watch gravity!");
});

// Block config input bindings
document.querySelectorAll('[id^="cfg_"]').forEach(inp => {
  inp.addEventListener("change", () => {
    const k = inp.id.replace("cfg_", "");
    cfg[k] = inp.type === "checkbox" ? inp.checked : (inp.type === "number" ? Number(inp.value) : inp.value);
    rebuildFoundationWorld(true);
    pushUndoPoint();
  });
});

// Environment & Physics input bindings
el("env_gravity").addEventListener("input", e => { env.gravity_m_s2 = Number(e.target.value); el("lbl_g").textContent = `${env.gravity_m_s2.toFixed(2)} m/s²`; });
el("btnEarthG").addEventListener("click", () => { env.gravity_m_s2 = 9.81; el("env_gravity").value = "9.81"; el("lbl_g").textContent = "9.81 m/s²"; });
el("btnZeroG").addEventListener("click", () => { env.gravity_m_s2 = 0; el("env_gravity").value = "0"; el("lbl_g").textContent = "0.00 m/s²"; });
el("env_patm").addEventListener("input", e => { env.atm_pressure_Pa = Number(e.target.value) * 1e3; el("lbl_patm").textContent = `${Number(e.target.value).toFixed(1)} kPa`; });
el("env_tamb").addEventListener("input", e => { env.ambient_temp_K = Units.cToK(Number(e.target.value)); el("lbl_tamb").textContent = `${e.target.value} °C`; });
el("env_mountType").addEventListener("change", e => { env.mount_type = e.target.value; rebuildFoundationWorld(false); });

el("sim_rpm").addEventListener("input", e => { physics.inputs.omegaCrank_rad_s = Units.rpmToRadS(Number(e.target.value)); el("lbl_rpm").textContent = `${e.target.value} RPM`; });
el("sim_pmax").addEventListener("input", e => { physics.inputs.peakCylPress_Pa = Units.barToPa(Number(e.target.value)); el("lbl_pmax").textContent = `${e.target.value} bar`; });
el("sim_pwat").addEventListener("input", e => { physics.inputs.coolantPress_Pa = Units.barToPa(Number(e.target.value)); el("lbl_pwat").textContent = `${e.target.value} bar`; });
el("sim_twat").addEventListener("input", e => { physics.inputs.coolantTempIn_K = Units.cToK(Number(e.target.value)); el("lbl_twat").textContent = `${e.target.value} °C`; });
el("sim_toil").addEventListener("input", e => { physics.inputs.oilTemp_K = Units.cToK(Number(e.target.value)); el("lbl_toil").textContent = `${e.target.value} °C`; });

function repairAll() {
  physics.resetDamage();
  physics.inputs.peakCylPress_Pa = Units.barToPa(95);
  el("sim_pmax").value = "95"; el("lbl_pmax").textContent = "95 bar";
  el("crashBanner").style.display = "none";
  if (blockBuild) viewer.rebuildCracks(blockBuild.layers.crackGrp, blockBuild.geomMetaSI, 0);
  const blk = getBlockBody();
  if (blk && blockBuild) { blk.pos_m = [0, blockBuild.geomMetaSI.nominalCrankY_m, 0]; blk.rot_rad = [0, 0, 0]; blk.vel_m_s = [0, 0, 0]; }
  el("btnBoltAll").click();
}
el("btnOverboost").addEventListener("click", () => {
  physics.inputs.omegaCrank_rad_s = Units.rpmToRadS(5500); el("sim_rpm").value = "5500"; el("lbl_rpm").textContent = "5500 RPM";
  physics.inputs.peakCylPress_Pa = Units.barToPa(240); el("sim_pmax").value = "240"; el("lbl_pmax").textContent = "240 bar";
  ui.overlayMode = "stress"; el("overlayModeSel").value = "stress";
  showToast("🔥 Overboost 240 bar — Testing structural yield!");
});
el("btnRepairInline").addEventListener("click", repairAll);
el("btnRepairReset").addEventListener("click", repairAll);
el("btnCrashRepair").addEventListener("click", repairAll);

el("viewModeSel").addEventListener("change", e => { ui.viewMode = e.target.value; rebuildFoundationWorld(false); });
el("overlayModeSel").addEventListener("change", e => { ui.overlayMode = e.target.value; });
el("btnIblToggle").addEventListener("click", () => { viewer.setIBL(!viewer.iblEnabled); el("btnIblToggle").classList.toggle("active", viewer.iblEnabled); });
el("btnEdgesToggle").addEventListener("click", () => { viewer.setEdges(!viewer.edgesOn); el("btnEdgesToggle").classList.toggle("active", viewer.edgesOn); });
el("btnSimToggle").addEventListener("click", () => {
  ui.simRunning = !ui.simRunning;
  el("btnSimToggle").textContent = ui.simRunning ? "⏸ Sim" : "▶ Sim";
  el("btnSimToggle").className = `btn btn-sm ${ui.simRunning ? "btn-green active" : "btn-orange"}`;
});
el("vis_sockets").addEventListener("change", e => { if (blockBuild) blockBuild.layers.sockGrp.visible = e.target.checked; });

// Cutaway Drawer
const cut = { open: false, x: { on: false, pos: 0, s: -1 }, y: { on: false, pos: 260, s: -1 }, z: { on: false, pos: 0, s: -1 } };
const cPlanes = { x: new THREE.Plane(), y: new THREE.Plane(), z: new THREE.Plane() };
function updateCut() {
  const act = [];
  if (cut.x.on) { cPlanes.x.set(new THREE.Vector3(cut.x.s, 0, 0), -cut.x.s * cut.x.pos); act.push(cPlanes.x); }
  if (cut.y.on) { cPlanes.y.set(new THREE.Vector3(0, cut.y.s, 0), -cut.y.s * cut.y.pos); act.push(cPlanes.y); }
  if (cut.z.on) { cPlanes.z.set(new THREE.Vector3(0, 0, cut.z.s), -cut.z.s * cut.z.pos); act.push(cPlanes.z); }
  viewer.renderer.clippingPlanes = act;
  viewer.worldRoot.traverse(c => { if (c.isMesh && !c.userData.__edge && c.material) (Array.isArray(c.material) ? c.material : [c.material]).forEach(m => { m.side = act.length ? THREE.DoubleSide : THREE.FrontSide; }); });
}
el("cutawayHud").innerHTML = `
  <div style="display:flex;justify-content:space-between;margin-bottom:6px;border-bottom:1px solid var(--border);padding-bottom:4px;">
    <strong style="color:var(--cyan);font-size:11px;">✂ SECTION CUTAWAY</strong>
    <button class="btn btn-sm" id="btnCloseCut" style="padding:1px 6px;">✕</button>
  </div>
  ${["x","y","z"].map(ax => `<div style="margin-bottom:6px;"><div style="display:flex;justify-content:space-between;font-size:10px;"><label><input type="checkbox" id="cEn_${ax}"/> ${ax.toUpperCase()}</label><div><span class="mono" id="cVal_${ax}">${cut[ax].pos}mm</span> <button class="btn btn-sm" id="cFl_${ax}" style="padding:1px 5px;font-size:9px;">⇄</button></div></div><input type="range" id="cRn_${ax}" min="-350" max="450" step="2" value="${cut[ax].pos}"/></div>`).join("")}
  <button class="btn btn-sm btn-danger btn-full" id="btnCutRst">Reset</button>`;
["x","y","z"].forEach(ax => {
  el(`cEn_${ax}`).addEventListener("change", e => { cut[ax].on = e.target.checked; updateCut(); });
  el(`cRn_${ax}`).addEventListener("input", e => { cut[ax].pos = Number(e.target.value); el(`cVal_${ax}`).textContent = `${cut[ax].pos}mm`; if (!cut[ax].on) { cut[ax].on = true; el(`cEn_${ax}`).checked = true; } updateCut(); });
  el(`cFl_${ax}`).addEventListener("click", () => { cut[ax].s *= -1; updateCut(); });
});
el("btnCutRst").addEventListener("click", () => { ["x","y","z"].forEach(ax => { cut[ax].on = false; el(`cEn_${ax}`).checked = false; }); updateCut(); });
el("btnCutawayToggle").addEventListener("click", () => { cut.open = !cut.open; el("cutawayHud").style.display = cut.open ? "block" : "none"; el("btnCutawayToggle").classList.toggle("active", cut.open); });
el("btnCloseCut").addEventListener("click", () => { cut.open = false; el("cutawayHud").style.display = "none"; el("btnCutawayToggle").classList.remove("active"); });

// External Config Loader & Export
function loadExternalConfig(raw) {
  const s = raw.engine || raw.block || raw;
  const mapN = (k, ...alts) => { for (const a of alts) if (s[a] !== undefined && Number.isFinite(Number(s[a]))) { cfg[k] = Number(s[a]); return; } };
  if (s.config_name || s.engine_name || raw.name) cfg.config_name = String(s.config_name || s.engine_name || raw.name);
  if (s.layout) cfg.layout = s.layout;
  mapN("cylCount", "cylCount", "cylinders", "n_cyl");
  mapN("boreMm", "boreMm", "bore", "bore_mm");
  mapN("strokeMm", "strokeMm", "stroke", "stroke_mm");
  mapN("boreSpacingMm", "boreSpacingMm", "boreSpacing", "bore_spacing_mm");
  mapN("deckHeightMm", "deckHeightMm", "deckHeight", "deck_height_mm");
  mapN("skirtDepthMm", "skirtDepthMm", "skirtDepth", "skirt_depth_mm");
  mapN("mainBoreMm", "mainBoreMm", "mainBore", "main_bore_mm");
  if (s.material && METAL_ALLOYS[s.material]) cfg.material = s.material;
  if (s.timingPlatePos) cfg.timingPlatePos = s.timingPlatePos;
  rebuildFoundationWorld(true);
  pushUndoPoint();
  showToast(`Loaded external config: ${cfg.config_name}`);
}

el("btnApplyCfg").addEventListener("click", () => { try { loadExternalConfig(JSON.parse(el("cfgJsonBox").value)); } catch (e) { showToast(e.message); } });
el("btnSyncCfg").addEventListener("click", () => { el("cfgJsonBox").value = JSON.stringify(cfg, null, 2); });
el("btnImportCfg").addEventListener("click", () => { el("hiddenCfgInput").value = ""; el("hiddenCfgInput").click(); });
el("hiddenCfgInput").addEventListener("change", e => {
  const f = e.target.files?.[0]; if (!f) return;
  const r = new FileReader(); r.onload = ev => { try { loadExternalConfig(JSON.parse(ev.target.result)); } catch (err) { showToast(err.message); } }; r.readAsText(f);
});
function dl(blob, fn) { const u = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = u; a.download = fn; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1500); }
el("btnExportCfg").addEventListener("click", () => dl(new Blob([JSON.stringify(cfg, null, 2)], { type: "application/json" }), `${cfg.config_name}.json`));
el("btnExportManifest").addEventListener("click", () => dl(new Blob([JSON.stringify({ standard: COORD_STANDARD, config: cfg, sockets: socketReg.exportState(), physics_SI: physics.state }, null, 2)], { type: "application/json" }), `${cfg.config_name}_sockets.json`));
const doGlb = () => viewer.exportWorldGlb(getBlockBody()?.mesh, [...bodies.values()], cfg.config_name).then(buf => { dl(new Blob([buf], { type: "model/gltf-binary" }), `${cfg.config_name}.glb`); showToast(`Exported ${cfg.config_name}.glb (${(buf.byteLength/1024).toFixed(1)} KB, m)`); });
el("btnExportGlbTop").addEventListener("click", () => doGlb().catch(e => showToast(e.message)));
el("btnExportGlb").addEventListener("click", () => doGlb().catch(e => showToast(e.message)));

el("btnIoPush").addEventListener("click", () => {
  try { Object.assign(physics.inputs, JSON.parse(el("ioInJson").value)); showToast("Pushed SI physics inputs"); }
  catch (e) { showToast(e.message); }
});
el("btnIoSync").addEventListener("click", () => {
  el("ioInJson").value = JSON.stringify(physics.inputs, null, 2);
  el("ioOutJson").textContent = JSON.stringify(physics.state, null, 2);
});

document.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => viewer.setCameraPreset(b.dataset.view)));
const wireTabs = (attr) => document.querySelectorAll(`[data-${attr}]`).forEach(tab => tab.addEventListener("click", () => {
  const k = tab.dataset[attr.replace(/-([a-z])/g, (_, c) => c.toUpperCase())];
  document.querySelectorAll(`[data-${attr}]`).forEach(t => t.classList.toggle("active", t === tab));
  tab.closest("aside").querySelectorAll(".pane-section").forEach(s => s.classList.toggle("active", s.id.toLowerCase() === `tab${k}`.toLowerCase()));
}));
wireTabs("left-tab"); wireTabs("right-tab");
document.querySelectorAll("[data-mob]").forEach(b => b.addEventListener("click", () => {
  const t = b.dataset.mob;
  document.querySelectorAll("[data-mob]").forEach(x => x.classList.toggle("active", x === b));
  el("panelLeft").classList.toggle("mob-open", t === "left");
  el("panelRight").classList.toggle("mob-open", t === "right");
}));

window.addEventListener("keydown", e => {
  if (["INPUT", "SELECT", "TEXTAREA"].includes((e.target?.tagName || "").toUpperCase())) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); el("btnUndo").click(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); el("btnRedo").click(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") { e.preventDefault(); el("btnCopy").click(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") { e.preventDefault(); el("btnPaste").click(); }
  else if (e.key === "1") setMode("select");
  else if (e.key === "2") setMode("place");
  else if (e.key === "3") setMode("connect");
  else if (e.key === "4") setMode("bolt");
});

/* =========================================================================
   7. MAIN SIMULATION LOOP (PURE SI PHYSICS -> BOUNDARY ADAPTER -> 3D VIEW)
   ========================================================================= */
let lastMs = performance.now();
function tick(now) {
  requestAnimationFrame(tick);
  const dt = clamp((now - lastMs) / 1000, 0.001, 0.035);
  lastMs = now;

  const blk = getBlockBody();
  if (ui.simRunning && !document.hidden && blk && blockBuild) {
    const hasCoolerAttached = socketReg.listSockets().some(s => s.kind === "oil_cooler_pad" && s.assignedModuleType === "oil_cooler");
    const res = physics.step(dt, {
      bodies: [...bodies.values()],
      blockBody: blk,
      blockSpec: blockBuild.geomMetaSI,
      driveLinks: socketReg.listLinks(),
      sockets: socketReg.listSockets(),
      hasCoolerAttached
    });

    // Crash impulse: blow main caps off!
    if (res.justCrashed) {
      viewer.rebuildCracks(blockBuild.layers.crackGrp, blockBuild.geomMetaSI, 1.0);
      for (const b of bodies.values()) {
        if (b.kind === "main_cap" && b.bolted) {
          b.bolted = false;
          if (b.mesh.userData.boltGrp) b.mesh.userData.boltGrp.visible = false;
          b.vel_m_s = [(Math.random()-0.5)*0.16, -0.26, (Math.random()-0.5)*0.16];
          b.rotVel_rad_s = [(Math.random()-0.5)*4, 0, (Math.random()-0.5)*4];
        }
      }
      el("crashReasonText").textContent = res.crashReason;
      el("crashBanner").style.display = "block";
      syncAllUI();
    } else if (res.damage01 > 0.1) {
      viewer.rebuildCracks(blockBuild.layers.crackGrp, blockBuild.geomMetaSI, res.damage01);
    }

    // Sync SI physics poses -> Three.js presentation mm space
    blk.mesh.position.set(...Units.vecMToMm(blk.pos_m));
    blk.mesh.rotation.set(blk.rot_rad[0], blk.rot_rad[1], blk.rot_rad[2]);
    blk.mesh.updateMatrixWorld(true);

    for (const b of bodies.values()) {
      if (b === blk) continue;
      if (b.bolted && b.socketId) {
        const s = socketReg.get(b.socketId);
        if (s) {
          if (b.kind === "engine_mount") {
            b.pos_m = [0, env.pedestal_height_m, s.localPos_m[2]];
            b.mesh.position.set(...Units.vecMToMm(b.pos_m));
          } else {
            const wPtMm = new THREE.Vector3(...Units.vecMToMm(s.localPos_m)).applyMatrix4(blk.mesh.matrixWorld);
            b.mesh.position.copy(wPtMm);
            b.pos_m = Units.vecMmToM(wPtMm.toArray());
            if (b.kind === "liner") {
              b.mesh.quaternion.copy(blk.mesh.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(s.meta.tiltX || 0, 0, 0)));
            } else {
              b.mesh.quaternion.copy(blk.mesh.quaternion);
            }
          }
        }
      } else {
        b.mesh.position.set(...Units.vecMToMm(b.pos_m));
        b.mesh.rotation.set(b.rot_rad[0], b.rot_rad[1], b.rot_rad[2]);
      }
    }

    // Animate 3D Oil & Water Pipe Particles + Drive Gears/Belts/Chains + Leak FX
    const fl = res.fluids;
    if (fl) {
      const oilSpd = clamp(Units.m3SToLMin(fl.oil.flow_m3_s) / 20, 0.05, 2.8);
      for (const s of blockBuild.streams.oil) {
        const attr = s.points.geometry.attributes.position;
        for (let i = 0; i < s.phases.length; i++) {
          s.phases[i] = (s.phases[i] + dt * 0.45 * oilSpd) % 1.0;
          const pt = s.curve.getPoint(s.phases[i]); attr.setXYZ(i, pt.x, pt.y, pt.z);
        }
        attr.needsUpdate = true;
      }
      const watSpd = clamp(Units.m3SToLMin(fl.water.flow_m3_s) / 48, 0.05, 2.8);
      const hotN = clamp((Units.kToC(physics.inputs.coolantTempIn_K) - 60) / 60, 0, 1);
      const wCol = new THREE.Color().lerpColors(new THREE.Color(0x38bdf8), new THREE.Color(0xf97316), hotN);
      for (const s of blockBuild.streams.water) {
        s.tMat.color.copy(wCol); s.pMat.color.copy(wCol);
        const attr = s.points.geometry.attributes.position;
        for (let i = 0; i < s.phases.length; i++) {
          s.phases[i] = (s.phases[i] + dt * 0.38 * watSpd) % 1.0;
          const pt = s.curve.getPoint(s.phases[i]); attr.setXYZ(i, pt.x, pt.y, pt.z);
        }
        attr.needsUpdate = true;
      }
      for (const jm of blockBuild.jacketMeshes) { jm.material.color.copy(wCol); jm.material.emissive.copy(wCol); }
      viewer.stepLeakSpray(dt, fl.water.leaking, blk.mesh, blockBuild.geomMetaSI);
    }

    viewer.stepDriveAnimations(dt, blk.mesh);

    // Stress / Thermal Overlay
    const alloy = METAL_ALLOYS[cfg.material] || METAL_ALLOYS.cast_iron_gg25;
    if (ui.overlayMode === "stress") {
      const sN = clamp(Math.max(res.hoopStress_Pa * 0.65, res.webStress_Pa) / alloy.yield_Pa, 0, 1.2);
      blockBuild.materials.castMat.color.setHSL(0.60 - Math.min(1, sN) * 0.60, 0.88, 0.48);
    } else if (ui.overlayMode === "thermal") {
      const tN = clamp((Units.kToC(physics.inputs.coolantTempIn_K) - 40) / 100, 0, 1);
      blockBuild.materials.castMat.color.setHSL(0.62 - tN * 0.60, 0.90, 0.48);
    } else {
      blockBuild.materials.castMat.color.set(alloy.color);
    }

    // Telemetry Readouts (Boundary conversion SI -> UI display)
    el("hudMass").textContent = `${res.totalMass_kg.toFixed(1)} kg`;
    el("hudSF").textContent = res.safetyFactor.toFixed(2);
    el("hudState").textContent = res.status;
    el("vpStateBadge").textContent = `${res.status} • ${Math.round(res.damage01 * 100)}% DMG`;
    el("vpStateBadge").className = `badge ${res.crashed ? "badge-red" : (res.status === "NOMINAL" ? "badge-green" : "badge-orange")}`;

    el("kpi_weight").textContent = `${res.totalMass_kg.toFixed(1)} kg (${res.totalWeight_N.toFixed(0)} N)`;
    el("kpi_rho").textContent = `${env.getAirDensityKgM3().toFixed(3)} kg/m³`;
    el("kpi_fL").textContent = `${res.mountForceL_N.toFixed(0)} N`;
    el("kpi_fR").textContent = `${res.mountForceR_N.toFixed(0)} N`;
    el("worldInertiaBox").textContent =
      `Ixx: ${res.inertia_kg_m2.Ixx} | Iyy: ${res.inertia_kg_m2.Iyy} | Izz: ${res.inertia_kg_m2.Izz} kg·m²\n` +
      `CG Z: ${Units.mToMm(res.cgZ_m).toFixed(2)} mm | Vib Freq: ${res.vibrationFreq_Hz.toFixed(1)} Hz`;

    el("kpi_stress").textContent = `${(res.hoopStress_Pa*1e-6).toFixed(0)} / ${(res.webStress_Pa*1e-6).toFixed(0)} MPa`;
    el("kpi_sf").textContent = `${res.safetyFactor.toFixed(2)}× (${Math.round(res.damage01*100)}%)`;
    el("kpi_oil").textContent = `${Units.paToBar(fl.oil.supply_Pa).toFixed(1)}→${Units.paToBar(fl.oil.rear_Pa).toFixed(1)} bar`;
    el("kpi_wat").textContent = fl.water.leaking ? `LEAK ${Units.m3SToLMin(fl.water.leak_m3_s).toFixed(1)} L/m!` : `${Units.m3SToLMin(fl.water.flow_m3_s).toFixed(1)} L/m`;
    el("physicsDetailBox").textContent =
      `OIL  : ${Units.m3SToLMin(fl.oil.flow_m3_s).toFixed(1)} L/m | Re=${Math.round(fl.oil.reynolds)} (${fl.oil.regime}) | Cooler: ${fl.oil.cooler_active ? (fl.oil.cooler_rejection_W/1000).toFixed(2)+" kW" : "OFF"}\n` +
      `BORE : CTE ΔD = +${(res.boreExpansion_m * 1e6).toFixed(1)} µm | Links: ${res.driveKinematics.length}\n` +
      res.driveKinematics.map(k => `DRIVE ${k.id}: ω2=${Units.radSToRpm(k.omegaB_rad_s).toFixed(0)} RPM | τ2=${k.torqueB_Nm.toFixed(1)} Nm | F=${k.tension_N.toFixed(0)} N`).join("\n");

    el("hudTelemetry").textContent =
      `SI CORE | g=${env.gravity_m_s2.toFixed(2)} | ρ=${env.getAirDensityKgM3().toFixed(2)} | OIL ${Units.paToBar(fl.oil.supply_Pa).toFixed(1)}b | WAT ${Units.m3SToLMin(fl.water.flow_m3_s).toFixed(1)}L/m | DRIVE LINKS: ${res.driveKinematics.length}`;

    if (el("tabIo").classList.contains("active")) el("ioOutJson").textContent = JSON.stringify(physics.state, null, 2);
  }

  viewer.render();
}

// Public Modular Plugin & Backend Physics Bridge
window.HMFoundation = Object.freeze({
  COORD_STANDARD,
  env, physics, socketReg, laneReg,
  registerPartModule: (type, builderFn, meta) => laneReg.registerModule(type, builderFn, meta),
  loadConfig: (jsonObj) => loadExternalConfig(jsonObj),
  pushSIInput: (patch) => { Object.assign(physics.inputs, patch); return physics.state; },
  getSIOutput: () => structuredClone(physics.state)
});

// Boot Foundation Phase 1
rebuildFoundationWorld(true);
pushUndoPoint();
viewer.focusOnWorld();
el("ioInJson").value = JSON.stringify(physics.inputs, null, 2);
requestAnimationFrame(tick);
showToast("HM Foundation Phase 1 (ES Modules) Ready — Try 🎯 Place Socket & 🔗 Link Chain!");
