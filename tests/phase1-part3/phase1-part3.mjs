// tests/phase1-part3/phase1-part3.mjs — Part 3 verification harness.
// Proves the Part 3 rebuild first-hand: teeth solver pure cases (§1),
// socket-links layer + seat→SI wiring + bridge link methods (§2), the
// connection chain on a fresh registry (§3), the merged bridge (§4),
// floor-relative pose (§5), mount-type selector (§6), Connect mode UI
// end to end (§7), forced fall + restore + export frame (§8), drag snap
// (§9). Numbers are MEASURED; a check that fails reports the measured
// value, never the hoped-for one.
//
// §1–§2 are chunk 1 (written for this rebuild). §3–§9 are the surviving
// chunk 2 from the original Part 3 worker (kept verbatim), which this
// file boots: the harness below is its missing header — check/eq,
// app boot (main.js), elements, blockMeta, worldState.
//
// Run: `node setup.mjs` (from this dir). Exit 0 = all pass.

import * as THREE from "three";
import { readFileSync } from "node:fs";
import { fire } from "../builder-test/dom-stub.mjs";
import { appState } from "../../src/state.js";
import { BLOCK_PHYSICS_PARAMS } from "../../src/physics/parameters.js";
import { DEFAULT_CONFIG } from "../../src/config/index.js";
import { createWorldState, worldState } from "../../src/physics/world-state.js";
import { resolveTeeth, directionForKind } from "../../src/physics/teeth-solver.js";
import {
  createLink, addLink, getLink, removeLink, listLinks, linksAtSocket,
  resolveChainLinks, seatSocketsFromMeta
} from "../../src/physics/socket-links.js";
import { connect } from "../../src/physics/sockets.js";
import { redrawLinks } from "../../src/ui/connect.js";

let n = 0;
const fails = [];
function check(name, ok, detail = "") {
  n++;
  if (!ok) fails.push(name);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
}
const eq = (a, b, tol) => Math.abs(a - b) <= tol;

// ---- Stub surgery, BEFORE the app boots (main.js import) ----
// The DOM stub's document.addEventListener is a no-op and it has no
// dispatchEvent: install recording versions so connect.js's hm-mode
// listener (registered at initConnectMode) actually receives the
// harness's mode-switch dispatches. Same for window message handlers
// (the bridge installs its postMessage lane at boot). location does not
// exist in Node: main.js reads location.hash at boot.
const docListeners = new Map();
document.addEventListener = (type, fn) => {
  if (!docListeners.has(type)) docListeners.set(type, []);
  docListeners.get(type).push(fn);
};
document.dispatchEvent = (ev) => {
  for (const fn of [...(docListeners.get(ev.type) || [])]) fn(ev);
  return true;
};
const msgHandlers = [];
globalThis.window.addEventListener = (type, fn) => { if (type === "message") msgHandlers.push(fn); };
globalThis.location = { hash: "" };

// ---- Boot the real app (main.js) ----
const { syncBlockPose } = await import("../../src/main.js");
const bootCanvas = appState.renderer.domElement;
// __handlers is the plain-object view the e2e clicks read
// (canvas.__handlers.pointerdown): the stub stores listeners in a Map,
// and Map property access would return undefined, so no handler would
// ever fire. Same array references as the Map, so later registrations
// stay visible.
bootCanvas.__handlers = {};
for (const [type, arr] of bootCanvas._listeners) bootCanvas.__handlers[type] = arr;
// The e2e clicks in §7 project to an 800x600 viewport (toClient), so the
// stub canvas is sized to match — same 4:3 aspect as the 640x480 default,
// only the pixel grid changes, so no camera or scene value moves. The
// stub renderer's getBoundingClientRect is hardcoded 640x480 and ignores
// setSize, so it is overridden here to follow the canvas size — a real
// canvas's rect follows its size.
appState.renderer.setSize(800, 600);
appState.camera.aspect = 800 / 600;
appState.camera.updateProjectionMatrix();
{
  const domEl = appState.renderer.domElement;
  domEl.getBoundingClientRect = () => ({
    left: 0, top: 0, width: domEl.clientWidth, height: domEl.clientHeight,
    right: domEl.clientWidth, bottom: domEl.clientHeight
  });
}
const el = (id) => document.getElementById(id);
// elements.<id> with a .fire(type) helper (the stub's click() exists;
// fire() for change/input events does not).
const elements = new Proxy({}, {
  get(_t, id) {
    const e = el(id);
    if (!e.fire) e.fire = (type, event) => fire(e, type, event);
    return e;
  }
});
const ph1 = BLOCK_PHYSICS_PARAMS.phase1;
const bm = appState.buildState.blockMeta;

// ---------- 1. Teeth solver (pure) ----------
check("1: gear 20/40 ratio 0.5 opposite",
  (() => { const r = resolveTeeth({ kind: "gear", teethFrom: 20, teethTo: 40, fromSocket: "a", toSocket: "b", params: ph1.teeth }); return r.ok && r.ratio === 0.5 && r.direction === "opposite"; })());
check("1: chain 20/40 ratio 0.5 same",
  (() => { const r = resolveTeeth({ kind: "chain", teethFrom: 20, teethTo: 40, fromSocket: "a", toSocket: "b", params: ph1.teeth }); return r.ok && r.ratio === 0.5 && r.direction === "same"; })());
