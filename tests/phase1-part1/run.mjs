// tests/phase1-part1/run.mjs — Part 1 verification harness (80 checks).
// Boots the restored Part 1 modules and re-proves the Part 1 record:
// 35 meshes by layer, displacement 0.477 L, dry mass 19.89 kg, world
// STANDARD default, Twin preset removed. Numbers are MEASURED; a check
// that fails reports the measured value, never the hoped-for one.
//
// KNOWN RESTORED-TREE DEFECTS (recorded, not fixed here — Stage 0 is a
// restore; the core rewrite is Part 2's job):
//  (a) world.js createWorld() defaults to "AUNGPAN", while builder.js,
//      bench.js and main.js all comment that the default is STANDARD.
//  (b) the old HMBlockPhysicsCore.step() reads old packet names
//      (combustion_peak_bar / coolant_inlet_C) while the Part 1 packet
//      renamed them (peak_press_bar / coolant_temp_C) and input_fallback
//      has no old-named entries — core.step() throws TypeError on the
//      first step, so Add Block / bench boot / workbench rebuild cannot
//      produce physics. Groups G/H record the cascade; groups A–F test
//      the modules that do not need a core step.

import * as THREE from "three";
import { fire } from "../builder-test/dom-stub.mjs";
import { appState } from "../../src/state.js";

