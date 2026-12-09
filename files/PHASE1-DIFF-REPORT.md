# PHASE 1 DIFF REPORT — Old Basis vs Gemini Phase 1 File

**Sources (first-hand, md5-verified 2026-12-10):**
- Old basis: `~/workspace/user/files/hm_engine_block_foundation_17_4jli.html` — md5 `53582e1e48821238efea11288bc46c7b`, 138,370 B, 2,565 lines.
- Phase 1 file: `~/workspace/user/files/hm_block_foundation_phase1_0_ohkp.html` — md5 `a0bdc7195520bed54baea539e7521378`, 157,427 B, 3,049 lines.
- Restored tree: `~/workspace/goals/hmtech-engine-core-js/` — union of GitHub `411a0ea9` (50 pre-Part-1 paths) + `82a51d97` (17 Part 1 paths, Part 1 wins on overlap). `hm_foundation_phase1/` NOT restored.
- §1–§3 re-derived first-hand from the two files on 2026-12-10 (file:line quoted throughout). §4, D1–D14, §5 and Appendix A carried over from the 2026-12-09 report (verified first-hand by the manager then).

> **CORRECTION 2026-12-09 23:39 (Han, binding): Twin-independence supersedes §5.2 — do NOT apply Twin values (no 78x62, no balancer single, no AUNGPAN default); the refactor uses the Phase 1 file's OWN values as the base.**

---

## §1 — What the Phase 1 file IS (first-hand)

Single self-contained HTML file, 3,049 lines. One `<script type="module">` at Phase 1 line 692. Import map at lines 8–12 pins `three@0.160.0` (jsdelivr, `three` + `three/addons/`). Brand `HM FOUNDATION SANDBOX` (line 266). Four modes on buttons lines 270–273, keys 1–4 (line 685): Drag/Edit, Drill Hole, Bolt/Unbolt, Measure.

### §1.1 World / environment

`worldEnv` (Phase 1 lines 756–763): `gravity_ms2: 9.81`, `atm_kPa: 101.325`, `ambient_C: 28`, `mountType: "rubber"`, `floorY: 0`, `pedestalH: 155`, `simRunning: true`.

`MOUNT_SPECS` (lines 714–718), graded **UNGRADED — no source cited anywhere in the file**:

| Type | k (N/mm) | c (N·s/mm) |
|---|---|---|
| rubber | 420 | 18 |
| poly | 1200 | 32 |
| solid | 4500 | 65 |

### §1.2 Registry / state

- `parts` — `Map`, id → RigidPart (line 938).
- `blockMeta` — geometric metadata of the active engine_block, for sockets + drill solver (line 942).
- `drilledHoles` — array of `{ id, localPos, localNormal, diamMm, depthMm, torqueNm, bolted, mesh, boltMesh }` (line 943).
- `structState` (lines 947–951): `hoopStressMPa, webStressMPa, safetyFactor, boreExpUm, damagePct, status, crashed, crashReason, oilFrontBar, oilRearBar, oilFlowLmin, coolFlowLmin, coolantLeakLmin, mountFL_N, mountFR_N, rhoAir`.

### §1.3 Drill solver — 5 guards

`evaluateDrillCandidate(localPt, localNormal, diamMm, depthMm)` (lines 1610–1670):

1. **Edge distance** — `|x| > totalLenX/2 − edgeMin·0.6` rejected (line 1617).
2. **Cylinder bore / liner breach** — sampled along the drill axis (5 samples), margin < 3.5 mm rejected (lines 1622–1633).
3. **Water jacket breach** — sampled, `rIn − r < dR < rOut + r + 1.5` rejected (lines 1636–1645).
4. **Oil gallery breach** — segment-point distance < `op.r + r + 2.5` rejected (lines 1648–1657).
5. **Hole-to-hole pitch** — `< 2.2 × max(d)` rejected (lines 1660–1667).

### §1.4 Live physics — `stepPhysicsWorld(dt)` (line 2003)

- Air density ideal-gas: `rho = P / (287.058 · T_K)` (line 2005).
- **Both mounts bolted:** spring-damper deflection from real weight + CG offset — `deflL = fL / k`, `deflR = fR / k` (lines 2048–2049), target Y + roll, velocity-damped approach (`ay = (targetY − y)·95 − vel·14`, line 2059), plus firing torque-reaction vibration term (lines 2054–2056).
- **One mount bolted:** sags + tilts toward the unsupported side, `tiltTarget = ±0.34` rad (line 2069).
- **Zero mounts bolted:** entire block falls under gravity onto the floor, with air drag and a metallic-thud bounce (`vel.y = −vel.y · 0.22` when impact speed > 35 mm/s) (lines 2078–2090).