check("1: belt 40/20 ratio 2 same",
  (() => { const r = resolveTeeth({ kind: "belt", teethFrom: 40, teethTo: 20, fromSocket: "a", toSocket: "b", params: ph1.teeth }); return r.ok && r.ratio === 2 && r.direction === "same"; })());
check("1: gear 36/12 ratio 3 opposite",
  (() => { const r = resolveTeeth({ kind: "gear", teethFrom: 36, teethTo: 12, fromSocket: "a", toSocket: "b", params: ph1.teeth }); return r.ok && r.ratio === 3 && r.direction === "opposite"; })());
check("1: min teeth 6/6 ok, ratio 1",
  (() => { const r = resolveTeeth({ kind: "gear", teethFrom: 6, teethTo: 6, fromSocket: "a", toSocket: "b", params: ph1.teeth }); return r.ok && r.ratio === 1; })(),
  `min_teeth=${ph1.teeth.min_teeth}`);
check("1: teeth below min rejected (teethFrom 0, teethTo 3)",
  (() => {
    const a = resolveTeeth({ kind: "gear", teethFrom: 0, teethTo: 40, fromSocket: "a", toSocket: "b", params: ph1.teeth });
    const b = resolveTeeth({ kind: "gear", teethFrom: 20, teethTo: 3, fromSocket: "a", toSocket: "b", params: ph1.teeth });
    return !a.ok && a.reason.includes("teethFrom 0") && !b.ok && b.reason.includes("teethTo 3");
  })());
check("1: non-integer teeth 20.5 rejected",
  (() => { const r = resolveTeeth({ kind: "gear", teethFrom: 20.5, teethTo: 40, fromSocket: "a", toSocket: "b", params: ph1.teeth }); return !r.ok && r.reason.includes("teethFrom 20.5"); })());
check("1: unknown kind rope rejected",
  (() => { const r = resolveTeeth({ kind: "rope", teethFrom: 20, teethTo: 40, fromSocket: "a", toSocket: "b", params: ph1.teeth }); return !r.ok && r.reason.includes("unknown kind rope"); })());
check("1: same socket rejected",
  (() => { const r = resolveTeeth({ kind: "gear", teethFrom: 20, teethTo: 40, fromSocket: "a", toSocket: "a", params: ph1.teeth }); return !r.ok && r.reason.includes("same socket"); })());
check("1: center distance 5 mm (3,4,0), meshOk true",
  (() => { const r = resolveTeeth({ kind: "gear", teethFrom: 20, teethTo: 40, fromSocket: "a", toSocket: "b", fromPos: { x: 0, y: 0, z: 0 }, toPos: { x: 3, y: 4, z: 0 }, params: ph1.teeth }); return r.ok && r.centerDistance_mm === 5 && r.meshOk === true; })());
check("1: coincident seats: distance 0, meshOk false",
  (() => { const r = resolveTeeth({ kind: "gear", teethFrom: 20, teethTo: 40, fromSocket: "a", toSocket: "b", fromPos: { x: 1, y: 2, z: 3 }, toPos: { x: 1, y: 2, z: 3 }, params: ph1.teeth }); return r.ok && r.centerDistance_mm === 0 && r.meshOk === false; })());
check("1: no positions: centerDistance null, meshOk null (reported, not verified)",
  (() => { const r = resolveTeeth({ kind: "gear", teethFrom: 20, teethTo: 40, fromSocket: "a", toSocket: "b", params: ph1.teeth }); return r.ok && r.centerDistance_mm === null && r.meshOk === null; })());
check("1: missing params throws (no silent min-teeth literal)",
  (() => { try { resolveTeeth({ kind: "gear", teethFrom: 20, teethTo: 40, fromSocket: "a", toSocket: "b" }); return false; } catch (e) { return e.message.includes("params.min_teeth"); } })());
check("1: directionForKind gear opposite / chain same / belt same / unknown null",
  directionForKind("gear") === "opposite" && directionForKind("chain") === "same" &&
  directionForKind("belt") === "same" && directionForKind("rope") === null,
  `${directionForKind("gear")}/${directionForKind("chain")}/${directionForKind("belt")}/${directionForKind("rope")}`);

// ---------- 2. Socket-links layer + seat→SI wiring + bridge link methods ----------
const reg2 = createWorldState();
check("2: createLink gear stores SI quantities (torque/angle/speed, all null, undriven)",
  (() => {
    const r = createLink({ fromSocket: "bore_1", toSocket: "cap_1", kind: "gear", teethFrom: 20, teethTo: 40, params: ph1.teeth });
    return r.ok && r.link.id === null && r.link.ratio === 0.5 && r.link.direction === "opposite" &&
      Object.keys(r.link.quantities).join(",") === "torque_Nm,angle_rad,speed_rad_s" &&
      Object.values(r.link.quantities).every((v) => v === null);
  })());
check("2: createLink chain stores torque/speed only (no angle)",
  (() => {
    const r = createLink({ fromSocket: "cap_1", toSocket: "cap_2", kind: "chain", teethFrom: 20, teethTo: 40, params: ph1.teeth });
    return r.ok && Object.keys(r.link.quantities).join(",") === "torque_Nm,speed_rad_s";
  })());
