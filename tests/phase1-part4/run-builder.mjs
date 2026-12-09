// tests/phase1-part4/run-builder.mjs — Part 4 BUILDER runner.
// Boots the REAL src/builder.js in Node (DOM stub + stub WebGLRenderer,
// same infra as tests/builder-test) and proves the Part 4 builder
// contract: pure history stack (§0), plate + oil-cooler pure modules
// (§1), placement-lane stub (§2), and the live builder UI round-trips
// (§3–§8): add/remove/move/scale/copy-paste/clear/plate/cooler, each
// undone and redone with ids and state restored exactly. Numbers are
// MEASURED (plate seats 80.5 / −80.5 mm, copy offset 60 mm, drill
// points from the solver probe); a check that fails reports the
// measured value, never the hoped-for one.
//
// Run: `node setup.mjs` (from tests/phase1-part4) or directly:
//   `node --import ./setup-builder.mjs` — see setup.mjs.
// Exit 0 = all pass. Prints PART4-BUILDER: n/n.

import * as THREE from "three";
import { fire } from "../builder-test/dom-stub.mjs";
import { appState } from "../../src/state.js";
import { BLOCK_PHYSICS_PARAMS } from "../../src/physics/parameters.js";
import { createWorldState, snapshotWorldState, restoreWorldState } from "../../src/physics/world-state.js";
import { createLink, addLink } from "../../src/physics/socket-links.js";
import {
  createHistory, pushHistory, undoHistory, redoHistory,
  canUndo, canRedo, historySize, clearHistory
} from "../../src/builder/history.js";
import { plateSeatForEnd, movePlateLinks, PLATE_SOCKET_ID } from "../../src/builder/plate.js";
import { oilCoolerSeats, createOilCoolerSocket, feedOilCoolerSocket } from "../../src/builder/oil-cooler.js";
import { PLACEMENT_LANE, placementLaneHooks } from "../../src/builder/placement-lane.js";
import * as placementLaneNs from "../../src/builder/placement-lane.js";
import { toSI } from "../../src/physics/sockets.js";
import { OIL_DENSITY_KG_M3 } from "../../src/environment/fluids.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

let n = 0;
const fails = [];
function check(name, ok, detail = "") {
  n++;
  if (!ok) fails.push(name);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
}
const eq = (a, b, tol) => Math.abs(a - b) <= tol;

// ---------- §0. History stack (pure) ----------
{
  const h = createHistory(3);
  check("0: undo on empty -> null", undoHistory(h) === null);
  check("0: redo on empty -> null", redoHistory(h) === null);
  check("0: canUndo/canRedo false on empty", !canUndo(h) && !canRedo(h));
  let state = 0;
  pushHistory(h, "a", () => { state = 0; }, () => { state = 1; });
  pushHistory(h, "b", () => { state = 1; }, () => { state = 2; });
  check("0: push two, size 2", historySize(h) === 2, `size=${historySize(h)}`);
  check("0: undo returns label b, state 1", undoHistory(h) === "b" && state === 1, `state=${state}`);
  check("0: redo returns label b, state 2", redoHistory(h) === "b" && state === 2, `state=${state}`);
  check("0: undo twice returns a, state 0", undoHistory(h) === "b" && undoHistory(h) === "a" && state === 0, `state=${state}`);
  check("0: redo tail dropped on new push", (() => {
    pushHistory(h, "c", () => { state = 0; }, () => { state = 3; });
    return historySize(h) === 1 && !canRedo(h) && state === 0;
  })(), `size=${historySize(h)}`);
  check("0: bound 3 drops oldest", (() => {
    const h3 = createHistory(3);
    for (let i = 1; i <= 5; i++) pushHistory(h3, `e${i}`, () => {}, () => {});
    return historySize(h3) === 3 && h3.entries[0].label === "e3" && h3.entries[2].label === "e5";
  })(), "labels e3..e5");
  check("0: bound 50 holds 50, drops oldest", (() => {
    const h50 = createHistory(BLOCK_PHYSICS_PARAMS.phase1.builder.history_limit);
    for (let i = 1; i <= 55; i++) pushHistory(h50, `e${i}`, () => {}, () => {});
    return historySize(h50) === 50 && h50.entries[0].label === "e6";
  })(), `limit=${BLOCK_PHYSICS_PARAMS.phase1.builder.history_limit}`);
  check("0: clear empties", (() => { clearHistory(h); return historySize(h) === 0 && !canUndo(h); })());
  check("0: bad limit throws", (() => { try { createHistory(0); return false; } catch (e) { return e.message.includes("limit"); } })());
  check("0: entry without fns throws", (() => { try { pushHistory(createHistory(5), "x", null, () => {}); return false; } catch (e) { return e.message.includes("undo + redo"); } })());
  check("0: failed undo leaves index", (() => {
    const hf = createHistory(5);
    pushHistory(hf, "boom", () => { throw new Error("boom"); }, () => {});
    try { undoHistory(hf); return false; } catch (e) { return canUndo(hf) && hf.index === 0; }
  })());
}