const el = (id) => document.getElementById(id);
const results = [];
function check(n, name, ok, detail = "") {
  results.push({ n, name, ok: !!ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  [${String(n).padStart(2, "0")}] ${name}${detail ? "  — " + detail : ""}`);
}
function countMeshes(root) {
  let n = 0;
  root.traverse((c) => { if (c.isMesh) n++; });
  return n;
}
function countByLayer(root) {
  const counts = {};
  root.traverse((c) => {
    if (!c.isMesh) return;
    let layer = null, p = c.parent;
    while (p) {
      if (typeof p.name === "string" && p.name.startsWith("Layer_")) { layer = p.name.slice(6); break; }
      p = p.parent;
    }
    if (!layer) layer = `parent:${c.parent?.name || "?"}`;
    counts[layer] = (counts[layer] || 0) + 1;
  });
  return counts;
}

// ---- Module imports (dynamic so a throwing boot module can be caught) ----
const { REAL_ENGINE_PRESETS, DEFAULT_PRESET_KEY } = await import("../../src/config/presets.js");
const { BLOCK_PHYSICS_PARAMS, DEFAULT_BLOCK_INPUT } = await import("../../src/physics/parameters.js");
const { createWorld, WORLD_PRESETS } = await import("../../src/environment/world.js");
const { buildEngineBlockFoundation } = await import("../../src/geometry/block-builder.js");
const { createWorldState, registerPart, getPart, listParts, getBlockPart, addDrilledHole, logDrill, resetWorldState } = await import("../../src/physics/world-state.js");
const { computeGroupMassAndBottom, rebuildPedestals, WORLD_FLOOR_GROUP_NAME } = await import("../../src/geometry/pedestals.js");
const { buildLinerMesh, buildMainCapMesh, buildEngineMountMesh, buildDrilledHoleVisual } = await import("../../src/geometry/part-generators.js");
const { ensureStaged, stagedMassReport, FOUNDATION_CONFIG } = await import("../../src/builder/parts.js");

let benchErr = null;
try { await import("../../src/bench.js"); } catch (e) { benchErr = e; }
let builderErr = null;
try { await import("../../src/builder.js"); } catch (e) { builderErr = e; }

export async function main() {
  // ---- A. Presets / config (01-10) ----
  check(1, "A: 6 presets", REAL_ENGINE_PRESETS.length === 6, REAL_ENGINE_PRESETS.map((p) => p.key).join(","));
  check(2, "A: Twin preset hm_1cyl removed", !REAL_ENGINE_PRESETS.some((p) => p.key === "hm_1cyl"));
  check(3, "A: no preset key mentions Twin", !REAL_ENGINE_PRESETS.some((p) => /twin/i.test(p.key + p.label)));
  check(4, "A: default preset is custom_foundation_1cyl", DEFAULT_PRESET_KEY === "custom_foundation_1cyl", DEFAULT_PRESET_KEY);
  const def = REAL_ENGINE_PRESETS.find((p) => p.key === "custom_foundation_1cyl").config;
  check(5, "A: default bore 84", def.bore === 84, `bore=${def.bore}`);
  check(6, "A: default stroke 86", def.stroke === 86, `stroke=${def.stroke}`);
  check(7, "A: default deckHeight 215", def.deckHeight === 215, `deckHeight=${def.deckHeight}`);
  check(8, "A: default mainBore 56", def.mainBore === 56, `mainBore=${def.mainBore}`);
  check(9, "A: default balancerMode na", def.balancerMode === "na", def.balancerMode);
  check(10, "A: default material cast_iron_gg25", def.material === "cast_iron_gg25", def.material);

  // ---- B. Parameters phase1 group (11-24) ----
  const p1 = BLOCK_PHYSICS_PARAMS.phase1;
  check(11, "B: phase1 group exists", !!p1);
  check(12, "B: phase1 grade EST", p1?.grade === "EST", p1?.grade);
  check(13, "B: mounts rubber k 420", p1?.mounts?.rubber?.k_Nmm === 420, `k=${p1?.mounts?.rubber?.k_Nmm}`);
  check(14, "B: mounts rubber c 18", p1?.mounts?.rubber?.c_Ns_mm === 18, `c=${p1?.mounts?.rubber?.c_Ns_mm}`);
  check(15, "B: mounts poly k 1200", p1?.mounts?.poly?.k_Nmm === 1200, `k=${p1?.mounts?.poly?.k_Nmm}`);
  check(16, "B: mounts poly c 32", p1?.mounts?.poly?.c_Ns_mm === 32, `c=${p1?.mounts?.poly?.c_Ns_mm}`);
  check(17, "B: mounts solid k 4500", p1?.mounts?.solid?.k_Nmm === 4500, `k=${p1?.mounts?.solid?.k_Nmm}`);
  check(18, "B: mounts solid c 65", p1?.mounts?.solid?.c_Ns_mm === 65, `c=${p1?.mounts?.solid?.c_Ns_mm}`);
  check(19, "B: one-mount tilt 0.34 rad", p1?.mounts?.one_mount_tilt_rad === 0.34, `${p1?.mounts?.one_mount_tilt_rad}`);
  check(20, "B: drill edge factor 1.15", p1?.drill?.edge_factor === 1.15, `${p1?.drill?.edge_factor}`);
  check(21, "B: drill bore margin 3.5 mm", p1?.drill?.bore_margin_mm === 3.5, `${p1?.drill?.bore_margin_mm}`);
  check(22, "B: drill jacket margin 1.5 mm", p1?.drill?.jacket_margin_mm === 1.5, `${p1?.drill?.jacket_margin_mm}`);
  check(23, "B: drill oil margin 2.5 mm", p1?.drill?.oil_margin_mm === 2.5, `${p1?.drill?.oil_margin_mm}`);
  check(24, "B: drill pitch factor 2.2", p1?.drill?.pitch_factor === 2.2, `${p1?.drill?.pitch_factor}`);

  // ---- C. World (25-32) ----
  check(25, "C: STANDARD preset exists", !!WORLD_PRESETS.STANDARD);
  check(26, "C: STANDARD 101.325 kPa", WORLD_PRESETS.STANDARD?.ambient_kPa === 101.325, `${WORLD_PRESETS.STANDARD?.ambient_kPa}`);
  check(27, "C: STANDARD ambient 28 C", WORLD_PRESETS.STANDARD?.ambient_C === 28, `${WORLD_PRESETS.STANDARD?.ambient_C}`);
  check(28, "C: AUNGPAN 86.8 kPa", WORLD_PRESETS.AUNGPAN?.ambient_kPa === 86.8, `${WORLD_PRESETS.AUNGPAN?.ambient_kPa}`);
  const bootWorld = createWorld();
  check(29, "C: boot world default is STANDARD (documented)", bootWorld.preset === "STANDARD",
    `measured preset=${bootWorld.preset}, ${bootWorld.ambient_kPa} kPa (world.js defaults to AUNGPAN; builder/bench/main comments say STANDARD)`);
  const stdWorld = createWorld("STANDARD");
  check(30, "C: STANDARD air density 1.172 kg/m3", Math.abs(stdWorld.air_density_kg_m3 - 1.172) < 0.005, `${stdWorld.air_density_kg_m3}`);
  check(31, "C: humidity GAP (null)", bootWorld.humidity_pct === null, `${bootWorld.humidity_pct}`);
  check(32, "C: gravity 9.80665 m/s2", bootWorld.gravity_m_s2 === 9.80665, `${bootWorld.gravity_m_s2}`);

  // ---- D. Staged block (33-42) ----
  const st = ensureStaged();
  const mr = stagedMassReport();
  check(33, "D: mass report exists", !!mr && typeof mr === "object");
  check(34, "D: displacement 0.477 L", mr.displacement_L === 0.477, `${mr.displacement_L} L`);
  check(35, "D: dry mass 19.89 kg", mr.dry_mass_kg === 19.89, `${mr.dry_mass_kg} kg`);
  const byLayer = countByLayer(st.group);
  const totalMeshes = Object.values(byLayer).reduce((a, b) => a + b, 0);
  check(36, "D: 35 meshes total", totalMeshes === 35, `${totalMeshes} — ${JSON.stringify(byLayer)}`);
  check(37, "D: casting layer 23 meshes", byLayer.casting === 23, `${byLayer.casting}`);
  check(38, "D: water layer 3 meshes", byLayer.water === 3, `${byLayer.water}`);
  check(39, "D: oil layer 3 meshes", byLayer.oil === 3, `${byLayer.oil}`);
  check(40, "D: hardpoints layer 3 meshes", byLayer.hardpoints === 3, `${byLayer.hardpoints}`);
  check(41, "D: SocketGuides 3 meshes", byLayer["parent:SocketGuides"] === 3, `${byLayer["parent:SocketGuides"]}`);
  check(42, "D: mountSockets 2", st.blockMeta.mountSockets?.length === 2, `${st.blockMeta.mountSockets?.length}`);

  // ---- E. World-state registry (43-50) ----
  const ws = createWorldState();
  check(43, "E: createWorldState has parts Map", ws.parts instanceof Map);
  const part = registerPart(ws, { kind: "engine_block", name: "Block_1", mesh: null, massKg: 19.89 });
  check(44, "E: registerPart id P_001_engine_block", part.id === "P_001_engine_block", part.id);
  check(45, "E: getPart returns it", getPart(ws, part.id) === part);
  check(46, "E: listParts length 1", listParts(ws).length === 1, `${listParts(ws).length}`);
  check(47, "E: getBlockPart finds engine_block", getBlockPart(ws) === part);
  addDrilledHole(ws, { id: "DH_1", diamMm: 10, depthMm: 24 });
  check(48, "E: addDrilledHole stored", ws.drilledHoles.length === 1, `${ws.drilledHoles.length}`);
  for (let i = 0; i < 20; i++) logDrill(ws, { ok: true, msg: `hole ${i}` });
  check(49, "E: drill log keeps last 16", ws.drillLog.length === 16, `${ws.drillLog.length}`);
  resetWorldState(ws);
  check(50, "E: reset clears parts + seq", ws.parts.size === 0 && ws.partSeq === 1, `size=${ws.parts.size}, seq=${ws.partSeq}`);

  // ---- F. Pedestals + part generators (51-60) ----
  const probe = new THREE.Mesh(new THREE.BoxGeometry(100, 50, 80), new THREE.MeshStandardMaterial({ color: "#888888" }));
  probe.position.set(0, 25, 0);
  const mb = computeGroupMassAndBottom(probe);
  check(51, "F: computeGroupMassAndBottom massKg > 0", mb.massKg > 0, `${mb.massKg} kg`);
  check(52, "F: localBottomY finite", Number.isFinite(mb.localBottomY), `${mb.localBottomY}`);
  check(53, "F: cgLocal is Vector3", mb.cgLocal instanceof THREE.Vector3, `(${mb.cgLocal.x.toFixed(1)},${mb.cgLocal.y.toFixed(1)},${mb.cgLocal.z.toFixed(1)})`);
  check(54, "F: size is Vector3", mb.size instanceof THREE.Vector3, `${mb.size.x}x${mb.size.y}x${mb.size.z}`);
  const parent = new THREE.Group();
  const floorGroup = rebuildPedestals(parent, 90, 155);
  check(55, "F: rebuildPedestals returns HM_Physics_World", floorGroup?.name === WORLD_FLOOR_GROUP_NAME, floorGroup?.name);
  const peds = floorGroup.children.filter((c) => c.name.startsWith("Pedestal_"));
  check(56, "F: rebuildPedestals creates 2 pedestals", peds.length === 2, `${peds.length}`);
  const linerMesh = buildLinerMesh(FOUNDATION_CONFIG, st.blockMeta.boreSockets[0].linerLen);
  check(57, "F: buildLinerMesh returns Group with meshes", linerMesh.isGroup && countMeshes(linerMesh) >= 1, `${countMeshes(linerMesh)} meshes`);
  const capMesh = buildMainCapMesh(FOUNDATION_CONFIG);
  check(58, "F: buildMainCapMesh returns Group with meshes", capMesh.isGroup && countMeshes(capMesh) >= 1, `${countMeshes(capMesh)} meshes`);
  const mountMesh = buildEngineMountMesh(FOUNDATION_CONFIG, -1);
  check(59, "F: buildEngineMountMesh returns Group with meshes", mountMesh.isGroup && countMeshes(mountMesh) >= 1, `${countMeshes(mountMesh)} meshes`);
  const dhVisual = buildDrilledHoleVisual({ localPos: new THREE.Vector3(10, 20, 30), localNormal: new THREE.Vector3(0, 1, 0) });
  check(60, "F: buildDrilledHoleVisual placed at hole pos", dhVisual.isGroup && dhVisual.position.equals(new THREE.Vector3(10, 20, 30)),
    `(${dhVisual.position.x},${dhVisual.position.y},${dhVisual.position.z})`);

  // ---- G. Builder boot via DOM stub (61-72) ----
  check(61, "G: builder.js imports without throwing", !builderErr, builderErr ? `${builderErr.constructor.name}: ${builderErr.message}` : "");
  check(62, "G: empty scene 0 meshes at boot", countMeshes(appState.blockRoot) === 0, `${countMeshes(appState.blockRoot)} meshes`);
  let addErr = null;
  try { el("palBlock").click(); } catch (e) { addErr = e; }
  check(63, "G: Add Block click runs without throwing", !addErr, addErr ? `${addErr.constructor.name}: ${addErr.message} (old core reads coolant_inlet_C; Part 1 packet renamed it)` : "");
  check(64, "G: Add Block 35 meshes", countMeshes(appState.blockRoot) === 35, `${countMeshes(appState.blockRoot)} meshes`);
  check(65, "G: blkDisp 0.477 L", el("blkDisp").textContent === "0.477 L", JSON.stringify(el("blkDisp").textContent));
  check(66, "G: blkOilP pressures", /^\d+\.\d+ \/ \d+\.\d+ bar$/.test(el("blkOilP").textContent), JSON.stringify(el("blkOilP").textContent));
  check(67, "G: blkSf shows SF", el("blkSf").textContent.includes("SF"), JSON.stringify(el("blkSf").textContent));
  check(68, "G: palBlock disabled after add", el("palBlock").disabled === true);
  el("palLiner").click();
  check(69, "G: liner add increments partCount to 2", el("partCount").textContent === "2", el("partCount").textContent);
  el("partRemove").click();
  check(70, "G: Remove deletes selected part", el("partCount").textContent === "1", el("partCount").textContent);
  el("btnClear").click();
  check(71, "G: Clear empties scene", el("partCount").textContent === "0" && countMeshes(appState.blockRoot) === 0,
    `partCount=${el("partCount").textContent}, meshes=${countMeshes(appState.blockRoot)}`);
  check(72, "G: palBlock re-enabled after Clear", el("palBlock").disabled === false);

  // ---- H. Bench boot via DOM stub (73-80) ----
  check(73, "H: bench.js imports without throwing", !benchErr, benchErr ? `${benchErr.constructor.name}: ${benchErr.message} (core.step at bench boot)` : "");
  check(74, "H: benchDisp 0.477 L", el("benchDisp").textContent === "0.477 L", JSON.stringify(el("benchDisp").textContent));
  check(75, "H: statusWorld shows boot preset", ["STANDARD", "AUNGPAN"].includes(el("statusWorld").textContent), JSON.stringify(el("statusWorld").textContent));
  check(76, "H: benchOilP pressures", /^\d+\.\d+ \/ \d+\.\d+ bar$/.test(el("benchOilP").textContent), JSON.stringify(el("benchOilP").textContent));
  check(77, "H: benchSf shows kN + SF", el("benchSf").textContent.includes("kN") && el("benchSf").textContent.includes("SF"), JSON.stringify(el("benchSf").textContent));
  check(78, "H: benchWorldHumidity GAP", el("benchWorldHumidity").textContent === "GAP", JSON.stringify(el("benchWorldHumidity").textContent));
  check(79, "H: socket oil quantity rendered", el("sockOilQ").textContent.includes("Pa") || el("sockOilQ").innerHTML.includes("Pa"),
    JSON.stringify(el("sockOilQ").textContent || el("sockOilQ").innerHTML));
  check(80, "H: engine select has no hm_1cyl option", !el("benchEngineSel").innerHTML.includes("hm_1cyl"),
    el("benchEngineSel").innerHTML.slice(0, 120));

  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok).map((r) => `[${String(r.n).padStart(2, "0")}] ${r.name}`);
  console.log(`\nPHASE1-PART1: ${passed}/${results.length} passed`);
  if (failed.length) console.log(`FAILED:\n${failed.map((f) => "  " + f).join("\n")}`);
  return passed === results.length ? 0 : 1;
}