check("2: createLink belt 40/20 ratio 2 same",
  (() => { const r = createLink({ fromSocket: "cap_1", toSocket: "cap_2", kind: "belt", teethFrom: 40, teethTo: 20, params: ph1.teeth }); return r.ok && r.link.ratio === 2 && r.link.direction === "same"; })());
check("2: createLink unknown kind stores nothing",
  (() => { const r = createLink({ fromSocket: "a", toSocket: "b", kind: "rope", teethFrom: 20, teethTo: 40, params: ph1.teeth }); return !r.ok && r.link === null; })());
{
  const mkA = createLink({ fromSocket: "bore_1", toSocket: "cap_1", kind: "gear", teethFrom: 20, teethTo: 40, params: ph1.teeth });
  const sA = addLink(reg2, mkA.link);
  const mkB = createLink({ fromSocket: "cap_1", toSocket: "cap_2", kind: "gear", teethFrom: 40, teethTo: 20, params: ph1.teeth });
  const sB = addLink(reg2, mkB.link);
  check("2: addLink L_001/L_002, getLink, listLinks",
    sA.id === "L_001" && sB.id === "L_002" && getLink(reg2, "L_001") === sA && listLinks(reg2).length === 2,
    `${sA.id}/${sB.id}`);
  check("2: linksAtSocket cap_1 2, getLink/removeLink unknown null",
    linksAtSocket(reg2, "cap_1").length === 2 && getLink(reg2, "L_999") === null && removeLink(reg2, "L_999") === null,
    String(linksAtSocket(reg2, "cap_1").length));
}
{
  // Cycle registry: A->B->C->A (gear 20/40 each). Must terminate, not loop.
  const cyc = createWorldState();
  const P = { x: 0, y: 0, z: 0 }, Q = { x: 10, y: 0, z: 0 }, R = { x: 20, y: 0, z: 0 };
  for (const [f, t, fp, tp] of [["A", "B", P, Q], ["B", "C", Q, R], ["C", "A", R, P]]) {
    addLink(cyc, createLink({ fromSocket: f, toSocket: t, kind: "gear", teethFrom: 20, teethTo: 40, fromPos: fp, toPos: tp, params: ph1.teeth }).link);
  }
  const cycAC = resolveChainLinks(cyc, "A", "C");
  check("2: cycle registry A->B->C->A resolves A->C via the direct cycle edge (2.0 opposite, 1 hop, terminates)",
    cycAC.ok && cycAC.ratio === 2 && cycAC.direction === "opposite" && cycAC.hops === 1,
    JSON.stringify(cycAC));
  check("2: cycle registry: unreachable A->D rejected, self A->A rejected (no loop)",
    resolveChainLinks(cyc, "A", "D").ok === false && resolveChainLinks(cyc, "A", "A").ok === false,
    `${resolveChainLinks(cyc, "A", "D").reason} / ${resolveChainLinks(cyc, "A", "A").reason}`);
}
check("2: seatSocketsFromMeta: bore_1 pipe, cap/mount gear, all undriven (null)",
  (() => {
    const ss = seatSocketsFromMeta(bm);
    return ss.bore_1.kind === "pipe" && ss.cap_1.kind === "gear" && ss.cap_2.kind === "gear" &&
      ss.mount_L.kind === "gear" && ss.mount_R.kind === "gear" &&
      Object.values(ss).every((s) => Object.values(s.quantities).every((v) => v === null));
  })(),
  Object.entries(seatSocketsFromMeta(bm)).map(([k, s]) => `${k}:${s.kind}`).join(" "));
check("2: SI connect: gear-gear ok, pipe-gear throws (same-kind only)",
  (() => {
    const ss = seatSocketsFromMeta(bm);
    let threw = false;
    try { connect(ss.bore_1, ss.cap_1); } catch { threw = true; }
    const g = connect(ss.cap_1, ss.cap_2);
    return threw && g.kind === "gear" && g.from === "cap_1" && g.to === "cap_2";
  })());
{
  const env = window.HMFoundationEnv;
  const expectCD = Math.hypot(
    bm.capSockets[0].localPos.x - bm.boreSockets[0].deckCenter.x,
    bm.capSockets[0].localPos.y - bm.boreSockets[0].deckCenter.y,
    bm.capSockets[0].localPos.z - bm.boreSockets[0].deckCenter.z);
  const created = env.createLink({ fromSocket: "bore_1", toSocket: "cap_1", kind: "gear", teethFrom: 20, teethTo: 40 });
  let linksGrp = null;
  appState.scene.traverse((o) => { if (o.name === "SocketLinks") linksGrp = o; });
  check("2: bridge createLink: L_001, ratio 0.5, center from real seats, line drawn",
    created.ok && created.link.id === "L_001" && created.link.ratio === 0.5 &&
    eq(created.link.centerDistance_mm, expectCD, 0.01) && linksGrp?.children.length === 1,
    `${created.link?.id} center ${created.link?.centerDistance_mm} want ${expectCD.toFixed(2)} lines ${linksGrp?.children.length}`);
  check("2: bridge listLinks + resolveChain (bore_1->cap_1 0.5 opposite, 1 hop)",
    env.listLinks().length === 1 &&
    (() => { const c = env.resolveChain("bore_1", "cap_1"); return c.ok && c.ratio === 0.5 && c.direction === "opposite" && c.hops === 1; })(),
    JSON.stringify(env.resolveChain("bore_1", "cap_1")));
  const bad = env.createLink({ fromSocket: "bore_1", toSocket: "cap_1", kind: "gear", teethFrom: 5, teethTo: 40 });
  const deleted = env.deleteLink("L_001");
  check("2: bridge invalid teeth stores nothing; deleteLink removes + clears line",
    bad.ok === false && env.listLinks().length === 0 && deleted?.id === "L_001" && linksGrp?.children.length === 0,
    `${bad.reason} / deleted ${deleted?.id} / links ${env.listLinks().length}`);
  // Restore the pristine live registry §7 expects (empty, seq 1).
  worldState.links.length = 0;
  worldState.linkSeq = 1;
  redrawLinks();
}
check("2: postMessage HM_ENGINE_CONFIG lane (moved from the retired bridge) + restore",
  (() => {
    msgHandlers[0]({ data: { type: "HM_ENGINE_CONFIG", payload: { engine_name: "Msg_Lane_Test" } }, source: { postMessage() {} } });
    const got = appState.activeConfig.engine_name === "Msg_Lane_Test";
    window.HMFoundationEnv.loadEngineConfig(structuredClone(DEFAULT_CONFIG));
    return got && appState.activeConfig.engine_name === DEFAULT_CONFIG.engine_name;
  })(),
  appState.activeConfig.engine_name);