### §1.5 Structural crash + overboost

Damage (lines 2210–2213): `SF < 0.78` → `damagePct += dt · 55` (%/s); crash when `damagePct ≥ 100` **or** `SF < 0.60` → `triggerStructuralCrash(...)` (line 1957). `SF < 1.05` → cracking at +12 %/s (lines 2219–2221). Overboost button (lines 2828–2832): `rpm = 5400`, `peak_press_bar = 235`.

### §1.6 Exports + bridge

- **GLB:** `exportFoundationGlb()` (lines 2952–2972) — clones all parts, strips FX/edge/line/point nodes, **re-centres the crank axis at (0,0,0)** (line 2963), `expGrp.scale.setScalar(0.001)` — metres ×0.001 (line 2965), `GLTFExporter` binary (line 2968).
- **Sockets JSON:** `btnExportManifest` (lines 2975–2979) — payload `{ schema: "HM_FOUNDATION_PHASE1_V1", config: cfg, physics_output: buildOutputPacket() }`.
- **NO STL:** 0 hits for `stl` (case-insensitive) in the Phase 1 file; the old basis has 9.
- **Bridge:** `window.HMFoundationEnv = Object.freeze({...})` (line 3010) — `loadConfig`, `pushPhysicsInput`, `getPhysicsOutput` (lines 3010–3013); also accepts `postMessage` payloads (line 3022). The UI itself invites external config via `window.HMFoundationEnv.loadConfig(json)` (line 494).

### §1.7 Default live inputs

`simInput` (lines 766–771): `rpm: 2200`, `peak_press_bar: 95`, `coolant_press_bar: 1.2`, `coolant_temp_C: 86`, `oil_temp_C: 94`.

---

## §2 — What DISAPPEARED vs the old basis (first-hand, hit counts)

| Item | Phase 1 hits | Old basis hits | Evidence |
|---|---|---|---|
| All 6 presets (`REAL_ENGINE_PRESETS`) | 0 | 4 | Old lines 685–780: `1kd_ftv` (Toyota 1KD-FTV), `hm_1cyl` (HMTECH-1CYL 78×62 Twin v1.1), `td42t`, `ls3_v8`, `v6_60`, `ej20_h4`. Phase 1 line 494 states "No hardcoded engine presets included." |
| `HMBlockPhysicsCore` (old block core) | 0 | 5 | Replaced by `stepPhysicsWorld` (Phase 1: 2 hits — definition line 2003 + call site). |
| `COORDINATE_STANDARD` | 0 | 5 | Deleted outright; no coordinate-standard constant survives in Phase 1. |
| STL export | 0 | 9 | Phase 1 exports GLB + Sockets JSON only (§1.6). |
| Mass / CG / inertia outputs | 0 `inertia` hits | 13 `inertia` hits | Old output packet: `dry_mass_kg`, `wet_mass_kg`, `inertia_kg_m2: {Ixx, Iyy, Izz}` (old lines 1785–1796, 1905–1909). Phase 1 `buildOutputPacket()` (lines 2351–2378) carries only per-body `mass_kg` in `bodies[]` — no assembly mass, no CG, no inertia. |
| `load_pct` input | 0 | 4 | Deleted; heat rejection (which used `load`) is gone with it. |
| Heat rejection | 0 | 5 (`heatReject`/`heat_reject`) | Old line 1877 `heatRejectedKw`. Gone. |
| Coolant outlet temp | 0 | 4 | Old line 1879 `coolantOutC`. Gone. |
| Deck temp | 0 | 4 | Gone. |
| Skirt temp | 0 | 3 | Gone. |
| Deck expansion / deflection | 0 | 2 | Gone. (Bore expansion survives: `boreExpUm`, Phase 1 line 2197.) |
| Reynolds number | 0 | 2 | Old line 1872 `Re_oil`. Gone. |

---

## §3 — What CHANGED (first-hand, old line → Phase 1 line)

### §3.1 Default config

Phase 1 default `cfg` (lines 721–755): `config_name: "Custom_Foundation_1Cyl"`, `cylCount: 1`, `bore: 84`, `stroke: 86`, `boreSpacing: 96`, `deckHeight: 215`, `mainBore: 56`, `material: "cast_iron_gg25"`, `balancerMode: "na"`, `linerType: "wet_liner"`, `linerThick: 5.0`, `sideRibs: true`, `mainBoltStyle: "4bolt"`, `deckStyle: "closed_deck"`. A generic 1-cylinder starter foundation, not a real engine. (All of bore/stroke/deck/mainBore/balancer are CHANGEABLE config inputs, not fixed facts.)

