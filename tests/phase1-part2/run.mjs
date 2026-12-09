// tests/phase1-part2/run.mjs — Part 2 verification harness (98 checks).
// Proves the Part 2 rebuild first-hand: Appendix A parity (exact),
// default-reference numbers, live mounts (tilt/fall), damage/crash/
// repair, the drill solver's 5 guards, output packet + HMFoundationEnv
// bridge, and the no-params audit. Numbers are MEASURED; a check that
// fails reports the measured value, never the hoped-for one.
//
// Reference values (diff report Appendix A + brief):
//   Appendix A point (bore 78, GG25 yield 245, liner 4.0, wall 9.0,
//   web 18, mainBore 40, semi_closed, 4bolt, ribs, wet liner, seals on,
//   rpm 2200, peak 95, coolant 86 C, oil 94 C, coolant press 1.2 bar,
//   ambient 28 C): oil 3.04/2.92 bar, flow 10.12 L/min, coolant
//   34.10 L/min, force 45.4 kN, web 65.6 MPa, hoop 112.2 MPa,
//   bore +88.2 um, SF 3.36.
//   Default reference (Phase 1 generic config 84x86): force 52.6 kN,
//   web 48.9 MPa, hoop 78.0 MPa, bore +95.0 um, SF 4.83; mounts
//   fL 97.6 / fR 97.4 N, deflection 0.232 mm.

import * as THREE from "three";
import { readFileSync } from "node:fs";
import { appState } from "../../src/state.js";
import { METAL_MATERIALS } from "../../src/materials/index.js";
import { BLOCK_PHYSICS_PARAMS, DEFAULT_BLOCK_INPUT } from "../../src/physics/parameters.js";
import { createWorld, worldToInput } from "../../src/environment/world.js";
import { HMBlockPhysicsCore } from "../../src/physics/block-core.js";
import {
  mountSpecFor, validMountTypes, withMountType, computeMountLoads,
  createMountBody, stepMountBody, computeMountTilt
} from "../../src/physics/mounts.js";
import {
  computeStructural, createStructuralState, stepDamage,
  fractureCrackCount, fractureCrackColor, applyOverboost
} from "../../src/physics/structural.js";
import { evaluateDrillCandidate, segPointDist } from "../../src/physics/drill-solver.js";
import { buildOutputPacket } from "../../src/physics/output-packet.js";
import { createWorldState, registerPart, addDrilledHole } from "../../src/physics/world-state.js";
import { parseRealEngineConfigJson } from "../../src/config/parse.js";
import { ensureStaged, stagedMassReport, FOUNDATION_CONFIG } from "../../src/builder/parts.js";