// ---------- 3. Connection chain (registry, fresh state) ----------
const reg = createWorldState();
check("registry: links list starts empty, seq 1", reg.links.length === 0 && reg.linkSeq === 1,
  `${reg.links.length}/${reg.linkSeq}`);
const boreDeck = bm.boreSockets[0].deckCenter;
const cap1Pos = bm.capSockets[0].localPos;
const cap2Pos = bm.capSockets[1].localPos;
const expectCD = Math.hypot(cap1Pos.x - boreDeck.x, cap1Pos.y - boreDeck.y, cap1Pos.z - boreDeck.z);
const mk1 = createLink({ fromSocket: "bore_1", toSocket: "cap_1", kind: "gear",
  teethFrom: 20, teethTo: 40,
  fromPos: { x: boreDeck.x, y: boreDeck.y, z: boreDeck.z },
  toPos: { x: cap1Pos.x, y: cap1Pos.y, z: cap1Pos.z }, params: ph1.teeth });
check("createLink gear bore_1->cap_1 20/40: ratio 0.5 opposite, center from real seats",
  mk1.ok && mk1.link.ratio === 0.5 && mk1.link.direction === "opposite" &&
  eq(mk1.link.centerDistance_mm, expectCD, 0.01) && mk1.link.meshOk === true,
  `${mk1.reason} center ${mk1.link?.centerDistance_mm} want ${expectCD.toFixed(2)}`);
const stored1 = addLink(reg, mk1.link);
check("addLink assigns L_001", stored1.id === "L_001" && listLinks(reg).length === 1, stored1.id);
const mk2 = createLink({ fromSocket: "cap_1", toSocket: "cap_2", kind: "gear",
  teethFrom: 40, teethTo: 20,
  fromPos: { x: cap1Pos.x, y: cap1Pos.y, z: cap1Pos.z },
  toPos: { x: cap2Pos.x, y: cap2Pos.y, z: cap2Pos.z }, params: ph1.teeth });
const stored2 = addLink(reg, mk2.link);
check("addLink assigns L_002", stored2.id === "L_002" && stored2.ratio === 2, stored2.id);
check("a socket joins multiple links (cap_1 in 2 links)",
  linksAtSocket(reg, "cap_1").length === 2, String(linksAtSocket(reg, "cap_1").length));
const chain = resolveChainLinks(reg, "bore_1", "cap_2");
check("chain bore_1->cap_2 end to end: 0.5 x 2.0 = 1.0 same, 2 hops",
  chain.ok && chain.ratio === 1 && chain.direction === "same" && chain.hops === 2,
  JSON.stringify(chain));
check("chain reversed cap_2->bore_1: 1.0 same",
  resolveChainLinks(reg, "cap_2", "bore_1").ratio === 1, JSON.stringify(resolveChainLinks(reg, "cap_2", "bore_1")));
const removedMid = removeLink(reg, "L_001");
check("delete middle link L_001", removedMid?.id === "L_001" && listLinks(reg).length === 1, String(listLinks(reg).length));
check("chain broken after middle delete: no chain bore_1->cap_2",
  resolveChainLinks(reg, "bore_1", "cap_2").ok === false,
  resolveChainLinks(reg, "bore_1", "cap_2").reason);
check("getLink unknown id -> null", getLink(reg, "L_999") === null, String(getLink(reg, "L_999")));
check("removeLink unknown id -> null", removeLink(reg, "L_999") === null, String(removeLink(reg, "L_999")));
for (const [label, args, want] of [
  ["registry rejects teeth 0", { fromSocket: "bore_1", toSocket: "cap_1", kind: "gear", teethFrom: 0, teethTo: 40 }, "teethFrom 0"],
  ["registry rejects teeth 5", { fromSocket: "bore_1", toSocket: "cap_1", kind: "gear", teethFrom: 5, teethTo: 40 }, "teethFrom 5"],
  ["registry rejects non-integer teeth", { fromSocket: "bore_1", toSocket: "cap_1", kind: "gear", teethFrom: 20.5, teethTo: 40 }, "teethFrom 20.5"],
  ["registry rejects same-socket link", { fromSocket: "bore_1", toSocket: "bore_1", kind: "gear", teethFrom: 20, teethTo: 40 }, "same socket"]
]) {
  const r = createLink({ ...args, params: ph1.teeth });
  check(label, r.ok === false && r.link === null && r.reason.includes(want), r.reason);
}
check("failed creates store nothing (still 1 link)", listLinks(reg).length === 1, String(listLinks(reg).length));

