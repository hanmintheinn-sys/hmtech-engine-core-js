// src/ui/connect.js — CONNECT MODE (Part 3): click socket A, click
// socket B, link. 5th mode button + key 5 (workbench.html). Info only
// on click; labels + values only, no prose, no emojis.
//
// Flow: a click on a seat mesh (guide ring / mount pad, tagged with
// userData.socketId by block-builder.js) arms socket A and shows the
// highlight ring; a second click arms socket B and opens the link form
// (kind + teeth A/B); Create stores the link (L_001, ...) in the live
// registry and draws a THREE.Line between the two seat world positions.
// Click a link line -> info (kind · ratio · direction) + Delete.
// Leaving connect mode (hm-mode event, detail != "connect") clears the
// pending pick. The teeth solver owns ratio/direction/mesh; this module
// owns only the clicks, the form, and the lines.

import * as THREE from "three";
import { el } from "../utils.js";
import { appState } from "../state.js";
import { worldState } from "../physics/world-state.js";
import { BLOCK_PHYSICS_PARAMS } from "../physics/parameters.js";
import { pushHistory } from "../builder/history.js";
import { syncUndoRedoButtons } from "./history-ui.js";
import {
  createLink, addLink, removeLink, getLink, listLinks,
  seatSocketsFromMeta
} from "../physics/socket-links.js";

export const connectState = { pendingA: null, pendingB: null, selectedLinkId: null };

let highlight = null; // THREE.Mesh named "ConnectHighlight"
let linksGroup = null; // THREE.Group named "SocketLinks"

// The connectable seats of the built block: bore on the deck
// (deckCenter — the seat sits on the deck, not at the bore base),
// caps at the main saddles, mounts at the pads. Each carries its SI
// kind from the D7(a) seat wiring (bore pipe, cap/mount gear).
// Part 4: drilled holes with a socket (cam/balancer holes — gear) and
// the timing gear plate seat (when a plate is placed) are seats too.
export function allSeats() {
  const bm = appState.buildState?.blockMeta ?? null;
  if (!bm) return [];
  const si = seatSocketsFromMeta(bm);
  const seats = [];
  for (const b of bm.boreSockets) {
    seats.push({ id: b.id, kind: "bore", siKind: si[b.id].kind, localPos: b.deckCenter.clone() });
  }
  for (const c of bm.capSockets) {
    seats.push({ id: c.id, kind: "cap", siKind: si[c.id].kind, localPos: c.localPos.clone() });
  }
  for (const m of bm.mountSockets) {
    seats.push({ id: m.id, kind: "mount", siKind: si[m.id].kind, localPos: m.localPos.clone() });
  }
  for (const h of worldState.drilledHoles) {
    if (h.socketId && h.socketKind) {
      seats.push({ id: h.socketId, kind: "hole", siKind: h.socketKind, localPos: h.localPos.clone() });
    }
  }
  if (appState.plateSeat) {
    const p = appState.plateSeat;
    seats.push({ id: p.id, kind: "plate", siKind: p.kind, localPos: new THREE.Vector3(p.localPos.x, p.localPos.y, p.localPos.z) });
  }
  return seats;
}

function seatById(id) {
  return allSeats().find((s) => s.id === id) ?? null;
}

function seatWorldPos(seat) {
  return appState.blockRoot.localToWorld(seat.localPos.clone());
}

function ensureHighlight() {
  if (highlight) return highlight;
  highlight = new THREE.Mesh(
    new THREE.RingGeometry(30, 34, 32),
    new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
  );
  highlight.name = "ConnectHighlight";
  highlight.rotation.x = -Math.PI / 2;
  highlight.visible = false;
  appState.scene.add(highlight);
  return highlight;
}

function showHighlight(id) {
  const seat = seatById(id);
  if (!seat) return;
  const hl = ensureHighlight();
  hl.position.copy(seatWorldPos(seat));
  hl.visible = true;
}

function hideHighlight() {
  if (highlight) highlight.visible = false;
}

function hideLinkForm() {
  el("linkForm").style.display = "none";
  el("linkStatus").textContent = "";
}

function hideLinkInfo() {
  el("linkInfo").style.display = "none";
  connectState.selectedLinkId = null;
}

export function clearPending() {
  connectState.pendingA = null;
  connectState.pendingB = null;
  hideHighlight();
  hideLinkForm();
}

// Pick a seat: first pick arms A ("a"), picking A again clears
// ("cleared"), a second distinct pick arms B and opens the form ("form").
export function pickSeat(id) {
  if (connectState.pendingA === id) {
    clearPending();
    return "cleared";
  }
  if (connectState.pendingA === null) {
    connectState.pendingA = id;
    hideLinkInfo();
    showHighlight(id);
    return "a";
  }
  connectState.pendingB = id;
  el("linkFormTitle").textContent = `LINK ${connectState.pendingA} -> ${connectState.pendingB}`;
  el("linkForm").style.display = "block";
  el("linkStatus").textContent = "";
  return "form";
}

