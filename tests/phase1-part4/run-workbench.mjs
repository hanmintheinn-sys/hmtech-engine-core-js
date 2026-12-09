// tests/phase1-part4/run-workbench.mjs — Part 4 WORKBENCH runner.
// Boots the REAL src/main.js in Node (DOM stub + stub WebGLRenderer,
// same infra as tests/phase1-part3) and proves the Part 4 workbench
// contract: drill mode (§1: cam / balancer / general holes, valid +
// blocked with the solver's exact reason strings, holes become gear
// sockets), bolt mode (§2), link create/delete history (§3), mount-type
// history (§4), workbench Reset (§5: links + holes + damage cleared,
// one undo restores everything), and the plate seat table (§6).
// Drill points are the solver-probed ones (cam (68,95,−62) +X,
// balancer (68,22,−76) +X, general (0,0,−74) −Z; edge (74,0,0) +X
// blocked, pitch (68,95,−50) +X blocked). Numbers are MEASURED; a
// check that fails reports the measured value, never the hoped-for one.
//
// Run: `node setup.mjs` (from tests/phase1-part4) or directly:
//   `node --import ./setup-workbench.mjs` — see setup.mjs.
// Exit 0 = all pass. Prints PART4-WORKBENCH: n/n.

import * as THREE from "three";
import { fire } from "../builder-test/dom-stub.mjs";
import { appState } from "../../src/state.js";
import { BLOCK_PHYSICS_PARAMS } from "../../src/physics/parameters.js";
import { worldState } from "../../src/physics/world-state.js";
import { listLinks } from "../../src/physics/socket-links.js";
import {
  drillAtLocalPoint, toggleBolt, boltAllHoles, unboltAll,
  undoWorkbenchHistory, redoWorkbenchHistory
} from "../../src/ui/drill.js";
import { pickSeat, createPendingLink, selectLink, deleteSelectedLink, allSeats } from "../../src/ui/connect.js";
import { plateSeatForEnd } from "../../src/builder/plate.js";
import { historySize } from "../../src/builder/history.js";

let n = 0;
const fails = [];
function check(name, ok, detail = "") {
  n++;
  if (!ok) fails.push(name);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
}
const eq = (a, b, tol) => Math.abs(a - b) <= tol;

// ---- Stub surgery, BEFORE the app boots (main.js import) ----
// Same as tests/phase1-part3: recording document.addEventListener so
// connect.js's hm-mode listener receives dispatches; window message
// handlers; location.hash for main.js.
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
await import("../../src/main.js");
const el = (id) => document.getElementById(id);
const ph1 = BLOCK_PHYSICS_PARAMS.phase1;
const bm = appState.buildState.blockMeta;
const hist = () => appState.history;

// ---------- §0. Boot ----------
check("0: history exists, limit 50, empty",
  !!hist() && hist().limit === 50 && historySize(hist()) === 0, `limit=${hist()?.limit}`);
check("0: undo/redo buttons disabled at boot", el("btnUndo").disabled === true && el("btnRedo").disabled === true);
check("0: drill form enabled (Part 4)",
  el("drill_size").disabled === false && el("drill_depth").disabled === false && el("drill_torque").disabled === false,
  `size disabled=${el("drill_size").disabled}`);
check("0: bolt buttons + Repair/Reset enabled (Part 4)",
  el("btnBoltAll").disabled === false && el("btnUnboltAll").disabled === false && el("btnRepairReset").disabled === false);
check("0: blockMeta live (frontX 75, rearX -75)", bm.frontX === 75 && bm.rearX === -75, `frontX=${bm.frontX}`);
check("0: mount state boot (2 mounts bolted)", appState.mountState.boltedMounts.length === 2, `${appState.mountState.boltedMounts.length}`);

// ---------- §1. Drill: cam / balancer / general + blocked ----------
const cam = drillAtLocalPoint({ x: 68, y: 95, z: -62 }, { x: 1, y: 0, z: 0 }, "cam");
check("1: cam hole drilled (VALID M10x24)",
  cam.ok && cam.hole.id === "hole_001", cam.ok ? cam.hole.id : cam.reason);
check("1: cam hole becomes a gear socket",
  cam.ok && cam.hole.socketId === "cam_hole_1" && cam.hole.socketKind === "gear",
  cam.ok ? `${cam.hole.socketId} / ${cam.hole.socketKind}` : "no hole");
check("1: cam hole in registry + count 1",
  worldState.drilledHoles.length === 1 && el("drilledCount").textContent === "1",
  `holes=${worldState.drilledHoles.length}`);
check("1: cam hole visual in holesGrp",
  !!cam.hole.visualGroup && cam.hole.visualGroup.parent === bm.layers.holesGrp);
const bal = drillAtLocalPoint({ x: 68, y: 22, z: -76 }, { x: 1, y: 0, z: 0 }, "balancer");
check("1: balancer hole drilled (hole_002, balancer_hole_2)",
  bal.ok && bal.hole.id === "hole_002" && bal.hole.socketId === "balancer_hole_2" && bal.hole.socketKind === "gear",
  bal.ok ? `${bal.hole.id} / ${bal.hole.socketId}` : bal.reason);