// ---------- 4. Bridge merge ----------
check("old bridge gone: window.HMBlockPhysicsCore undefined",
  typeof window.HMBlockPhysicsCore === "undefined", String(typeof window.HMBlockPhysicsCore));
const env = window.HMFoundationEnv;
check("merged bridge: 8 methods + values",
  typeof env.loadConfig === "function" && typeof env.pushPhysicsInput === "function" &&
  typeof env.getPhysicsOutput === "function" && typeof env.drillHole === "function" &&
  typeof env.COORDINATE_STANDARD === "object" && typeof env.METAL_MATERIALS === "object" &&
  typeof env.loadEngineConfig === "function" && typeof env.getFoundationHardpoints === "function" &&
  typeof env.getMassAndInertia === "function",
  Object.keys(env).join(","));
check("bridge COORDINATE_STANDARD is Option-A",
  env.COORDINATE_STANDARD.id === "HMTECH_OPTION_A_RIGHT_HANDED", env.COORDINATE_STANDARD.id);
const hp = env.getFoundationHardpoints();
check("bridge getFoundationHardpoints: 1 cylinder, deck center present",
  hp.cylinders.length === 1 && Array.isArray(hp.cylinders[0].deck_center_mm),
  JSON.stringify(hp.cylinders[0]));
const mass = env.getMassAndInertia();
check("bridge getMassAndInertia: dry 19.89 kg, 0.477 L",
  mass.dry_mass_kg === 19.89 && mass.displacement_L === 0.477,
  `${mass.dry_mass_kg} kg ${mass.displacement_L} L`);
// loadEngineConfig actually works now (Part 2 one-arg parse bug: baseConfig
// was missing, so any payload with engine_name threw).
const hp2 = env.loadEngineConfig(structuredClone(DEFAULT_CONFIG));
check("bridge loadEngineConfig rebuilds + returns hardpoints",
  hp2.cylinders.length === 1 && appState.activeConfig.engine_name === DEFAULT_CONFIG.engine_name,
  appState.activeConfig.engine_name);
env.loadConfig({ engine_name: "Bridge_Load_Test" });
check("bridge loadConfig renames + rebuilds (parse baseConfig fix)",
  appState.activeConfig.engine_name === "Bridge_Load_Test", appState.activeConfig.engine_name);
env.loadEngineConfig(structuredClone(DEFAULT_CONFIG));
check("bridge restore: default config back",
  appState.activeConfig.engine_name === DEFAULT_CONFIG.engine_name, appState.activeConfig.engine_name);
const bridgeSrc = readFileSync(new URL("../../src/ui/bridge.js", import.meta.url), "utf8")
  + readFileSync(new URL("../../src/ui/bindings.js", import.meta.url), "utf8")
  + readFileSync(new URL("../../workbench.html", import.meta.url), "utf8");
check("grep: no live window.HMBlockPhysicsCore reference in bridge/bindings/workbench",
  !/window\.HMBlockPhysicsCore[.=]/.test(bridgeSrc), "live reference remains");

// ---------- 5. Floor-relative pose (baseline) ----------
const bootLocalBottomY = appState.mountState.body.localBottomY;
check("pose baseline: blockRoot.position.y == stepped body position.y (exact)",
  appState.blockRoot.position.y === appState.mountState.body.position.y,
  `${appState.blockRoot.position.y} vs ${appState.mountState.body.position.y}`);
check("pose baseline: blockRoot.position.y within 1 mm of nominalCrankY 157",
  Math.abs(appState.blockRoot.position.y - bm.nominalCrankY) < 1,
  `${appState.blockRoot.position.y} vs ${bm.nominalCrankY}`);
check("pose baseline: blockRoot x/z 0, rotation.x == body roll",
  appState.blockRoot.position.x === 0 && appState.blockRoot.position.z === 0 &&
  appState.blockRoot.rotation.x === appState.mountState.body.rotation.x,
  `${appState.blockRoot.position.x}/${appState.blockRoot.position.z} rot ${appState.blockRoot.rotation.x}`);
check("pose baseline: localBottomY negative (lowest point below crank)",
  bootLocalBottomY < 0, String(bootLocalBottomY));

// ---------- 6. Mount-type selector ----------
check("mount-type select starts rubber (world)",
  appState.world.mountType === "rubber" && elements.env_mountType.value === "rubber",
  `${appState.world.mountType}/${elements.env_mountType.value}`);
elements.env_mountType.value = "poly";
elements.env_mountType.fire("change");
check("mount-type poly: world rebuilt with poly, preset stays STANDARD",
  appState.world.mountType === "poly" && appState.world.preset === "STANDARD",
  `${appState.world.mountType}/${appState.world.preset}`);