// ---------- §1. Plate + oil cooler (pure) ----------
const bm = (() => {
  // The staged blockMeta (measured): totalLenX 150, frontX 75, rearX −75.
  return { frontX: 75, rearX: -75, ccWidthZ: 148, oilPipesMeta: [{ a: { x: 71, y: 58, z: -64 }, b: { x: -71, y: 58, z: -64 }, r: 6 }] };
})();
const BP = BLOCK_PHYSICS_PARAMS.phase1.builder;
check("1: plate front seat x 80.5, teeth 36, gear",
  (() => { const s = plateSeatForEnd(bm, "front", BP); return s.localPos.x === 80.5 && s.teeth === 36 && s.kind === "gear" && s.id === PLATE_SOCKET_ID; })(),
  JSON.stringify(plateSeatForEnd(bm, "front", BP)));
check("1: plate rear seat x -80.5",
  plateSeatForEnd(bm, "rear", BP).localPos.x === -80.5,
  `${plateSeatForEnd(bm, "rear", BP).localPos.x}`);
check("1: plate bad end throws", (() => { try { plateSeatForEnd(bm, "side", BP); return false; } catch (e) { return e.message.includes("Unknown plate end"); } })());
check("1: oil cooler seats front/rear from gallery ends",
  (() => {
    const seats = oilCoolerSeats(bm);
    return seats.length === 2 && seats[0].id === "oil_cooler_front" && seats[0].pos.x === 71 && seats[0].pos.y === 58 && seats[0].pos.z === -64
      && seats[1].id === "oil_cooler_rear" && seats[1].pos.x === -71;
  })(), JSON.stringify(oilCoolerSeats(bm)));
check("1: oil cooler seats empty without gallery", oilCoolerSeats(null).length === 0 && oilCoolerSeats({}).length === 0);
check("1: cooler socket pipe, undriven nulls",
  (() => { const s = createOilCoolerSocket("oil_cooler_front"); return s.kind === "pipe" && s.quantities.pressure_Pa === null && s.quantities.mass_flow_kg_s === null && s.quantities.temperature_K === null; })());
check("1: cooler socket stays undriven without output",
  (() => { const s = createOilCoolerSocket("oil_cooler_front"); feedOilCoolerSocket(s, null, null, OIL_DENSITY_KG_M3); return s.quantities.pressure_Pa === null; })());
check("1: cooler socket fed from real output (SI)",
  (() => {
    const s = createOilCoolerSocket("oil_cooler_front");
    feedOilCoolerSocket(s, { engine_name: "block", fluid_state: { oil_pressure_front_bar: 3.08, oil_flow_Lmin: 12.3 } }, { oil_temp_C: 94 }, OIL_DENSITY_KG_M3);
    return s.quantities.pressure_Pa === 308000
      && eq(s.quantities.mass_flow_kg_s, toSI.volFlowToMassFlow(toSI.lMinToM3s(12.3), OIL_DENSITY_KG_M3), 1e-9)
      && s.quantities.temperature_K === 367.15;
  })(), `q=${JSON.stringify(createOilCoolerSocket("x").quantities)}`);
check("1: movePlateLinks front->rear moves plate link only",
  (() => {
    const reg = createWorldState();
    const mk = (from, to, kind = "gear", tf = 36, tt = 20) => {
      const r = createLink({ fromSocket: from, toSocket: to, kind, teethFrom: tf, teethTo: tt, fromPos: { x: 0, y: 0, z: 0 }, toPos: { x: 0, y: 0, z: 0 }, params: BLOCK_PHYSICS_PARAMS.phase1.teeth });
      return addLink(reg, r.link);
    };
    const plateLink = mk(PLATE_SOCKET_ID, "cap_1");
    const other = mk("bore_1", "cap_2");
    const seats = (end) => {
      const p = plateSeatForEnd(bm, end, BP);
      return (id) => id === PLATE_SOCKET_ID ? p.localPos : id === "cap_1" ? { x: -71, y: 0, z: 0 } : id === "cap_2" ? { x: 71, y: 0, z: 0 } : { x: 0, y: 215, z: 0 };
    };
    // Seat the links at the front plate first (distance 80.5 - (-71) = 151.5).
    movePlateLinks(reg, seats("front"), BLOCK_PHYSICS_PARAMS.phase1.teeth);
    const dFront = plateLink.centerDistance_mm;
    const moved = movePlateLinks(reg, seats("rear"), BLOCK_PHYSICS_PARAMS.phase1.teeth);
    return eq(dFront, 151.5, 1e-9) && eq(plateLink.centerDistance_mm, 9.5, 1e-9)
      && plateLink.ratio === 1.8 && moved.length === 1 && moved[0] === plateLink.id
      && other.centerDistance_mm === 0; // non-plate link untouched (was 0, stays 0)
  })());