### §3.2 Alloy yields lowered; `cp_JkgK` dropped

| Alloy | Old yield (MPa) | Phase 1 yield (MPa) |
|---|---|---|
| GG25 | 250 (old line 657) | 245 (Phase 1 line 708) |
| CGI-450 | 450 (old line 662) | 420 (Phase 1 line 709) |
| A356-T6 | 205 (old line 667) | 195 (Phase 1 line 710) |
| Mg-AJ62 | 140 (old line 678) | 130 (Phase 1 line 712) |
| 6061-T6 | 276 (unchanged) | 276 (Phase 1 line 711) |

`cp_JkgK`: old basis carries it on every alloy (460 / 465 / 963 / 896 / 1020); Phase 1 has **0 hits** — the field is deleted from `METAL_ALLOYS`.

### §3.3 Fluids

- **Oil flow:** old `(rpm/1000)·(3.6 + cyl·1.15)·(squirters ? 1.18 : 1.0)` (old line 1863) → Phase 1 `(rpm/1000)·(3.5 + cyl·1.1)` (line 2231). Squirter factor deleted.
- **Oil pressure:** old factor `1.95` (old line 1864) → Phase 1 `1.9` (line 2232). Same clamp `[0.8, 5.2]`, same `rpm < 50 → 0`.
- **Oil rear pressure:** old Hagen–Poiseuille `dp_Pa = 128·μ·L·Q / (π·d⁴)`, rear = front − `(dp/1e5)·4.5` (old lines 1869–1870) → Phase 1 `rear = max(0, front − oilQ·0.012)` (line 2233). The 128-factor gallery model is deleted.
- **Coolant flow:** old `(rpm/1000)·(12.0 + cyl·3.8)` (old line 1875) → Phase 1 `(rpm/1000)·(12 + cyl·3.5)` (line 2234).
- **Vogel oil viscosity UNCHANGED:** `μ = 0.0038·exp(920/(T+95) − 920/190)` in both files (Phase 1 line 2230; old line 1862).
- **Coolant leak:** Phase 1 line 2236–2237 — leaks only for wet liner + seals off + seated liner + coolant pressure > 0.1 bar (or crashed): `leak = press·2.8·cylCount` L/min.

### §3.4 Structure — web stress + NEW Lamé hoop stress

- **Web stress factor:** old `1.45 · boltFactor` (old line 1898) → Phase 1 `1.65 · boltMult · ribMult · wallMult · capPenalty` (lines 2188–2193). New multipliers: `boltMult` 0.76/0.90/1.15 (6-bolt-cross / 4-bolt / other), `ribMult` 0.82 with side ribs else 1.08, `wallMult = max(0.72, 10/max(4, wallThick))`, `capPenalty` 1.85 when a main cap is unbolted else 1.0.
- **Lamé hoop stress — NEW, now drives SF:** Phase 1 lines 2179–2182 — `kLame = (rOut² + rIn²)/(rOut² − rIn²)`, `hoopStress = pMPa · kLame · deckMult`, with `deckMult` 1.38 open / 1.15 semi-closed / 0.92 closed deck (line 2181). The old basis had no hoop-stress term at all.
- **SF basis changed:** old `SF = yield / webStress` (old line 1899) → Phase 1 `maxStress = max(hoop·0.65, web + thermal)`, `SF = yield / maxStress` (lines 2200–2201). Hoop drives the verdict at the Appendix A test point.
- **Thermal:** liner temp `coolant + 22 + (peak/200)·48` (line 2196); bore expansion `bore · CTE · (linerTemp − ambient)` (line 2197); thermal stress `|CTE − 11| · 0.08 · max(0, linerTemp − 80)` (line 2198).

---

## §4 — Binding-rules verdicts (carried over, 2026-12-09)