const P1 = BLOCK_PHYSICS_PARAMS.phase1;
const results = [];
function check(n, name, ok, detail = "") {
  results.push({ n, name, ok: !!ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  [${String(n).padStart(2, "0")}] ${name}${detail ? "  — " + detail : ""}`);
}
const eq = (a, b, tol) => Math.abs(a - b) <= tol;

// Record window message listeners (the DOM stub's addEventListener is a
// no-op, so install a recording one before the bridge is installed).
const msgHandlers = [];
globalThis.window.addEventListener = (type, fn) => { if (type === "message") msgHandlers.push(fn); };

// ---- Shared fixtures ----
const world = createWorld(); // STANDARD default
const staged = ensureStaged();
const bm = staged.blockMeta;
const mr = stagedMassReport();
const lbY = new THREE.Box3().setFromObject(staged.group).min.y; // measured localBottomY (-62)

const APPENDIX_A_CONFIG = {
  engine_name: "Appendix_A", layout: "inline", cylCount: 1,
  bore: 78, stroke: 62, boreSpacing: 96, deckHeight: 215, skirtDepth: 62,
  mainBore: 40, wallThick: 9.0, webThick: 18, jacketGap: 10,
  deckStyle: "semi_closed", sideRibs: true, material: "cast_iron_gg25",
  mainBoltStyle: "4bolt", linerType: "wet_liner", linerThick: 4.0,
  linerSeals: true, oilMainD: 12
};
const APPENDIX_A_INPUT = {
  rpm: 2200, peak_press_bar: 95, coolant_press_bar: 1.2,
  coolant_temp_C: 86, oil_temp_C: 94, ambient_C: 28
};
function appendixCore(seals = true) {
  return new HMBlockPhysicsCore({
    params: BLOCK_PHYSICS_PARAMS,
    input: { ...APPENDIX_A_INPUT }
  }).setContext({
    config: { ...APPENDIX_A_CONFIG, linerSeals: seals },
    massReport: { displacement_L: 0.296, dry_mass_kg: null, cg_mm: null },
    material: METAL_MATERIALS.cast_iron_gg25,
    params: BLOCK_PHYSICS_PARAMS,
    world
  });
}
function defaultCore() {
  return new HMBlockPhysicsCore({
    params: BLOCK_PHYSICS_PARAMS,
    input: { ...DEFAULT_BLOCK_INPUT, ...worldToInput(world) }
  }).setContext({
    config: FOUNDATION_CONFIG,
    massReport: mr,
    material: METAL_MATERIALS[FOUNDATION_CONFIG.material],
    params: BLOCK_PHYSICS_PARAMS,
    world,
    blockMeta: bm
  });
}
function liveMountState(boltedSides = [-1, 1]) {
  return {
    body: createMountBody({ nominalCrankY: bm.nominalCrankY, localBottomY: lbY }),
    boltedMounts: bm.mountSockets
      .filter((s) => boltedSides.includes(s.localPos.z < 0 ? -1 : 1))
      .map((s) => ({ side: s.localPos.z < 0 ? -1 : 1, z: s.localPos.z })),
    boltedCaps: bm.capSockets.length,
    hasSeatedWetLiner: true,
    blockMeta: bm
  };
}
function defaultCoreWithMounts(boltedSides = [-1, 1]) {
  const core = new HMBlockPhysicsCore({
    params: BLOCK_PHYSICS_PARAMS,
    input: { ...DEFAULT_BLOCK_INPUT, ...worldToInput(world) }
  });
  core.setContext({
    config: FOUNDATION_CONFIG,
    massReport: mr,
    material: METAL_MATERIALS[FOUNDATION_CONFIG.material],
    params: BLOCK_PHYSICS_PARAMS,
    world,
    blockMeta: bm,
    mountState: liveMountState(boltedSides)
  });
  return core;
}

export async function main() {
  // ---- A. Appendix A parity (01-20) ----
  const aCore = appendixCore();
  const aOut = aCore.step(0.016);
  const aFs = aOut.fluid_state, aTs = aOut.thermal_state, aSs = aOut.structural_state;
  check(1, "A: oil viscosity 3.90 mPa·s", eq(aFs.oil_viscosity_mPas, 3.90, 0.005), `${aFs.oil_viscosity_mPas}`);
  check(2, "A: oil flow 10.12 L/min", eq(aFs.oil_flow_Lmin, 10.12, 0.005), `${aFs.oil_flow_Lmin}`);
  check(3, "A: oil front 3.04 bar", eq(aFs.oil_pressure_front_bar, 3.04, 0.005), `${aFs.oil_pressure_front_bar}`);
  check(4, "A: oil rear 2.92 bar", eq(aFs.oil_pressure_rear_bar, 2.92, 0.005), `${aFs.oil_pressure_rear_bar}`);
  check(5, "A: coolant flow 34.10 L/min", eq(aFs.coolant_flow_Lmin, 34.10, 0.005), `${aFs.coolant_flow_Lmin}`);
  check(6, "A: coolant leak 0 (seals on)", aFs.coolant_leak_Lmin === 0, `${aFs.coolant_leak_Lmin}`);
  const aLeak = appendixCore(false);
  aLeak.setContext({ mountState: { body: createMountBody({ nominalCrankY: 157, localBottomY: -62 }), boltedMounts: [], boltedCaps: 0, hasSeatedWetLiner: true, blockMeta: null } });
  const aLeakOut = aLeak.step(0.016);
  check(7, "A: coolant leak 3.36 L/min (seals off)", eq(aLeakOut.fluid_state.coolant_leak_Lmin, 3.36, 0.005), `${aLeakOut.fluid_state.coolant_leak_Lmin}`);
  check(8, "A: peak force 45.4 kN", eq(aSs.peak_firing_force_kN, 45.4, 0.05), `${aSs.peak_firing_force_kN}`);
  check(9, "A: web stress 65.6 MPa", eq(aSs.web_stress_MPa, 65.6, 0.05), `${aSs.web_stress_MPa}`);
  check(10, "A: hoop stress 112.2 MPa", eq(aSs.hoop_stress_MPa, 112.2, 0.05), `${aSs.hoop_stress_MPa}`);
  check(11, "A: bore expansion +88.2 µm", eq(aTs.bore_expansion_um, 88.2, 0.05), `${aTs.bore_expansion_um}`);
  check(12, "A: safety factor 3.36", eq(aSs.safety_factor, 3.36, 0.005), `${aSs.safety_factor}`);
  check(13, "A: liner temp 130.8 °C", eq(aTs.liner_temp_C, 130.8, 0.05), `${aTs.liner_temp_C}`);
  check(14, "A: max stress 73.0 MPa", eq(aSs.max_stress_MPa, 73.0, 0.05), `${aSs.max_stress_MPa}`);
  check(15, "A: status NOMINAL", aSs.status === "NOMINAL", aSs.status);
  check(16, "A: damage 0%", aSs.damage_pct === 0, `${aSs.damage_pct}`);
  check(17, "A: air density STANDARD 1.172 kg/m³", eq(aOut.air_density_kg_m3, 1.172, 0.005), `${aOut.air_density_kg_m3}`);
  const aSt = computeStructural({
    bore_mm: 78, linerThick_mm: 4.0, wallThick_mm: 9.0, webThick_mm: 18, mainBore_mm: 40,
    deckStyle: "semi_closed", sideRibs: true, mainBoltStyle: "4bolt", linerType: "wet_liner",
    yield_MPa: 245, cte_ppm: 11.0, peak_press_bar: 95, coolant_temp_C: 86, ambient_C: 28,
    boltedCaps: 2, expectedCaps: 2, params: P1
  });
  check(18, "A: Lamé k 10.274", eq(aSt.kLame, 10.274, 0.001), `${aSt.kLame.toFixed(3)}`);
  check(19, "A: web area 936 mm²", aSt.webArea_mm2 === 936, `${aSt.webArea_mm2}`);
  const aCap = computeStructural({
    bore_mm: 78, linerThick_mm: 4.0, wallThick_mm: 9.0, webThick_mm: 18, mainBore_mm: 40,
    deckStyle: "semi_closed", sideRibs: true, mainBoltStyle: "4bolt", linerType: "wet_liner",
    yield_MPa: 245, cte_ppm: 11.0, peak_press_bar: 95, coolant_temp_C: 86, ambient_C: 28,
    boltedCaps: 0, expectedCaps: 2, params: P1
  });
  check(20, "A: cap penalty 1.85 → web 121.4 MPa", eq(aCap.webStress_MPa, 121.4, 0.05) && eq(aCap.capPenalty, 1.85, 0.001),
    `web=${aCap.webStress_MPa} penalty=${aCap.capPenalty}`);

  // ---- B. Default reference + mounts (21-36) ----
  const dCore = defaultCore();
  const dOut = dCore.step(0.016);
  const dSs = dOut.structural_state, dMs = dOut.mount_state;
  check(21, "B: default force 52.6 kN", eq(dSs.peak_firing_force_kN, 52.6, 0.05), `${dSs.peak_firing_force_kN}`);
  check(22, "B: default web 48.9 MPa", eq(dSs.web_stress_MPa, 48.9, 0.05), `${dSs.web_stress_MPa}`);
  check(23, "B: default hoop 78.0 MPa", eq(dSs.hoop_stress_MPa, 78.0, 0.05), `${dSs.hoop_stress_MPa}`);
  check(24, "B: default bore +95.0 µm", eq(dOut.thermal_state.bore_expansion_um, 95.0, 0.05), `${dOut.thermal_state.bore_expansion_um}`);
  check(25, "B: default SF 4.83", eq(dSs.safety_factor, 4.83, 0.005), `${dSs.safety_factor}`);
  check(26, "B: mount fL 97.6 N", eq(dMs.mountFL_N, 97.6, 0.05), `${dMs.mountFL_N}`);
  check(27, "B: mount fR 97.4 N", eq(dMs.mountFR_N, 97.4, 0.05), `${dMs.mountFR_N}`);
  check(28, "B: mount deflection 0.232 mm", eq(dMs.deflection_mm, 0.232, 0.001), `${dMs.deflection_mm}`);
  check(29, "B: mount type rubber", dMs.mount_type === "rubber", dMs.mount_type);
  check(30, "B: 2 mounts bolted", dMs.bolted_mounts === 2, `${dMs.bolted_mounts}`);
  for (let i = 0; i < 120; i++) dCore.step(0.016);
  const settled = dCore.getLastOutput().mount_state;
  check(31, "B: two-mount settle y 156.768 mm", eq(settled.body_y_mm, 156.768, 0.01), `${settled.body_y_mm}`);
  const polyWorld = withMountType(world, "poly", P1.mounts);
  const polyCore = new HMBlockPhysicsCore({ params: BLOCK_PHYSICS_PARAMS, input: { ...DEFAULT_BLOCK_INPUT, ...worldToInput(world) } });
  polyCore.setContext({ config: FOUNDATION_CONFIG, massReport: mr, material: METAL_MATERIALS[FOUNDATION_CONFIG.material], params: BLOCK_PHYSICS_PARAMS, world: polyWorld, blockMeta: bm });
  check(32, "B: poly deflection 0.081 mm", eq(polyCore.step(0.016).mount_state.deflection_mm, 0.081, 0.002), `${polyCore.getLastOutput().mount_state.deflection_mm}`);
  const solidWorld = withMountType(world, "solid", P1.mounts);
  const solidCore = new HMBlockPhysicsCore({ params: BLOCK_PHYSICS_PARAMS, input: { ...DEFAULT_BLOCK_INPUT, ...worldToInput(world) } });
  solidCore.setContext({ config: FOUNDATION_CONFIG, massReport: mr, material: METAL_MATERIALS[FOUNDATION_CONFIG.material], params: BLOCK_PHYSICS_PARAMS, world: solidWorld, blockMeta: bm });
  check(33, "B: solid deflection 0.022 mm", eq(solidCore.step(0.016).mount_state.deflection_mm, 0.022, 0.002), `${solidCore.getLastOutput().mount_state.deflection_mm}`);
  let threwUnknown = false;
  try { mountSpecFor("titanium", P1.mounts); } catch { threwUnknown = true; }
  check(34, "B: unknown mount type throws", threwUnknown);
  check(35, "B: valid mount types rubber/poly/solid", JSON.stringify(validMountTypes(P1.mounts)) === JSON.stringify(["rubber", "poly", "solid"]), validMountTypes(P1.mounts).join(","));
  check(36, "B: withMountType keeps preset STANDARD", polyWorld.preset === "STANDARD" && polyWorld.mountType === "poly", `${polyWorld.preset}/${polyWorld.mountType}`);

  // ---- C. Live mounts: tilt / fall (37-46) ----
  const leftCore = defaultCoreWithMounts([-1]);
  for (let i = 0; i < 120; i++) leftCore.step(0.016);
  const leftBody = leftCore.getMountState().body;
  const leftOut = leftCore.getLastOutput().mount_state;
  check(37, "C: one-mount left tilt → -0.34 rad", eq(leftBody.rotation.x, -0.34, 0.005), `${leftBody.rotation.x.toFixed(4)}`);
  check(38, "C: one-mount left sag y → 119 mm", eq(leftBody.position.y, 119, 0.5), `${leftBody.position.y.toFixed(2)}`);
  check(39, "C: one-mount left carries full weight (fL 195.1, fR 0)", eq(leftOut.mountFL_N, 195.1, 0.2) && leftOut.mountFR_N === 0,
    `fL=${leftOut.mountFL_N} fR=${leftOut.mountFR_N}`);
  const rightCore = defaultCoreWithMounts([1]);
  for (let i = 0; i < 120; i++) rightCore.step(0.016);
  check(40, "C: one-mount right tilt → +0.34 rad", eq(rightCore.getMountState().body.rotation.x, 0.34, 0.005),
    `${rightCore.getMountState().body.rotation.x.toFixed(4)}`);
  const fall60 = defaultCoreWithMounts([]);
  let fallSteps60 = 0;
  for (let i = 1; i <= 12; i++) { fall60.step(1 / 60); if (fall60.getMountState().body.grounded) { fallSteps60 = i; break; } }
  const fallBody60 = fall60.getMountState().body;
  check(41, "C: zero-mount fall grounds step 8 @ dt 1/60 (95 mm, 0.133 s)",
    fallSteps60 === 8 && eq(fallBody60.position.y, 62, 0.01) && eq(157 - fallBody60.position.y, 95.0, 0.01),
    `step=${fallSteps60} t=${(fallSteps60 / 60).toFixed(3)}s y=${fallBody60.position.y}`);
  const fall16 = defaultCoreWithMounts([]);
  let fallSteps16 = 0;
  for (let i = 1; i <= 12; i++) { fall16.step(0.016); if (fall16.getMountState().body.grounded) { fallSteps16 = i; break; } }
  check(42, "C: zero-mount fall grounds step 9 @ dt 0.016 (95 mm, 0.144 s)",
    fallSteps16 === 9 && eq(fall16.getMountState().body.position.y, 62, 0.01),
    `step=${fallSteps16} t=${(fallSteps16 * 0.016).toFixed(3)}s y=${fall16.getMountState().body.position.y}`);
  const dragCore = defaultCoreWithMounts([-1, 1]);
  dragCore.getMountState().body.dragging = true;
  const dragY = dragCore.getMountState().body.position.y;
  for (let i = 0; i < 10; i++) dragCore.step(0.016);
  check(43, "C: dragging skips the mount step (y unchanged)", dragCore.getMountState().body.position.y === dragY, `${dragY} -> ${dragCore.getMountState().body.position.y}`);
  const tilt = computeMountTilt({
    mass_kg: mr.dry_mass_kg, cg_mm: mr.cg_mm,
    mountA_mm: staged.mounts[0].pos, mountB_mm: staged.mounts[1].pos,
    gravity_m_s2: world.gravity_m_s2
  });
  check(44, "C: static tilt heavy side -X", tilt.heavySide === "-X" && tilt.axisIsZ, `${tilt.heavySide} axisIsZ=${tilt.axisIsZ}`);
  check(45, "C: static tilt moment 1.50 N·m", eq(tilt.moment_Nm, 1.50, 0.05), `${tilt.moment_Nm}`);
  check(46, "C: static tilt CG offset 67.7 mm", eq(tilt.cgOffsetMm, 67.7, 0.2), `${tilt.cgOffsetMm}`);

  // ---- D. Structural damage / crash / repair (47-61) ----
  function dmgState(sf, steps, dt = 0.016) {
    const stt = createStructuralState();
    for (let i = 0; i < steps; i++) {
      stepDamage(stt, {
        safetyFactor: sf, maxStress_MPa: 490, rpm: 2200, dt,
        alloyName: "Gray Cast Iron (GG25)", yield_MPa: 245,
        boltedCaps: 2, expectedCaps: 2, params: P1
      });
    }
    return stt;
  }
  const dSevere = dmgState(0.70, 100);
  check(47, "D: SF 0.70 → +55%/s, 88.0% after 100 steps, no crash yet",
    eq(dSevere.damagePct, 88.0, 0.5) && dSevere.crashed === false, `${dSevere.damagePct}% crashed=${dSevere.crashed}`);
  const dSustained = dmgState(0.765, 120);
  check(48, "D: sustained SF 0.765 → crash at 100% damage",
    dSustained.crashed === true && dSustained.damagePct === 100 && dSustained.status === "CRASHED",
    `${dSustained.damagePct}% ${dSustained.status}`);
  const dInstant = dmgState(0.59, 1);
  check(49, "D: SF 0.59 → immediate crash, reason names the alloy",
    dInstant.crashed === true && dInstant.crashReason.includes("failed!") && dInstant.crashReason.includes("Gray Cast Iron (GG25)"),
    dInstant.crashReason);
  const dCrack = dmgState(0.9, 100);
  check(50, "D: SF 0.90 → CRACKING +12%/s, 19.2% after 100 steps",
    dCrack.status === "CRACKING" && eq(dCrack.damagePct, 19.2, 0.5) && dCrack.crashed === false,
    `${dCrack.status} ${dCrack.damagePct}%`);
  const dHigh = dmgState(1.2, 10);
  check(51, "D: SF 1.20 → HIGH STRESS, no damage", dHigh.status === "HIGH STRESS" && dHigh.damagePct === 0, `${dHigh.status} ${dHigh.damagePct}%`);
  const dNom = dmgState(3.36, 10);
  check(52, "D: SF 3.36 → NOMINAL", dNom.status === "NOMINAL" && dNom.damagePct === 0, dNom.status);
  check(53, "D: fracture cracks 7 @ 1.0, 4 @ 0.5, 0 @ 0",
    fractureCrackCount(1.0, P1) === 7 && fractureCrackCount(0.5, P1) === 4 && fractureCrackCount(0, P1) === 0,
    `${fractureCrackCount(1.0, P1)}/${fractureCrackCount(0.5, P1)}/${fractureCrackCount(0, P1)}`);
  check(54, "D: fracture colour red @ 0.8, amber @ 0.5",
    fractureCrackColor(0.8, P1) === "red" && fractureCrackColor(0.5, P1) === "amber",
    `${fractureCrackColor(0.8, P1)}/${fractureCrackColor(0.5, P1)}`);
  const ob = applyOverboost(P1);
  check(55, "D: overboost patch rpm 5400 / peak 235 bar", ob.rpm === 5400 && ob.peak_press_bar === 235, `${ob.rpm}/${ob.peak_press_bar}`);
  const obCore = defaultCore();
  const obOut = obCore.overboost();
  check(56, "D: core overboost applies input, SF 1.95, no crash",
    obCore.input.rpm === 5400 && obCore.input.peak_press_bar === 235 &&
    eq(obOut.structural_state.safety_factor, 1.95, 0.01) && obOut.structural_state.crashed === false,
    `SF=${obOut.structural_state.safety_factor} crashed=${obOut.structural_state.crashed}`);
  const crashCore = defaultCore();
  crashCore.pushInput({ peak_press_bar: 800 });
  const crashOut = crashCore.getLastOutput().structural_state;
  check(57, "D: peak 800 bar crashes (SF < 0.60), caps unbolted",
    crashOut.crashed === true && crashOut.status === "CRASHED" && crashCore.getMountState().boltedCaps === 0,
    `SF=${crashOut.safety_factor} ${crashOut.status} caps=${crashCore.getMountState().boltedCaps}`);
  const repOut = crashCore.repairStructure();
  const repMs = crashCore.getMountState();
  check(58, "D: repair resets damage/crash/peak, re-seats + re-bolts",
    repOut.structural_state.crashed === false && repOut.structural_state.damage_pct === 0 &&
    repOut.structural_state.status === "NOMINAL" && crashCore.input.peak_press_bar === 95 &&
    eq(repMs.body.position.y, 157, 0.05) && repMs.boltedMounts.length === 2 && repMs.boltedCaps === 2,
    `peak=${crashCore.input.peak_press_bar} y=${repMs.body.position.y} mounts=${repMs.boltedMounts.length} caps=${repMs.boltedCaps}`);
  check(59, "D: post-repair step SF 4.83 again",
    eq(crashCore.step(0.016).structural_state.safety_factor, 4.83, 0.005),
    `${crashCore.getLastOutput().structural_state.safety_factor}`);
  const loads = computeMountLoads({ massKg: mr.dry_mass_kg, cgZmm: mr.cg_mm[2], spanZmm: 192, mountType: "rubber", gravity_m_s2: world.gravity_m_s2, params: P1.mounts });
  check(60, "D: static loads fL 97.6 / fR 97.4 N (span 192, cgZ -0.1)",
    eq(loads.mountFL_N, 97.6, 0.05) && eq(loads.mountFR_N, 97.4, 0.05), `${loads.mountFL_N.toFixed(2)}/${loads.mountFR_N.toFixed(2)}`);
  check(61, "D: stepMountBody pure: two-mount settle via mounts.js directly",
    (() => {
      const body = createMountBody({ nominalCrankY: 157, localBottomY: -62 });
      for (let i = 0; i < 120; i++) {
        stepMountBody({
          body, boltedMounts: [{ side: -1, z: -96 }, { side: 1, z: 96 }],
          mountType: "rubber", massKg: 19.89, cgZmm: -0.1, spanZmm: 192,
          nominalCrankY: 157, floorY: 0, gravity_m_s2: 9.80665, rhoAir: 1.172,
          rpm: 2200, peak_press_bar: 95, cylCount: 1, crashed: false,
          dt: 0.016, nowMs: 1000, params: P1.mounts
        });
      }
      return eq(body.position.y, 156.768, 0.01) && body.grounded === false;
    })(), "direct stepMountBody settle");

  // ---- E. Drill solver, 5 guards (62-69) ----
  const nZ = { x: 0, y: 0, z: 1 };
  const v = evaluateDrillCandidate({ x: 65, y: 100, z: 0 }, nZ, 10, 24, bm, [], P1.drill);
  check(62, "E: valid hole M10×24 at (65,100,0)",
    v.ok === true && v.reason === "VALID M10×24mm threaded hole at (65.0, 100.0, 0.0) mm.", v.reason);
  const e = evaluateDrillCandidate({ x: 70, y: 100, z: 0 }, nZ, 10, 24, bm, [], P1.drill);
  check(63, "E: edge violation at x 70", e.ok === false && e.reason.startsWith("EDGE VIOLATION"), e.reason);
  const b = evaluateDrillCandidate({ x: 50, y: 100, z: 0 }, nZ, 10, 24, bm, [], P1.drill);
  check(64, "E: bore breach at x 50", b.ok === false && b.reason.startsWith("BORE BREACH"), b.reason);
  const j = evaluateDrillCandidate({ x: 60, y: 100, z: 0 }, nZ, 10, 24, bm, [], P1.drill);
  check(65, "E: water jacket breach at x 60", j.ok === false && j.reason.startsWith("WATER JACKET BREACH"), j.reason);
  const o = evaluateDrillCandidate({ x: 0, y: 58, z: -64 }, nZ, 10, 24, bm, [], P1.drill);
  check(66, "E: oil gallery breach at the main gallery", o.ok === false && o.reason.startsWith("OIL GALLERY BREACH"), o.reason);
  const p = evaluateDrillCandidate({ x: 65, y: 100, z: 20 }, nZ, 10, 24, bm,
    [{ id: "DH_1", localPos: { x: 65, y: 100, z: 0 }, diamMm: 10 }], P1.drill);
  check(67, "E: pitch violation 20 mm from DH_1", p.ok === false && p.reason.startsWith("PITCH VIOLATION"), p.reason);
  const nb = evaluateDrillCandidate({ x: 65, y: 100, z: 0 }, nZ, 10, 24, null, [], P1.drill);
  check(68, "E: no block → not ok", nb.ok === false && nb.reason === "No Engine Block in world.", nb.reason);
  check(69, "E: segPointDist 0 on-segment, 10 off-segment",
    segPointDist({ x: 0, y: 0, z: 0 }, { x: -5, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }) === 0 &&
    eq(segPointDist({ x: 0, y: 10, z: 0 }, { x: -5, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }), 10, 1e-9),
    `${segPointDist({ x: 0, y: 10, z: 0 }, { x: -5, y: 0, z: 0 }, { x: 5, y: 0, z: 0 })}`);

  // ---- F. Output packet + bridge (70-83) ----
  const pCore = defaultCore();
  for (let i = 0; i < 120; i++) pCore.step(0.016);
  const ws = createWorldState();
  registerPart(ws, { kind: "engine_block", name: "Block_1", mesh: null, massKg: 19.89 });
  addDrilledHole(ws, { id: "DH_1", localPos: { x: 65, y: 100, z: 0 }, localNormal: { x: 0, y: 0, z: 1 }, diamMm: 10, depthMm: 24, bolted: false });
  ws.blockMeta = bm;
  const packet = buildOutputPacket({
    output: pCore.getLastOutput(), world, mountState: pCore.getMountState(), worldState: ws, alloyCode: "GG25"
  });
  check(70, "F: packet phase FOUNDATION_PHASE_1", packet.phase === "FOUNDATION_PHASE_1", packet.phase);
  check(71, "F: packet environment STANDARD 101.325 / rho 1.172",
    packet.environment.gravity_ms2 === 9.80665 && packet.environment.atm_kPa === 101.325 && eq(packet.environment.air_density_kg_m3, 1.172, 0.001),
    `${packet.environment.gravity_ms2}/${packet.environment.atm_kPa}/${packet.environment.air_density_kg_m3}`);
  check(72, "F: packet structural GG25 hoop 78.0 / web 48.9 / SF 4.83",
    packet.structural.alloy === "GG25" && eq(packet.structural.hoop_stress_MPa, 78.0, 0.05) &&
    eq(packet.structural.web_stress_MPa, 48.9, 0.05) && eq(packet.structural.safety_factor, 4.83, 0.005),
    JSON.stringify(packet.structural));
  check(73, "F: packet fluids 3.04/2.92 bar, 10.12, 34.10, leak 0",
    eq(packet.fluids.oil_front_bar, 3.04, 0.005) && eq(packet.fluids.oil_rear_bar, 2.92, 0.005) &&
    eq(packet.fluids.oil_flow_Lmin, 10.12, 0.005) && eq(packet.fluids.coolant_flow_Lmin, 34.10, 0.005) &&
    packet.fluids.coolant_leak_Lmin === 0, JSON.stringify(packet.fluids));
  check(74, "F: packet mounts rubber 97.6/97.4 N, 0.232 mm, 2 bolted",
    packet.mounts.type === "rubber" && eq(packet.mounts.mountFL_N, 97.6, 0.05) &&
    eq(packet.mounts.mountFR_N, 97.4, 0.05) && eq(packet.mounts.deflection_mm, 0.232, 0.001) && packet.mounts.bolted === 2,
    JSON.stringify(packet.mounts));
  check(75, "F: packet pose y 156.77 mm (settled body)",
    packet.block_pose_mm !== null && eq(packet.block_pose_mm.pos[1], 156.77, 0.02), JSON.stringify(packet.block_pose_mm));
  check(76, "F: packet drilled_holes 1 + bodies 1",
    packet.drilled_holes.length === 1 && packet.drilled_holes[0].id === "DH_1" &&
    packet.bodies.length === 1 && packet.bodies[0].mass_kg === 19.89,
    `${packet.drilled_holes.length}/${packet.bodies.length}`);
  const { installFoundationBridge } = await import("../../src/ui/bridge.js");
  let rebuiltWith = null, syncFormWith = null;
  // Fresh registry for the bridge: the packet registry above already
  // holds DH_1 at (65,100,0), and the solver must see it as a pitch
  // conflict — the bridge's own valid-hole probe needs a clean registry.
  const wsBridge = createWorldState();
  wsBridge.blockMeta = bm;
  const env = installFoundationBridge({
    getCore: () => pCore,
    getWorld: () => world,
    getWorldState: () => wsBridge,
    getConfig: () => FOUNDATION_CONFIG,
    getMountState: () => pCore.getMountState(),
    getBuildState: () => appState.buildState,
    syncForm: (parsed) => { syncFormWith = parsed; },
    drive: () => {},
    rebuild: (parsed) => { rebuiltWith = parsed; }
  });
  check(77, "F: bridge installed: 4 methods on window.HMFoundationEnv",
    typeof window.HMFoundationEnv === "object" &&
    ["loadConfig", "pushPhysicsInput", "getPhysicsOutput", "drillHole"].every((m) => typeof env[m] === "function"),
    Object.keys(env).join(","));
  const envOut = env.getPhysicsOutput();
  check(78, "F: bridge getPhysicsOutput phase + SF 4.83",
    envOut.phase === "FOUNDATION_PHASE_1" && eq(envOut.structural.safety_factor, 4.83, 0.005),
    `SF=${envOut.structural.safety_factor}`);
  const pushed = env.pushPhysicsInput({ peak_press_bar: 120 });
  check(79, "F: bridge pushPhysicsInput peak 120 → packet SF 3.82",
    eq(pushed.structural.safety_factor, 3.82, 0.01), `SF=${pushed.structural.safety_factor}`);
  pCore.pushInput({ peak_press_bar: 95 });
  const drillOk = env.drillHole([65, 100, 0], [0, 0, 1], 10, 24);
  check(80, "F: bridge drillHole valid", drillOk.ok === true && drillOk.reason.startsWith("VALID"), drillOk.reason);
  const drillBad = env.drillHole([70, 100, 0], [0, 0, 1], 10, 24);
  check(81, "F: bridge drillHole edge blocked", drillBad.ok === false && drillBad.reason.startsWith("EDGE VIOLATION"), drillBad.reason);
  env.loadConfig({ engine_name: "Bridge_Test" });
  check(82, "F: bridge loadConfig rebuilds with parsed engine_name",
    rebuiltWith?.engine_name === "Bridge_Test" && syncFormWith?.engine_name === "Bridge_Test",
    rebuiltWith?.engine_name);
  let received = null;
  msgHandlers[0]({
    data: { type: "HM_PHYSICS_INPUT", payload: { peak_press_bar: 120 } },
    source: { postMessage: (msg) => { received = msg; } }
  });
  check(83, "F: postMessage HM_PHYSICS_INPUT → HM_PHYSICS_OUTPUT SF 3.82",
    received?.type === "HM_PHYSICS_OUTPUT" && eq(received.payload.structural.safety_factor, 3.82, 0.01),
    received?.type);
  pCore.pushInput({ peak_press_bar: 95 });

  // ---- G. No-params audit (84-90) ----
  // Strip comments, string literals (e.g. "6bolt_cross") and scientific
  // notation (1e-6 guards) before hunting numeric literals: a bare "6"
  // inside a string or an exponent is not a tunable.
  const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
  const stripStrings = (src) => src.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""');
  const stripSci = (src) => src.replace(/\d+e-?\d+/gi, "SCINUM");
  const auditSrc = (src) => stripSci(stripStrings(stripComments(src)));
  const FORBIDDEN = ["0.34", "1.65", "1.38", "0.92", "1.9", "3.5", "1.1", "0.012", "2.8", "2.2",
    "0.78", "0.60", "1.05", "1.50", "1.85", "4500", "1200", "420", "55", "12", "95", "14", "16", "6",
    "5400", "235", "130", "38", "0.22", "0.25", "0.28", "0.85", "0.4", "0.05", "0.002", "0.15",
    "0.72", "1.08", "0.82", "0.90", "1.15", "0.76", "4.5", "140", "0.65", "22", "48", "200",
    "18", "32", "65", "80", "50", "180", "3.14", "0.45", "900", "5.2", "0.8", "10"];
  const numLit = (src, lit) => new RegExp(`(?:^|[^0-9.\\w])${lit.replace(".", "\\.")}(?![0-9.\\w])`).test(src);
  const auditFiles = ["block-core.js", "mounts.js", "structural.js", "drill-solver.js"];
  const auditBase = new URL("../../src/physics/", import.meta.url);
  let auditN = 84;
  for (const f of auditFiles) {
    const src = auditSrc(readFileSync(new URL(f, auditBase), "utf8"));
    const hits = FORBIDDEN.filter((lit) => numLit(src, lit));
    check(auditN++, `G: no literal tunables in ${f}`, hits.length === 0, hits.length ? `hits: ${hits.join(", ")}` : "");
  }
  const importHits = auditFiles.filter((f) => /import[^;]*parameters\.js/.test(readFileSync(new URL(f, auditBase), "utf8")));
  check(88, "G: physics modules never import parameters.js", importHits.length === 0, importHits.join(","));
  const domHits = auditFiles.filter((f) => /\b(document|window|THREE)\b/.test(auditSrc(readFileSync(new URL(f, auditBase), "utf8"))));
  check(89, "G: physics modules contain no document/window/THREE", domHits.length === 0, domHits.join(","));
  const out = defaultCore().step(0.016);
  const deleted = ["heat_rejected_kW", "reynolds_oil", "coolant_outlet_C", "coolant_inlet_C"].some((k) => k in out.fluid_state)
    || ["deck_temp_C", "skirt_temp_C", "deck_expansion_um"].some((k) => k in out.thermal_state)
    || ["deck_deflection_um"].some((k) => k in out.structural_state);
  check(90, "G: deleted Phase 1 outputs stay deleted (no heat/Re/outlet/deck/skirt)", !deleted,
    JSON.stringify(Object.keys(out.fluid_state)) + " / " + JSON.stringify(Object.keys(out.thermal_state)));

  // ---- H. Clearance + materials + world (91-95) ----
  const clearances = staged.blockMeta ? appState.buildState.clearances : null;
  const crankClear = (clearances ?? []).find((c) => c.title.includes("Crank Counterweight"));
  check(91, "H: crank-swing clearance finding carried forward: -18.2 mm, NOT ok",
    crankClear && crankClear.ok === false && crankClear.detail.includes("-18.2 mm"),
    crankClear?.detail ?? "no clearance record (buildState from staged build)");
  check(92, "H: alloy yields re-based GG25 245 / CGI 420 / A356 195 / 6061 276 / Mg 130",
    METAL_MATERIALS.cast_iron_gg25.yield_MPa === 245 && METAL_MATERIALS.cgi_450.yield_MPa === 420 &&
    METAL_MATERIALS.alu_a356_t6.yield_MPa === 195 && METAL_MATERIALS.billet_6061_t6.yield_MPa === 276 &&
    METAL_MATERIALS.magnesium_aj62.yield_MPa === 130,
    Object.values(METAL_MATERIALS).map((m) => `${m.code}:${m.yield_MPa}`).join(" "));
  check(93, "H: cp_JkgK dropped from all alloys",
    Object.values(METAL_MATERIALS).every((m) => !("cp_JkgK" in m)), "cp_JkgK still present");
  check(94, "H: world default STANDARD + mountType rubber",
    world.preset === "STANDARD" && world.mountType === "rubber" && world.ambient_kPa === 101.325,
    `${world.preset}/${world.mountType}/${world.ambient_kPa}`);
  let parsedOneArg = null, parseThrew = null;
  try { parsedOneArg = parseRealEngineConfigJson({ engine_name: "One_Arg_Test" }); } catch (e) { parseThrew = e; }
  check(95, "H: parse one-arg works (baseConfig default)",
    !parseThrew && parsedOneArg?.engine_name === "One_Arg_Test",
    parseThrew ? `${parseThrew.constructor.name}: ${parseThrew.message}` : parsedOneArg?.engine_name);

  // ---- I. Core API (96-98) ----
  const benchCore = new HMBlockPhysicsCore({
    params: BLOCK_PHYSICS_PARAMS,
    input: { ...DEFAULT_BLOCK_INPUT, ...worldToInput(world) }
  });
  benchCore.setContext({
    config: FOUNDATION_CONFIG,
    massReport: { displacement_L: 0.477, dry_mass_kg: null, wet_mass_kg: null, cg_mm: null, inertia_kg_m2: null },
    material: METAL_MATERIALS[FOUNDATION_CONFIG.material],
    params: BLOCK_PHYSICS_PARAMS,
    world
  });
  const benchOut = benchCore.step(0.016);
  check(96, "I: bench path (no blockMeta, null mass) steps; mount_state nulls",
    benchOut.fluid_state && eq(benchOut.structural_state.safety_factor, 4.83, 0.005) &&
    benchOut.mount_state.mountFL_N === null && benchOut.mount_state.bolted_mounts === 0,
    `SF=${benchOut.structural_state?.safety_factor} fL=${benchOut.mount_state?.mountFL_N}`);
  const piCore = defaultCore();
  const piOut = piCore.pushInput({ peak_press_bar: 120 });
  check(97, "I: pushInput merges + steps (peak 120 → SF 3.82)",
    piCore.input.peak_press_bar === 120 && eq(piOut.structural_state.safety_factor, 3.82, 0.01),
    `SF=${piOut.structural_state.safety_factor}`);
  const c1 = piCore.getLastOutput();
  c1.structural_state.safety_factor = 0;
  const c2 = piCore.getLastOutput();
  check(98, "I: getLastOutput returns a clone", c2.structural_state.safety_factor !== 0, `${c2.structural_state.safety_factor}`);

  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok).map((r) => `[${String(r.n).padStart(2, "0")}] ${r.name}`);
  console.log(`\nPHASE1-PART2: ${passed}/${results.length} passed`);
  if (failed.length) console.log(`FAILED:\n${failed.map((f) => "  " + f).join("\n")}`);
  return passed === results.length ? 0 : 1;
}