check("1: snapshot/restore round-trips registry ids",
  (() => {
    const reg = createWorldState();
    const r = createLink({ fromSocket: "bore_1", toSocket: "cap_1", kind: "gear", teethFrom: 20, teethTo: 40, params: BLOCK_PHYSICS_PARAMS.phase1.teeth });
    addLink(reg, r.link);
    reg.structState.damagePct = 40;
    const snap = snapshotWorldState(reg);
    reg.links.length = 0; reg.structState.damagePct = 0;
    restoreWorldState(reg, snap);
    return reg.links.length === 1 && reg.links[0].id === "L_001" && reg.structState.damagePct === 40;
  })());

// ---------- §2. Placement lane stub ----------
check("2: lane status STUB", PLACEMENT_LANE.status === "STUB");
check("2: lane hooks name the registry (addPart / placeOnGrid / registerPart / pushHistory)",
  (() => {
    const h = placementLaneHooks();
    const joined = JSON.stringify(h);
    return joined.includes("addPart") && joined.includes("placeOnGrid") && joined.includes("registerPart") && joined.includes("pushHistory");
  })());
check("2: lane exports no place-model code",
  !("placeModel" in placementLaneNs) && !("pickPosition" in placementLaneNs) && typeof placementLaneNs.placementLaneHooks === "function",
  Object.keys(placementLaneNs).join(","));
check("2: lane source contains no implementation (no placeModel/pickPosition fn)",
  (() => {
    const src = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../src/builder/placement-lane.js"), "utf8");
    return !src.includes("export function placeModel") && !src.includes("export function pickPosition") && !src.includes("export function placePart");
  })());

// ---- Boot the real builder (builder.js) ----
await import("../../src/builder.js");
const el = (id) => document.getElementById(id);
const results = [];
function countMeshes(root) {
  let n = 0;
  root.traverse((c) => { if (c.isMesh) n++; });
  return n;
}
function countParts() { return Number(el("partCount").textContent); }
function screenPosOf(root) {
  appState.scene.updateMatrixWorld(true);
  appState.camera.updateMatrixWorld();
  const box = new THREE.Box3().setFromObject(root);
  const c = box.getCenter(new THREE.Vector3()).project(appState.camera);
  const rect = appState.renderer.domElement.getBoundingClientRect();
  return { x: ((c.x + 1) / 2) * rect.width, y: ((1 - c.y) / 2) * rect.height };
}
function pointerOnDom(type, x, y) {
  const domEl = appState.renderer.domElement;
  const arr = domEl._listeners.get(type) || [];
  const ev = { type, clientX: x, clientY: y, target: domEl, currentTarget: domEl, preventDefault() {}, stopPropagation() {} };
  for (const fn of [...arr]) fn(ev);
}
function clickPart(root) {
  const p = screenPosOf(root);
  pointerOnDom("pointerdown", p.x, p.y);
  pointerOnDom("pointerup", p.x, p.y);
}
function dragPart(root, dx, dy) {
  const p0 = screenPosOf(root);
  pointerOnDom("pointerdown", p0.x, p0.y);
  pointerOnDom("pointermove", p0.x + dx, p0.y + dy);
  pointerOnDom("pointerup", p0.x + dx, p0.y + dy);
}
function findPartRoot(name) {
  let found = null;
  appState.blockRoot.traverse((c) => {
    if (c.userData && c.userData.isPartRoot && c.name === name) found = c;
  });
  return found;
}
function findInScene(name) {
  let found = null;
  appState.scene.traverse((c) => { if (!found && c.name === name) found = c; });
  return found;
}
const hist = () => appState.history;

// ---------- §3. Boot + add / undo / redo ----------
check("3: boot empty, history empty, undo/redo disabled",
  countMeshes(appState.blockRoot) === 0 && countParts() === 0 && historySize(hist()) === 0 && el("btnUndo").disabled && el("btnRedo").disabled);