| Rule | Verdict | Basis |
|---|---|---|
| No parameters inside cores | **BROKEN** | Phase 1 `stepPhysicsWorld` reads `cfg.*` and `worldEnv.*` directly throughout (bore, wallThick, deckStyle, mountType, gravity, atm); literals (0.78/0.60/55/1.65/0.012/3.5/1.1) live in the step function, not in a parameters module. The refactor must move every tunable into `src/physics/parameters.js` via `setContext` and leave only global maths in cores. |
| SI-only comms | **BROKEN** | The file mixes mm (geometry), bar (pressures), L/min (flows), °C (temps) inside the physics step; `toSI` boundary does not exist. The refactor must convert at the single boundary and keep cores SI. |
| Click-only info | **BROKEN** | Hint/prose text is shown before any click (e.g. the drill hint banner, line 470; mode banners; the "No hardcoded engine presets" explainer, line 494). The refactor must show labels + values only, info on click. |
| Terse text | **BROKEN** | Toasts and banners carry prose sentences and emojis (e.g. line 2832 "🔥 Overboost 235 bar applied…", line 3046 "Phase 1 Foundation Sandbox Ready — Try Unbolt All, Drill Hole, or Overboost!"). The refactor must use labels + values only, no prose, no emojis. |
| Frame gate | **BROKEN** | No Twin-frame / mirror / coordinate-standard gate exists in the Phase 1 file (`COORDINATE_STANDARD` deleted, §2). Geometry is built in the file's own frame with no check. The refactor must re-apply the frame gate before any geometry lands. |
| Sockets | **PARTIAL** | Socket lists exist (`mountSockets`, `capSockets`, `boreSockets`, lines 1122–1334) and are exported in the Sockets JSON, but there is no seat→socket mapping test and no SI socket contract. The refactor must add the mapping + test. |
| 1-cyl guardrail | **UNAFFECTED** | Nothing in the Phase 1 file touches the Twin; the guardrail holds as long as the refactor does not edit Twin files. |

---

## Decisions D1–D14 (carried over, 2026-12-09 — all OPEN, for Han)

- **D1 — Adopt vs cherry-pick:** adopt the Phase 1 file as the new basis for the refactor, or cherry-pick its drill/bolt/world-state ideas into the existing ES-module tree? (BLOCKED the refactor on 2026-12-09; Part 1 proceeded on the adopt path per the rebuild order.)
- **D2 — Twin default:** which config is the default — Phase 1's own generic `Custom_Foundation_1Cyl` (84×86) or the Twin 1CYL values? **Superseded by the 2026-12-09 23:39 correction: Twin-independence — Phase 1's own values are the base; do NOT apply Twin values.**
- **D3 — Formula set:** Phase 1 formulas (new Lamé hoop, 1.65 web factor, 3.5+1.1 oil, 1.9 pressure, rear −oilQ·0.012) or the old basis formulas (Hagen–Poiseuille 128, 1.45 web, 3.6+1.15 oil, 1.95 pressure)? Appendix A proves parity under the NEW formulas.
- **D4 — Lost outputs:** heat rejection, coolant outlet, deck & skirt temps, deck expansion & deflection, Reynolds, STL, mass/CG/inertia — restore, or accept as deleted? (D11 covers the restore side.)
- **D5 — Mount stiffness:** accept `MOUNT_SPECS` (rubber 420/18, poly 1200/32, solid 4500/65) as-is? They are UNGRADED with no source — needs a source or an EST grade.
- **D6 — Alloy yields:** accept the lowered yields (GG25 245, CGI 420, A356 195, Mg 130) or restore the old values (250/450/205/140)?
- **D7 — Socket mapping:** seat→socket mapping for mount/cap/bore sockets — define it in the refactor (no mapping exists in Phase 1).
- **D8 — Pages:** collapse bench/workbench/builder/index into fewer pages, or keep all four?
- **D9 — Click-only / terse re-apply:** re-apply the click-only + terse-text rules to every Phase 1 surface (§4: both BROKEN).
- **D10 — Scale-by-text:** keep scale X/Y/Z + uniform by text input (Builder Step 1 behaviour) in the Phase 1 refactor?
- **D11 — STL / manifest / standard restore:** restore STL export, the output manifest fields, and `COORDINATE_STANDARD`, or leave them deleted?
- **D12 — `HMFoundationEnv` bridge:** keep the `window.HMFoundationEnv` bridge (`loadConfig` / `pushPhysicsInput` / `getPhysicsOutput`) as the external-config lane?
- **D13 — Frame gate:** re-apply the Twin frame gate (mirror + coordinate standard) to Phase 1 geometry?
- **D14 — New fields need Twin ruling:** `drilledHoles`, `structState.damagePct/crashed`, `pedestalH`, `mountType` — new fields with no Twin counterpart; needs a Twin ruling before they become contract.

---

## §5 — Refactor plan (carried over, 2026-12-09)

### §5.1 Module-split table (Phase 1 section → target)