const gen = drillAtLocalPoint({ x: 0, y: 0, z: -74 }, { x: 0, y: 0, z: -1 }, "general");
check("1: general hole drilled (hole_003, NO socket)",
  gen.ok && gen.hole.id === "hole_003" && gen.hole.socketId === null && gen.hole.socketKind === null,
  gen.ok ? `${gen.hole.id} / socket=${gen.hole.socketId}` : gen.reason);
const edge = drillAtLocalPoint({ x: 74, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, "general");
check("1: edge spot rejected with EXACT reason",
  !edge.ok && edge.reason === "EDGE VIOLATION: Too close to front/rear block edge (need >= 6.9mm).",
  edge.reason);
check("1: rejected drill stores nothing (still 3 holes)", worldState.drilledHoles.length === 3, `holes=${worldState.drilledHoles.length}`);
const pitch = drillAtLocalPoint({ x: 68, y: 95, z: -50 }, { x: 1, y: 0, z: 0 }, "general");
check("1: pitch spot rejected with EXACT reason",
  !pitch.ok && pitch.reason === "PITCH VIOLATION: Too close to hole_001 (12.0mm < 22.0mm).",
  pitch.reason);
check("1: drill log records fail entries",
  worldState.drillLog.length >= 2 && worldState.drillLog.some((e) => !e.ok && e.msg.startsWith("EDGE VIOLATION")),
  `log=${worldState.drillLog.length}`);
check("1: undo drill removes hole_003 (same ids kept)",
  (() => { undoWorkbenchHistory(); return worldState.drilledHoles.length === 2 && !worldState.drilledHoles.find((h) => h.id === "hole_003"); })(),
  `holes=${worldState.drilledHoles.map((h) => h.id).join(",")}`);
check("1: redo drill restores hole_003 with SAME id",
  (() => { redoWorkbenchHistory(); return worldState.drilledHoles.length === 3 && !!worldState.drilledHoles.find((h) => h.id === "hole_003"); })(),
  `holes=${worldState.drilledHoles.map((h) => h.id).join(",")}`);

// ---------- §2. Bolt mode ----------
check("2: holes start unbolted", worldState.drilledHoles.every((h) => !h.bolted));
toggleBolt(cam.hole);
check("2: bolt cam hole (bolted, visual shown)",
  cam.hole.bolted === true && cam.hole.boltVisual.visible === true);
check("2: undo bolt -> unbolted", (() => { undoWorkbenchHistory(); return cam.hole.bolted === false && cam.hole.boltVisual.visible === false; })());
check("2: redo bolt -> bolted", (() => { redoWorkbenchHistory(); return cam.hole.bolted === true; })());
boltAllHoles();
check("2: bolt all -> all 3 bolted", worldState.drilledHoles.every((h) => h.bolted), `${worldState.drilledHoles.map((h) => h.bolted).join(",")}`);
check("2: undo bolt-all -> only cam bolted",
  (() => { undoWorkbenchHistory(); return cam.hole.bolted === true && bal.hole.bolted === false && gen.hole.bolted === false; })(),
  `${worldState.drilledHoles.map((h) => h.bolted).join(",")}`);
unboltAll();
check("2: unbolt all -> holes unbolted AND mounts dropped (0 bolted)",
  worldState.drilledHoles.every((h) => !h.bolted) && appState.mountState.boltedMounts.length === 0,
  `mounts=${appState.mountState.boltedMounts.length}`);
check("2: undo unbolt-all -> cam bolted, mounts back (2)",
  (() => { undoWorkbenchHistory(); return cam.hole.bolted === true && appState.mountState.boltedMounts.length === 2; })(),
  `mounts=${appState.mountState.boltedMounts.length}`);

// ---------- §3. Link create / delete history ----------
// (Connect UI: pick bore_1 -> cap_1, gear 20/40 -> ratio 0.5.)
check("3: pick bore_1 arms A", pickSeat("bore_1") === "a");
check("3: pick cap_1 opens form", pickSeat("cap_1") === "form");
el("linkKind").value = "gear";
el("linkTeethA").value = "20";
el("linkTeethB").value = "40";
const created = createPendingLink();
check("3: link created L_001 gear 0.5 opposite",
  created.ok && created.link.id === "L_001" && created.link.ratio === 0.5 && created.link.direction === "opposite",
  created.ok ? `${created.link.id} ${created.link.ratio} ${created.link.direction}` : created.reason);
check("3: link line drawn", appState.scene.getObjectByName("Link_L_001") !== undefined);
check("3: undo link -> 0 links", (() => { undoWorkbenchHistory(); return listLinks(worldState).length === 0; })());
check("3: redo link -> L_001 back, SAME id + ratio",
  (() => { redoWorkbenchHistory(); const l = listLinks(worldState)[0]; return l && l.id === "L_001" && l.ratio === 0.5; })(),
  JSON.stringify(listLinks(worldState)[0]));
// Delete via the link info path.
selectLink("L_001");
const deleted = deleteSelectedLink();
check("3: delete link L_001", deleted && deleted.id === "L_001" && listLinks(worldState).length === 0);
check("3: undo delete -> L_001 back",
  (() => { undoWorkbenchHistory(); return listLinks(worldState).length === 1 && listLinks(worldState)[0].id === "L_001"; })());

// ---------- §4. Mount-type history ----------
el("env_mountType").value = "poly";
fire(el("env_mountType"), "change", { target: el("env_mountType") });
check("4: mount type poly applied", appState.world.mountType === "poly", appState.world.mountType);
check("4: undo mount -> rubber", (() => { undoWorkbenchHistory(); return appState.world.mountType === "rubber"; })(), appState.world.mountType);
check("4: redo mount -> poly", (() => { redoWorkbenchHistory(); return appState.world.mountType === "poly"; })(), appState.world.mountType);
// Back to rubber for the reset section (boot state).
undoWorkbenchHistory();
check("4: back to rubber", appState.world.mountType === "rubber");

// ---------- §5. Workbench Reset ----------
// Damage the structure on purpose (recorded, not simulated), then reset.
worldState.structState.damagePct = 40;
worldState.structState.status = "DAMAGED";
const holesBefore = worldState.drilledHoles.length;
const linksBefore = listLinks(worldState).length;
el("btnRepairReset").click();
check("5: reset clears holes + links + damage",
  worldState.drilledHoles.length === 0 && listLinks(worldState).length === 0
  && worldState.structState.damagePct === 0 && worldState.structState.status === "NOMINAL"
  && worldState.structState.crashed === false,
  `holes=${worldState.drilledHoles.length} links=${listLinks(worldState).length} dmg=${worldState.structState.damagePct}`);
check("5: reset re-bolts mounts (2)", appState.mountState.boltedMounts.length === 2, `${appState.mountState.boltedMounts.length}`);
check("5: reset clears hole visuals", bm.layers.holesGrp.children.filter((c) => c.userData?.drilledHoleId).length === 0);
check("5: ONE undo restores everything (holes + link + damage)",
  (() => {
    undoWorkbenchHistory();
    return worldState.drilledHoles.length === holesBefore
      && listLinks(worldState).length === linksBefore && listLinks(worldState)[0].id === "L_001"
      && worldState.structState.damagePct === 40 && worldState.structState.status === "DAMAGED"
      && worldState.drilledHoles.some((h) => h.id === "hole_001" && h.socketId === "cam_hole_1");
  })(),
  `holes=${worldState.drilledHoles.length} links=${listLinks(worldState).length} dmg=${worldState.structState.damagePct}`);
check("5: undo reset restores hole visuals", bm.layers.holesGrp.children.filter((c) => c.userData?.drilledHoleId).length === 3,
  `${bm.layers.holesGrp.children.filter((c) => c.userData?.drilledHoleId).length}`);
check("5: redo reset clears again",
  (() => { redoWorkbenchHistory(); return worldState.drilledHoles.length === 0 && listLinks(worldState).length === 0; })());
// Leave the world reset (clean state for the next section).
// (No further undo: §6 uses the pure seat table only.)

// ---------- §6. Plate seat table (Connect seats follow the plate) ----------
check("6: plate seat absent from Connect seats at boot",
  !allSeats().some((s) => s.id === "timing_plate_gear"));
appState.plateSeat = plateSeatForEnd(bm, "front", ph1.builder);
check("6: plate front seat in Connect seats at x 80.5",
  (() => { const s = allSeats().find((x) => x.id === "timing_plate_gear"); return s && s.localPos.x === 80.5 && s.siKind === "gear"; })(),
  JSON.stringify(allSeats().find((x) => x.id === "timing_plate_gear")));
appState.plateSeat = plateSeatForEnd(bm, "rear", ph1.builder);
check("6: plate rear seat moves to x -80.5",
  (() => { const s = allSeats().find((x) => x.id === "timing_plate_gear"); return s && s.localPos.x === -80.5; })());
// Drill one cam hole back (holes were cleared by §5) and check its
// socket IS a connect seat.
const cam2 = drillAtLocalPoint({ x: 68, y: 95, z: -62 }, { x: 1, y: 0, z: 0 }, "cam");
check("6: drilled cam hole socket is a Connect seat",
  cam2.ok && !!allSeats().find((s) => s.id === "cam_hole_1" && s.siKind === "gear" && s.kind === "hole"),
  allSeats().map((s) => s.id).join(","));

const passed = n - fails.length;
console.log(`\nPART4-WORKBENCH: ${passed}/${n} passed${fails.length ? ` — FAILED: ${fails.join("; ")}` : ""}`);
process.exitCode = fails.length ? 1 : 0;