el("palLiner").click();
const liner = findPartRoot("Liner_1");
check("3: add Liner_1 (1 part, history 1)", !!liner && countParts() === 1 && historySize(hist()) === 1, `parts=${countParts()}`);
el("btnUndo").click();
check("3: undo add -> 0 parts, Liner_1 gone", countParts() === 0 && !findPartRoot("Liner_1"));
check("3: undo leaves redo enabled", !el("btnRedo").disabled);
el("btnRedo").click();
check("3: redo add -> Liner_1 back, SAME id", !!findPartRoot("Liner_1") && countParts() === 1, `parts=${countParts()}`);

// ---------- §4. Copy (paste comes after the drag: a pasted clone at
// +60/+60 occludes the original from the camera, and the drag ray
// would grab the clone instead of Liner_1) ----------
clickPart(findPartRoot("Liner_1"));
check("4: select Liner_1", appState.selectedPart?.mesh === findPartRoot("Liner_1"), appState.selectedPart?.name ?? "none");
el("btnCopy").click();
check("4: copy status", el("statusMsg").textContent === "COPY Liner_1", el("statusMsg").textContent);

// ---------- §5. Drag move round-trip ----------
// (Only Liner_1 in the scene: the drag ray hits it, not a clone.)
const linerA = findPartRoot("Liner_1");
const posBefore = linerA.position.clone();
dragPart(linerA, 60, 20);
const posAfter = linerA.position.clone();
const moved = Math.abs(posAfter.x - posBefore.x) > 0.01 || Math.abs(posAfter.z - posBefore.z) > 0.01;
check("5: drag moves liner on XZ", moved, `(${posBefore.x.toFixed(1)},${posBefore.z.toFixed(1)}) -> (${posAfter.x.toFixed(1)},${posAfter.z.toFixed(1)})`);
check("5: drag Y kept", linerA.position.y === posBefore.y, `y ${posBefore.y} -> ${linerA.position.y}`);
el("btnUndo").click();
check("5: undo drag -> position back",
  eq(linerA.position.x, posBefore.x, 1e-9) && eq(linerA.position.z, posBefore.z, 1e-9),
  `(${linerA.position.x.toFixed(1)},${linerA.position.z.toFixed(1)})`);
el("btnRedo").click();
check("5: redo drag -> position moved again",
  eq(linerA.position.x, posAfter.x, 1e-9) && eq(linerA.position.z, posAfter.z, 1e-9),
  `(${linerA.position.x.toFixed(1)},${linerA.position.z.toFixed(1)})`);

// ---------- §6. Scale round-trip ----------
clickPart(linerA);
el("partScaleX").value = "1.5";
fire(el("partScaleX"), "input", { target: el("partScaleX") });
fire(el("partScaleX"), "change", { target: el("partScaleX") });
check("6: scale X 1.5 applied", linerA.scale.x === 1.5, `scale.x=${linerA.scale.x}`);
el("btnUndo").click();
check("6: undo scale -> 1.0", linerA.scale.x === 1, `scale.x=${linerA.scale.x}`);
el("btnRedo").click();
check("6: redo scale -> 1.5", linerA.scale.x === 1.5, `scale.x=${linerA.scale.x}`);

// ---------- §6b. Paste (clipboard still holds Liner_1 from §4) ----------
const linerPos = findPartRoot("Liner_1").position.clone();
el("btnPaste").click();
const liner2 = findPartRoot("Liner_2");
check("6b: paste -> NEW id Liner_2 (never reuses Liner_1)", !!liner2 && liner2 !== findPartRoot("Liner_1"), liner2?.name ?? "missing");
check("6b: paste offset +60/+60 mm",
  liner2 && eq(liner2.position.x - linerPos.x, 60, 1e-9) && eq(liner2.position.z - linerPos.z, 60, 1e-9),
  liner2 ? `(${liner2.position.x.toFixed(1)},${liner2.position.z.toFixed(1)}) vs (${linerPos.x.toFixed(1)},${linerPos.z.toFixed(1)})` : "missing");
check("6b: paste copy is lone (socketId null)", liner2 && liner2.userData.socketId == null, `socketId=${liner2?.userData.socketId}`);
el("btnUndo").click();
check("6b: undo paste -> Liner_2 gone, Liner_1 stays", !findPartRoot("Liner_2") && !!findPartRoot("Liner_1"));
el("btnRedo").click();
check("6b: redo paste -> Liner_2 back", !!findPartRoot("Liner_2"));