// Create the pending link from the form fields (kind + teeth A/B).
// Returns { ok, link } on success, { ok: false, reason } on failure —
// a failed create stores nothing and leaves the form open.
export function createPendingLink() {
  const { pendingA, pendingB } = connectState;
  if (!pendingA || !pendingB) return { ok: false, reason: "no pending seats" };
  const a = seatById(pendingA), b = seatById(pendingB);
  const res = createLink({
    fromSocket: pendingA, toSocket: pendingB,
    kind: el("linkKind").value,
    teethFrom: Number(el("linkTeethA").value),
    teethTo: Number(el("linkTeethB").value),
    fromPos: a?.localPos ?? null, toPos: b?.localPos ?? null,
    params: BLOCK_PHYSICS_PARAMS.phase1.teeth
  });
  if (!res.ok) return res;
  const stored = addLink(worldState, res.link);
  clearPending();
  redrawLinks();
  if (appState.history) {
    pushHistory(appState.history, `link ${stored.id}`,
      () => { removeLink(worldState, stored.id); redrawLinks(); syncUndoRedoButtons(); },
      () => { worldState.links.push(stored); redrawLinks(); syncUndoRedoButtons(); });
    syncUndoRedoButtons();
  }
  return { ok: true, link: stored };
}

// Select a link: info only (kind · ratio · direction) + Delete.
export function selectLink(id) {
  const link = getLink(worldState, id);
  if (!link) return null;
  connectState.selectedLinkId = id;
  el("linkInfoText").textContent = `${link.kind} · ${link.ratio} · ${link.direction}`;
  el("linkInfo").style.display = "block";
  return link;
}

export function deleteSelectedLink() {
  const id = connectState.selectedLinkId;
  if (!id) return null;
  const removed = removeLink(worldState, id);
  hideLinkInfo();
  redrawLinks();
  if (removed && appState.history) {
    pushHistory(appState.history, `unlink ${removed.id}`,
      () => { worldState.links.push(removed); redrawLinks(); syncUndoRedoButtons(); },
      () => { removeLink(worldState, removed.id); redrawLinks(); syncUndoRedoButtons(); });
    syncUndoRedoButtons();
  }
  return removed;
}

function ensureLinksGroup() {
  if (linksGroup) return linksGroup;
  linksGroup = new THREE.Group();
  linksGroup.name = "SocketLinks";
  appState.scene.add(linksGroup);
  return linksGroup;
}

function lineForLink(link) {
  const a = seatById(link.fromSocket), b = seatById(link.toSocket);
  if (!a || !b) return null;
  const geo = new THREE.BufferGeometry().setFromPoints([seatWorldPos(a), seatWorldPos(b)]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xf59e0b }));
  line.name = `Link_${link.id}`;
  line.userData.linkId = link.id;
  return line;
}

// Rebuild the link lines from the live registry (create / delete / rebuild).
export function redrawLinks() {
  const grp = ensureLinksGroup();
  for (const c of [...grp.children]) {
    grp.remove(c);
    c.geometry?.dispose?.();
  }
  for (const link of listLinks(worldState)) {
    const line = lineForLink(link);
    if (line) grp.add(line);
  }
}

// Follow the block pose: move each line's endpoints to the seats' current
// world positions. Called every frame by main.js; rebuilds only when the
// line set no longer matches the registry.
export function syncLinkLines() {
  const grp = ensureLinksGroup();
  const links = listLinks(worldState);
  if (grp.children.length !== links.length) { redrawLinks(); return; }
  for (const line of grp.children) {
    const link = getLink(worldState, line.userData.linkId);
    if (!link) { redrawLinks(); return; }
    const a = seatById(link.fromSocket), b = seatById(link.toSocket);
    if (!a || !b) continue;
    const pos = line.geometry.attributes.position;
    pos.setXYZ(0, ...seatWorldPos(a).toArray());
    pos.setXYZ(1, ...seatWorldPos(b).toArray());
    pos.needsUpdate = true;
  }
  if (connectState.pendingA) showHighlight(connectState.pendingA);
}

export function initConnectMode() {
  ensureLinksGroup();
  const domEl = appState.renderer.domElement;
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  ray.params.Line.threshold = 4;
  let downPt = { x: 0, y: 0 };
  domEl.addEventListener("pointerdown", (e) => { downPt = { x: e.clientX, y: e.clientY }; });
  domEl.addEventListener("pointerup", (e) => {
    if (appState.mode !== "connect") return;
    if (Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) > 5) return; // drag, not a click
    const rect = domEl.getBoundingClientRect();
    ptr.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ptr.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    ray.setFromCamera(ptr, appState.camera);
    // Link lines first — they sit above the seats.
    const lineHits = ray.intersectObjects(linksGroup.children, false)
      .filter((h) => h.object.visible);
    if (lineHits.length) {
      selectLink(lineHits[0].object.userData.linkId);
      return;
    }
    const hits = ray.intersectObjects(appState.blockRoot.children, true)
      .filter((h) => h.object.visible && h.object.isMesh && !h.object.userData.__edge && h.object.userData.socketId);
    if (!hits.length) return;
    pickSeat(hits[0].object.userData.socketId);
  });

  el("btnLinkCreate").addEventListener("click", () => {
    const res = createPendingLink();
    if (!res.ok) {
      el("linkStatus").textContent = res.reason; // reason shown, form stays open
      return;
    }
    hideLinkForm();
  });
  el("btnLinkCancel").addEventListener("click", () => clearPending());
  el("btnLinkDelete").addEventListener("click", () => deleteSelectedLink());

  // Leaving connect mode clears the pending pick (workbench dispatches
  // hm-mode on every mode switch, detail = the new mode).
  document.addEventListener("hm-mode", (ev) => {
    if (ev.detail !== "connect") clearPending();
  });
}