const deflPoly = appState.physicsCore.getLastOutput().mount_state.deflection_mm;
check("mount-type poly: deflection 0.081 mm (±0.002, k1200 vs rubber 0.232)",
  eq(deflPoly, 0.081, 0.002), String(deflPoly));
check("mount-type poly: still 2 mounts bolted (re-seated)",
  appState.mountState.boltedMounts.length === 2, String(appState.mountState.boltedMounts.length));
elements.worldPresetSel.value = "AUNGPAN";
elements.worldPresetSel.fire("change");
check("world preset switch keeps the fitted mount type (poly)",
  appState.world.preset === "AUNGPAN" && appState.world.mountType === "poly",
  `${appState.world.preset}/${appState.world.mountType}`);
elements.worldPresetSel.value = "STANDARD";
elements.worldPresetSel.fire("change");
elements.env_mountType.value = "rubber";
elements.env_mountType.fire("change");
const deflRubber = appState.physicsCore.getLastOutput().mount_state.deflection_mm;
check("mount-type back to rubber: deflection 0.232 mm again",
  appState.world.mountType === "rubber" && eq(deflRubber, 0.232, 0.002),
  `${appState.world.mountType} ${deflRubber}`);

// ---------- 7. Connect mode UI ----------
const { connectState, allSeats, pickSeat, createPendingLink, selectLink, deleteSelectedLink } =
  await import("../../src/ui/connect.js");
appState.mode = "connect";
const seats = allSeats();
check("connect seats: 5 (mount 2 + cap 2 + bore 1)",
  seats.length === 5 && ["bore_1", "cap_1", "cap_2", "mount_L", "mount_R"].every((id) => seats.some((s) => s.id === id)),
  seats.map((s) => s.id).join(","));
check("connect bore seat sits on the deck (deckCenter, not the bore base)",
  eq(seats.find((s) => s.id === "bore_1").localPos.y, bm.boreSockets[0].deckCenter.y, 1e-9),
  String(seats.find((s) => s.id === "bore_1").localPos.y));
// End-to-end raycast clicks (real camera + real meshes, stub canvas).
const canvas = appState.renderer.domElement;
function toClient(v3) {
  const v = v3.clone().project(appState.camera);
  return { x: (v.x + 1) / 2 * 800, y: (1 - v.y) / 2 * 600 };
}
function clickCanvas(x, y) {
  const ev = { clientX: x, clientY: y, button: 0, pointerId: 1, preventDefault() {}, stopPropagation() {} };
  for (const fn of [...(canvas.__handlers.pointerdown || [])]) fn(ev);
  for (const fn of [...(canvas.__handlers.pointerup || [])]) fn(ev);
}
function findSeatMesh(seatId) {
  let found = null;
  appState.blockRoot.traverse((o) => { if (!found && o.userData?.socketId === seatId) found = o; });
  return found;
}
appState.scene.updateMatrixWorld(true);
const boreRing = findSeatMesh("bore_1");
const boreRingWorld = boreRing.getWorldPosition(new THREE.Vector3());
const boreMidR = (boreRing.geometry.parameters.innerRadius + boreRing.geometry.parameters.outerRadius) / 2;
const boreAim = boreRingWorld.clone().add(new THREE.Vector3(boreMidR, 0, 0));
appState.camera.position.set(boreRingWorld.x, boreRingWorld.y + 400, boreRingWorld.z + 1);
appState.camera.lookAt(boreRingWorld);
appState.camera.updateMatrixWorld(true);
const borePx = toClient(boreAim);
clickCanvas(borePx.x, borePx.y);
check("e2e click bore guide ring arms socket A",
  connectState.pendingA === "bore_1", `pendingA ${connectState.pendingA} (click ${borePx.x.toFixed(1)},${borePx.y.toFixed(1)})`);
let hl = null;
appState.scene.traverse((o) => { if (o.name === "ConnectHighlight") hl = o; });
check("e2e highlight ring visible on socket A", hl !== null && hl.visible === true, String(hl?.visible));
let padR = null;
appState.blockRoot.traverse((o) => { if (!padR && o.name === "MountPad_R") padR = o; });
const padWorld = padR.getWorldPosition(new THREE.Vector3());
appState.camera.position.set(padWorld.x, padWorld.y + 80, padWorld.z + 400);
appState.camera.lookAt(padWorld);
appState.camera.updateMatrixWorld(true);
appState.scene.updateMatrixWorld(true);
const padPx = toClient(padWorld);
clickCanvas(padPx.x, padPx.y);
check("e2e click MountPad_R arms socket B + shows link form",
  connectState.pendingB === "mount_R" && elements.linkForm.style.display === "block",
  `pendingB ${connectState.pendingB} form ${elements.linkForm.style.display}`);
check("e2e link form title names both seats",
  elements.linkFormTitle.textContent === "LINK bore_1 -> mount_R", elements.linkFormTitle.textContent);
elements.btnLinkCancel.click();
check("e2e Cancel clears the pending pick + hides the form",
  connectState.pendingA === null && elements.linkForm.style.display === "none",
  `pendingA ${connectState.pendingA} form ${elements.linkForm.style.display}`);
// State-machine form flow.
check("pickSeat bore_1 -> a", pickSeat("bore_1") === "a" && connectState.pendingA === "bore_1",
  connectState.pendingA);
check("pickSeat bore_1 again -> cleared", pickSeat("bore_1") === "cleared" && connectState.pendingA === null,
  String(connectState.pendingA));