| Phase 1 section | Target |
|---|---|
| importmap + style + shell | `workbench.html` |
| `METAL_ALLOYS` | `src/materials/index.js` |
| `MOUNT_SPECS` + all step literals | `src/physics/parameters.js` |
| `cfg` default | `src/config/presets.js` |
| `sanitizeCfg` | `src/config/sanitize.js` |
| `worldEnv` | `src/environment/world.js` |
| Vogel / fluids | `src/environment/fluids.js` |
| parts Map + `structState` + `blockMeta` + `drilledHoles` | `src/physics/world-state.js` (NEW) |
| `computeGroupMassAndBottom` + `rebuildPedestals` | `src/geometry/pedestals.js` (NEW) + helpers |
| `buildBlockMeshAndMeta` | `src/geometry/block-builder.js` |
| `buildLinerMesh` / `buildMainCapMesh` / `buildEngineMountMesh` / `buildDrilledHoleVisual` | `src/geometry/part-generators.js` (NEW) |
| `evaluateDrillCandidate` + `renderDrillLog` | `src/physics/drill-solver.js` (NEW) |
| `registerPart` + add fns + `togglePartBolt` / `boltAll` / `unboltAll` | `src/builder/parts.js` + `src/builder/registry.js` |
| `stepPhysicsWorld` | `src/physics/block-core.js` (rewrite) + `src/physics/mounts.js` (NEW) + `src/physics/structural.js` (NEW) |
| `buildOutputPacket` + `HMFoundationEnv` | `src/physics/output-packet.js` (NEW) + `src/ui/bridge.js` |
| pointer / drag / snap handlers | `src/builder/drag.js` + `src/three/pick.js` |
| `rebuildFractureCracks` + `triggerStructuralCrash` + `repairAndResetStructure` | `src/physics/structural.js` |
| overlays + flow / leak particles | `src/animation/flow.js` |
| GLB + Sockets JSON export | `src/three/export.js` |
| `applyExternalConfig` + Config I/O | `src/config/parse.js` |
| `syncCfgInputs` + `updateStaticMetaUI` | `src/ui/readouts.js` + `src/ui/bindings.js` |

### §5.2 Correction (binding, 2026-12-09 23:39)

Twin-independence supersedes this section's earlier Twin-default assumption: do NOT apply Twin values (no 78×62, no balancer single, no AUNGPAN default); the refactor uses the Phase 1 file's OWN values as the base. Parameters remain CHANGEABLE inputs, never fixed facts. Constants without a source are graded EST.

### §5.3 Verification list (all must be green before any push)

1. `node --check` every module, 0 fail.
2. Parity re-proved under NEW formulas (Appendix A).
3. Builder harness re-run (empty scene, Add Block, drag/snap, drill 5 guards, bolt/unbolt fall, crash/repair).
4. Socket/SI test re-run + seat→socket mapping.
5. No-params audit (only global maths in cores).
6. Click-only + terse-text audit (no hint/prose before click, no emojis).
7. Browser check on Pages (live render, drill valid + blocked, Unbolt All fall, Overboost crash, Repair, GLB + Sockets JSON).
8. 1-cyl guardrail (Twin files untouched).
9. Manifest + sync record updated; push only after 1–8 green.

---

## Appendix A — Parity test point (carried over, 2026-12-09)

**Inputs** (Phase 1 inputs, Twin 1CYL config mapped onto Phase 1 fields): rpm 2200, peak 95 bar, coolant 86 °C, oil 94 °C, coolant press 1.2 bar, ambient 28 °C, GG25 (Phase 1 yield 245), linerThick 4.0, wallThick 9.0, webThick 18, mainBore 40, semi_closed, 4bolt, sideRibs true, wet liner, seals on, cylCount 1, displacement 0.296 L.

**Results (NEW Phase 1 formulas):**

| Quantity | Value |
|---|---|
| Oil viscosity | 0.003899 Pa·s |
| Oil flow | 10.12 L/min |
| Oil pressure front / rear | 3.04 / 2.92 bar |
| Coolant flow | 34.10 L/min |
| Coolant leak (seals on) | 0 L/min (seals off 3.36) |
| Peak firing force | 45.4 kN |
| Web area | 936 mm² |
| Web stress | 65.6 MPa |
| Lamé hoop stress | 112.2 MPa (k = 10.274) |
| Liner temp | 130.8 °C |
| Bore expansion | +88.2 µm |
| Max stress | 73.0 MPa (hoop drives) |
| Safety factor | 3.36 (yield 245; 3.43 with old yield 250) |
| Air density STANDARD / AUNGPAN | 1.172 / 1.004 kg/m³ |
| Heat rejection / coolant outlet / deck temp / skirt temp / deck expansion / deck deflection / Reynolds | NOT COMPUTED (deleted) |

---

*END OF FILE — PHASE1-DIFF-REPORT.md — re-derived §1–§3 first-hand 2026-12-10; §4/D1–D14/§5/Appendix A carried over from the 2026-12-09 report.*
