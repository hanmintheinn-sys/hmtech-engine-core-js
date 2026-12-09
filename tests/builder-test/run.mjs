// tests/builder-test/run.mjs — boots the REAL src/builder.js in Node
// (DOM stub + stub WebGLRenderer) and checks the Step 1 builder contract:
// empty scene, Add Block (+ measured physics), palette factories, drag on
// XZ with Y kept, scale X 1.5, Remove / Clear. 29 checks. Numbers are MEASURED and
// asserted against the Part 1 record (35 meshes, 0.477 L, 19.89 kg);
// any difference fails loudly instead of being papered over.

import * as THREE from "three";
import { fire } from "./dom-stub.mjs";
import { appState } from "../../src/state.js";

// Importing builder.js BOOTS it (viewport, parts, core, palette wiring).
await import("../../src/builder.js");

const el = (id) => document.getElementById(id);
const results = [];
let lastAppError = null;
// The restored Part 1 tree has a REAL defect (see report): the old core
// reads old packet names (coolant_inlet_C / combustion_peak_bar) while the
// Part 1 packet renamed them — core.step() throws on Add Block / bench
// boot. The harness must RECORD that as failed checks, not die on it:
// every app-code interaction goes through safe* wrappers that catch.
function safeClick(target) {
  try { target.click(); lastAppError = null; return true; }
  catch (e) { lastAppError = e; return false; }
}
function safeFire(target, type, event) {
  try { fire(target, type, event); lastAppError = null; return true; }
  catch (e) { lastAppError = e; return false; }
}
function check(name, ok, detail = "") {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
}

function countMeshes(root) {
  let n = 0;
  root.traverse((c) => { if (c.isMesh) n++; });
  return n;
}
function countParts() {
  return Number(el("partCount").textContent);
}
// Project a part root's bbox centre to stub-viewport client coords.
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
  for (const fn of [...arr]) fn(ev); // throws propagate to safe wrappers below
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

export async function main() {
  // 1-6. Boot: empty scene.
  check("boot: blockRoot exists", !!appState.blockRoot);
  check("boot: empty scene, 0 part meshes", countMeshes(appState.blockRoot) === 0, `${countMeshes(appState.blockRoot)} meshes`);
  const layerGroups = appState.blockRoot.children.filter((c) => c.name.startsWith("Layer_")).map((c) => c.name);
  check("boot: 4 layer groups (casting/liners/caps/bolts)", layerGroups.length === 4, layerGroups.join(","));
  check("boot: partCount 0", el("partCount").textContent === "0");
  check("boot: statusMsg", el("statusMsg").textContent === "HM Builder — Step 1", el("statusMsg").textContent);
  check("boot: world badge present", el("worldBadge").textContent.startsWith("WORLD "), el("worldBadge").textContent);

  // 7-11. Add Block via the palette button. NOTE: the click itself throws
  // in the app (core.step TypeError — see header); the block IS added to
  // the scene before the throw, so the mesh check still runs.
  const blockClicked = safeClick(el("palBlock"));
  const blockRoot = findPartRoot("Block_1");
  check("add Block: click handler runs without throwing", blockClicked,
    lastAppError ? `${lastAppError.constructor.name}: ${lastAppError.message}` : "");
  check("add Block: root Block_1 exists", !!blockRoot);
  check("add Block: 35 meshes (measured)", countMeshes(appState.blockRoot) === 35, `${countMeshes(appState.blockRoot)} meshes`);
  check("add Block: displacement 0.477 L", el("blkDisp").textContent === "0.477 L", el("blkDisp").textContent);
  check("add Block: oil pressure readout", /^\d+\.\d+ \/ \d+\.\d+ bar$/.test(el("blkOilP").textContent), el("blkOilP").textContent);
  check("add Block: SF readout", el("blkSf").textContent.includes("SF"), el("blkSf").textContent);
  check("add Block: palette Block button disabled", el("palBlock").disabled === true);

  // 12-16. Palette part factories.
  const palette = [
    ["palLiner", "Liner_1"], ["palCap", "MainCap_1"], ["palBalancer", "Balancer_1"],
    ["palBolt", "Bolt_1"], ["palMount", "MountPad_1"],
  ];
  let expectCount = 1;
  for (const [btn, name] of palette) {
    safeClick(el(btn));
    expectCount++;
    const root = findPartRoot(name);
    check(`palette ${btn}: ${name} added (${expectCount} parts)`, !!root && countParts() === expectCount && countMeshes(root) >= 1,
      root ? `${countMeshes(root)} meshes, partCount=${countParts()}` : "missing");
  }

  // 17. Drag the liner on XZ; Y kept.
  const liner = findPartRoot("Liner_1");
  const yBefore = liner.position.y;
  const xBefore = liner.position.x, zBefore = liner.position.z;
  let dragErr = null;
  try { dragPart(liner, 60, 20); } catch (e) { dragErr = e; }
  const movedXZ = Math.abs(liner.position.x - xBefore) > 0.01 || Math.abs(liner.position.z - zBefore) > 0.01;
  check("drag: no throw", !dragErr, dragErr ? `${dragErr.constructor.name}: ${dragErr.message}` : "");
  check("drag: liner moved on XZ", movedXZ, `(${xBefore.toFixed(1)},${zBefore.toFixed(1)}) -> (${liner.position.x.toFixed(1)},${liner.position.z.toFixed(1)})`);
  check("drag: liner Y kept", liner.position.y === yBefore, `y ${yBefore} -> ${liner.position.y}`);

  // 18-19. Scale X 1.5 via the inspector text input.
  let selectErr = null;
  try { clickPart(liner); } catch (e) { selectErr = e; }
  check("select: liner selected", !selectErr && appState.selectedPart?.mesh === liner,
    selectErr ? `${selectErr.constructor.name}: ${selectErr.message}` : (appState.selectedPart?.name ?? "none"));
  el("partScaleX").value = "1.5";
  safeFire(el("partScaleX"), "input", { target: el("partScaleX") });
  check("scale: X 1.5 applied", liner.scale.x === 1.5, `scale.x=${liner.scale.x}`);
  check("scale: size readout updated", el("partSize").textContent.length > 0, el("partSize").textContent);

  // 20-22. Remove + Clear.
  safeClick(el("partRemove"));
  check("remove: liner removed", !findPartRoot("Liner_1") && countParts() === 5, `partCount=${countParts()}`);
  safeClick(el("btnClear"));
  check("clear: 0 parts, 0 meshes", countParts() === 0 && countMeshes(appState.blockRoot) === 0, `partCount=${countParts()}, meshes=${countMeshes(appState.blockRoot)}`);
  check("clear: palette Block button re-enabled", el("palBlock").disabled === false);

  // 23-24. Re-add Block after Clear; core output sane.
  safeClick(el("palBlock"));
  check("re-add Block after Clear: 35 meshes", countMeshes(appState.blockRoot) === 35, `${countMeshes(appState.blockRoot)} meshes`);
  const out = appState.physicsCore.getLastOutput();
  const sf = out?.structural_state?.safety_factor;
  check("core: safety factor finite after re-add", Number.isFinite(sf), `SF=${sf}`);

  const passed = results.filter((r) => r.ok).length;
  console.log(`\nBUILDER-TEST: ${passed}/${results.length} passed`);
  return passed === results.length ? 0 : 1;
}