pickSeat("bore_1");
check("pickSeat cap_1 -> form", pickSeat("cap_1") === "form" && elements.linkForm.style.display === "block",
  elements.linkForm.style.display);
elements.linkKind.value = "gear";
elements.linkTeethA.value = "20";
elements.linkTeethB.value = "40";
elements.btnLinkCreate.click();
check("Create link: L_001 stored (gear 20/40, ratio 0.5 opposite)",
  worldState.links.length === 1 && worldState.links[0].id === "L_001" &&
  worldState.links[0].ratio === 0.5 && worldState.links[0].direction === "opposite",
  JSON.stringify(worldState.links[0]));
check("Create link: form hidden, pick cleared",
  elements.linkForm.style.display === "none" && connectState.pendingA === null,
  elements.linkForm.style.display);
let linksGrp = null;
appState.scene.traverse((o) => { if (o.name === "SocketLinks") linksGrp = o; });
check("link line drawn in the scene (1 Line)",
  linksGrp !== null && linksGrp.children.length === 1 && linksGrp.children[0].isLine,
  String(linksGrp?.children.length));
{
  const line = linksGrp.children[0];
  const pos = line.geometry.attributes.position;
  const a = new THREE.Vector3().fromBufferAttribute(pos, 0);
  const b = new THREE.Vector3().fromBufferAttribute(pos, 1);
  const wa = appState.blockRoot.localToWorld(bm.boreSockets[0].deckCenter.clone());
  const wb = appState.blockRoot.localToWorld(bm.capSockets[0].localPos.clone());
  check("link line endpoints are the two seat world positions",
    a.distanceTo(wa) < 0.5 && b.distanceTo(wb) < 0.5,
    `a ${a.toArray().map((v) => v.toFixed(1))} want ${wa.toArray().map((v) => v.toFixed(1))}`);
}
const sel = selectLink("L_001");
check("click link -> info only (gear · 0.5 · opposite) + Delete shown",
  sel !== null && elements.linkInfo.style.display === "block" &&
  elements.linkInfoText.textContent === "gear · 0.5 · opposite",
  elements.linkInfoText.textContent);
elements.btnLinkDelete.click();
check("Delete link removes it + hides info",
  worldState.links.length === 0 && elements.linkInfo.style.display === "none",
  `${worldState.links.length}/${elements.linkInfo.style.display}`);
// Invalid teeth through the form: reason shown, no link created.
pickSeat("bore_1"); pickSeat("cap_1");
elements.linkTeethA.value = "5";
elements.btnLinkCreate.click();
check("invalid teeth 5: solver reason shown, no link created",
  worldState.links.length === 0 && elements.linkStatus.textContent.includes("teethFrom 5"),
  elements.linkStatus.textContent);
check("invalid teeth: form stays open", elements.linkForm.style.display === "block",
  elements.linkForm.style.display);
elements.btnLinkCancel.click();
// Chain through the UI: bore_1 -gear-> cap_1 -chain-> cap_2.
pickSeat("bore_1"); pickSeat("cap_1");
elements.linkKind.value = "gear"; elements.linkTeethA.value = "20"; elements.linkTeethB.value = "40";
elements.btnLinkCreate.click();
pickSeat("cap_1"); pickSeat("cap_2");
elements.linkKind.value = "chain"; elements.linkTeethA.value = "20"; elements.linkTeethB.value = "40";
elements.btnLinkCreate.click();
check("UI chain: 2 links stored", worldState.links.length === 2, String(worldState.links.length));
const uiChain = resolveChainLinks(worldState, "bore_1", "cap_2");
check("UI chain resolves end to end: 0.5 x 0.5 = 0.25 opposite",
  uiChain.ok && uiChain.ratio === 0.25 && uiChain.direction === "opposite" && uiChain.hops === 2,
  JSON.stringify(uiChain));
removeLink(worldState, worldState.links[0].id);
check("UI chain broken after deleting the first link",
  resolveChainLinks(worldState, "bore_1", "cap_2").ok === false, "chain still resolves");
removeLink(worldState, worldState.links[0].id);
check("UI chain cleanup: registry empty again", worldState.links.length === 0, String(worldState.links.length));
// Leaving connect mode clears the pending pick (hm-mode event).
pickSeat("bore_1");
document.dispatchEvent({ type: "hm-mode", detail: "select" });
check("leaving connect mode clears the pending pick",
  connectState.pendingA === null, String(connectState.pendingA));
appState.mode = "select";

// ---------- 8. Forced fall (pose visible) + restore + export frame ----------
const bootY = appState.blockRoot.position.y;
appState.mountState.boltedMounts = [];
for (let i = 0; i < 60; i++) appState.physicsCore.step(0.016);
syncBlockPose();
check("fall: blockRoot.position.y drops visibly (> 50 mm)",
  appState.blockRoot.position.y < bootY - 50,
  `${appState.blockRoot.position.y} vs boot ${bootY}`);
check("fall: block grounded on the floor (y < 80)",
  appState.mountState.body.grounded === true && appState.blockRoot.position.y < 80,
  `${appState.blockRoot.position.y} grounded ${appState.mountState.body.grounded}`);