// ---------- §7. Plate front / rear ----------
// (The plate seats come from the staged blockMeta; no Block needed.)
el("plateEnd").value = "front";
fire(el("plateEnd"), "change", { target: el("plateEnd") });
check("7: plate front seat x 80.5",
  appState.plateSeat?.end === "front" && appState.plateSeat.localPos.x === 80.5,
  JSON.stringify(appState.plateSeat));
check("7: plate front mesh in scene", !!findInScene("TimingPlate_front"));
check("7: plate seat readout", el("plateSeat").textContent === "timing_plate_gear · front · 36T", el("plateSeat").textContent);
el("plateEnd").value = "rear";
fire(el("plateEnd"), "change", { target: el("plateEnd") });
check("7: plate rear seat x -80.5, mesh moved",
  appState.plateSeat?.end === "rear" && appState.plateSeat.localPos.x === -80.5 && !!findInScene("TimingPlate_rear") && !findInScene("TimingPlate_front"),
  JSON.stringify(appState.plateSeat));
el("btnUndo").click();
check("7: undo plate -> front again",
  appState.plateSeat?.end === "front" && appState.plateSeat.localPos.x === 80.5, JSON.stringify(appState.plateSeat));
el("btnRedo").click();
check("7: redo plate -> rear again", appState.plateSeat?.end === "rear", JSON.stringify(appState.plateSeat));

// ---------- §8. Block + oil cooler + Clear ----------
// Paste of a Block is rejected (one Block at a time).
el("palBlock").click();
const block = findPartRoot("Block_1");
check("8: add Block_1", !!block && countParts() === 3, `parts=${countParts()}`);
clickPart(block);
el("btnCopy").click();
el("btnPaste").click();
check("8: paste Block rejected (one Block at a time)",
  el("statusMsg").textContent === "one Block at a time" && countParts() === 3,
  `${el("statusMsg").textContent}, parts=${countParts()}`);
check("8: physics live after Block (SF readout)", el("blkSf").textContent.includes("SF"), el("blkSf").textContent);

// (Block_1 live: the cooler socket is fed from the real core output.)
el("coolerSeat").value = "oil_cooler_front";
el("btnCoolerPlace").click();
check("8: cooler placed at front seat",
  appState.oilCooler?.seatId === "oil_cooler_front" && !!findInScene("OilCooler_front"),
  appState.oilCooler?.seatId ?? "none");
check("8: cooler SI fed from live output (not nulls)",
  (() => {
    const q = appState.oilCooler.socket.quantities;
    const out = appState.physicsCore.getLastOutput().fluid_state;
    return q.pressure_Pa === toSI.barToPa(out.oil_pressure_front_bar)
      && eq(q.mass_flow_kg_s, toSI.volFlowToMassFlow(toSI.lMinToM3s(out.oil_flow_Lmin), OIL_DENSITY_KG_M3), 1e-9)
      && q.temperature_K === toSI.cToK(appState.physicsCore.input.oil_temp_C);
  })(), el("coolerSI").textContent);
check("8: cooler SI readout shows bar", el("coolerSI").textContent.includes("bar"), el("coolerSI").textContent);
el("btnUndo").click();
check("8: undo cooler -> gone", !appState.oilCooler && !findInScene("OilCooler_front"));
el("btnRedo").click();
check("8: redo cooler -> back at front", appState.oilCooler?.seatId === "oil_cooler_front" && !!findInScene("OilCooler_front"));

// Clear: everything (parts + plate + cooler) goes; ONE undo restores all.
const partsBeforeClear = countParts();
el("btnClear").click();
check("8: clear -> 0 parts, no plate, no cooler",
  countParts() === 0 && !appState.plateSeat && !appState.oilCooler && !findInScene("TimingPlate_rear") && !findInScene("OilCooler_front"),
  `parts=${countParts()}`);
check("8: clear re-enables Block button", el("palBlock").disabled === false);
el("btnUndo").click();
check("8: undo clear restores everything (same ids)",
  countParts() === partsBeforeClear && !!findPartRoot("Block_1") && !!findPartRoot("Liner_1") && !!findPartRoot("Liner_2")
  && appState.plateSeat?.end === "rear" && appState.oilCooler?.seatId === "oil_cooler_front",
  `parts=${countParts()}, plate=${appState.plateSeat?.end}, cooler=${appState.oilCooler?.seatId}`);
check("8: undo clear restores Block button disabled", el("palBlock").disabled === true);
el("btnRedo").click();
check("8: redo clear -> 0 parts again", countParts() === 0, `parts=${countParts()}`);

const passed = n - fails.length;
console.log(`\nPART4-BUILDER: ${passed}/${n} passed${fails.length ? ` — FAILED: ${fails.join("; ")}` : ""}`);
process.exitCode = fails.length ? 1 : 0;