window.HMFoundationEnv.loadEngineConfig(structuredClone(DEFAULT_CONFIG));
check("fall restore: rebuild re-seats at nominalCrankY (within 1 mm)",
  Math.abs(appState.blockRoot.position.y - appState.buildState.blockMeta.nominalCrankY) < 1,
  `${appState.blockRoot.position.y} vs ${appState.buildState.blockMeta.nominalCrankY}`);
check("fall restore: localBottomY identical to boot (pose-correct measure, not skewed by the fall)",
  eq(appState.mountState.body.localBottomY, bootLocalBottomY, 1e-9),
  `${appState.mountState.body.localBottomY} vs boot ${bootLocalBottomY}`);
check("fall restore: 2 mounts bolted again",
  appState.mountState.boltedMounts.length === 2, String(appState.mountState.boltedMounts.length));
const { cloneSolidForExport } = await import("../../src/three/export.js");
const clone = cloneSolidForExport(false);
const cbox = new THREE.Box3().setFromObject(clone);
check("export re-centred: clone min.y < -50 (crank frame, below crank)",
  cbox.min.y < -50, String(cbox.min.y));
check("export re-centred: clone max.y > 100 (deck above crank)",
  cbox.max.y > 100, String(cbox.max.y));
check("export re-centred: blockRoot still floor-frame (y > 150) at the same time",
  appState.blockRoot.position.y > 150, String(appState.blockRoot.position.y));

// ---------- 9. Drag snap (builder boot, last — it re-roots the scene) ----------
const { CLICK_PX, nearestSeatWithin, seatsForKind, snapDraggedPart } =
  await import("../../src/builder/drag.js");
check("snap param: SNAP_MM 32 (phase1.mounts.snap_distance_mm)",
  ph1.mounts.snap_distance_mm === 32, String(ph1.mounts.snap_distance_mm));
check("drag click threshold CLICK_PX 5 (unchanged)",
  CLICK_PX === 5, String(CLICK_PX));
const oneSeat = [{ seat: { id: "bore_1" }, pos: { x: 0, y: 0, z: 0 } }];
check("snap pure: 10 mm inside -> snaps",
  nearestSeatWithin({ x: 10, y: 0, z: 0 }, oneSeat, 32)?.seat.id === "bore_1",
  String(nearestSeatWithin({ x: 10, y: 0, z: 0 }, oneSeat, 32)?.distanceMm));
check("snap pure: 31.9 mm inside -> snaps",
  nearestSeatWithin({ x: 31.9, y: 0, z: 0 }, oneSeat, 32) !== null, "null");
check("snap pure: exactly 32 mm -> free (strict <)",
  nearestSeatWithin({ x: 32, y: 0, z: 0 }, oneSeat, 32) === null, "snapped at 32");
check("snap pure: 100 mm outside -> free",
  nearestSeatWithin({ x: 100, y: 0, z: 0 }, oneSeat, 32) === null, "snapped at 100");
check("snap pure: no seats -> free",
  nearestSeatWithin({ x: 0, y: 0, z: 0 }, [], 32) === null, "snapped with no seats");
check("seatsForKind: cap 2, liner 1, mount 2, block none",
  seatsForKind("cap", bm).length === 2 && seatsForKind("liner", bm).length === 1 &&
  seatsForKind("mount", bm).length === 2 && seatsForKind("block", bm).length === 0,
  `${seatsForKind("cap", bm).length}/${seatsForKind("liner", bm).length}/${seatsForKind("mount", bm).length}/${seatsForKind("block", bm).length}`);
const dragSrc = readFileSync(new URL("../../src/builder/drag.js", import.meta.url), "utf8");
check("drag handler calls snapDraggedPart on pointermove",
  dragSrc.includes("snapDraggedPart(candidate)"), "snap call missing from handler");
await import("../../src/builder.js");
const { ensureStaged } = await import("../../src/builder/parts.js");
elements.palBlock.click();
elements.palLiner.click();
const liner = appState.selectedPart.mesh;
const staged = ensureStaged();
const boreSeat = staged.blockMeta.boreSockets[0].localSeat;
liner.position.set(boreSeat.x + 10, boreSeat.y, boreSeat.z);
const snapped = snapDraggedPart(liner);
check("snap live: liner 10 mm from bore seat snaps to bore_1",
  snapped?.id === "bore_1" && liner.userData.socketId === "bore_1",
  `${snapped?.id} socketId ${liner.userData.socketId}`);
check("snap live: liner position == seat position",
  eq(liner.position.x, boreSeat.x, 1e-9) && eq(liner.position.y, boreSeat.y, 1e-9) && eq(liner.position.z, boreSeat.z, 1e-9),
  `${liner.position.x},${liner.position.y},${liner.position.z} vs ${boreSeat.x},${boreSeat.y},${boreSeat.z}`);
liner.position.set(boreSeat.x + 100, boreSeat.y, boreSeat.z);
const freed = snapDraggedPart(liner);
check("snap live: liner 100 mm away stays free (position kept, socketId cleared)",
  freed === null && liner.userData.socketId === null && liner.position.x === boreSeat.x + 100,
  `${freed} socketId ${liner.userData.socketId} x ${liner.position.x}`);

// ---------- Summary ----------
console.log(`\nPART3: ${n - fails.length}/${n} passed, ${fails.length} failed`);
if (fails.length) { console.log(`FAILED: ${fails.join(" | ")}`); process.exit(1); }
