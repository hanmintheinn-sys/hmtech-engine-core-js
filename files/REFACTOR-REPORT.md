# REFACTOR REPORT — HMTech Engine Core JS

Date: 2026-12-09. Basis: `hm_engine_block_foundation_17_4jli.html`
(138,370 B, md5 `53582e1e48821238efea11288bc46c7b`, 2,565 lines).
Input re-verified UNCHANGED at the end of this refactor (same md5).

## What was done

The basis single-file workbench (one `<style>` + one 1,935-line
`<script type="module">`) was split into ES modules, behaviour-identical,
plus the Home page (UI-track input, see below). No values changed except
Twin corrections F1/F2 on the HMTECH-1CYL preset (documented below).
Everything else is a verbatim copy with seam edits only (module-scope
globals → `src/state.js`; DOM/THREE out of the block core; UI sync moved
to `src/ui/readouts.js`; animation driver moved to `src/animation/flow.js`).

## File list + line counts (`wc -l`)

| File | Lines | Notes |
|---|---|---|
| `index.html` | 147 | Home page (NEW, UI track) |
| `workbench.html` | 635 | Foundation shell: head + importmap + style + body verbatim, `src/main.js` only |
| `src/main.js` | 89 | wiring + boot (1KD-FTV, X-Ray Flow) |
| `src/state.js` | 44 | former module-scope globals, explicit |
| `src/utils.js` | 7 | el / clamp / DEG2RAD / RAD2DEG |
| `src/config/coordinate.js` | 17 | Option-A standard, verbatim |
| `src/config/presets.js` | 107 | 6 presets (1CYL: F1/F2 Twin-corrected) |
| `src/config/sanitize.js` | 55 | sanitizeConfig, verbatim |
| `src/config/parse.js` | 40 | JSON parse + aliases, verbatim |
| `src/config/schema.js` | 43 | schema mirroring sanitize clamps |
| `src/config/grades.js` | 51 | VERIFIED / SINGLE-SOURCE / EST / GAP |
| `src/config/index.js` | 9 | re-exports + DEFAULT_CONFIG (1KD) |
| `src/materials/index.js` | 34 | 5 alloys, verbatim |
| `src/geometry/helpers.js` | 51 | rounded-rect / tube / signed volume |
| `src/geometry/flow-stream.js` | 39 | flow-stream tube + particles |
| `src/geometry/block-builder.js` | 838 | builder §4A–4G, verbatim |
| `src/geometry/index.js` | 4 | re-exports |
| `src/physics/block-core.js` | 149 | HMBlockPhysicsCore, PURE |
| `src/physics/engine-core.js` | 57 | HMEngineCore, STUB ONLY |
| `src/physics/index.js` | 3 | re-exports |
| `src/environment/fluids.js` | 17 | Vogel viscosity + fluid constants |
| `src/environment/index.js` | 2 | re-exports |
| `src/animation/flow.js` | 83 | flow/thermal/vibration, verbatim |
| `src/animation/kinematics.js` | 68 | crank kinematics shell, GREENFIELD |
| `src/animation/index.js` | 3 | re-exports |
| `src/three/scene.js` | 66 | renderer/scene/camera/lights |
| `src/three/view-tools.js` | 47 | dispose / wireframe / edges / focus |
| `src/three/cutaway.js` | 59 | section cutaway planes |
| `src/three/caliper.js` | 49 | 2-point caliper |
| `src/three/export.js` | 84 | GLB / STL / manifest export |
| `src/three/index.js` | 6 | re-exports |
| `src/ui/toast.js` | 13 | toast + status line |
| `src/ui/readouts.js` | 136 | static readouts / form sync / telemetry |
| `src/ui/bindings.js` | 204 | all event wiring |
| `src/ui/index.js` | 4 | re-exports |
| `src/` JS total | 2,478 | 34 modules |

## Checks done (this refactor)

- `node --check` on all 34 `.js` modules: **34/34 PASS** (Node v24.22.1).
- Static import check: every relative import resolves to an existing file;
  every imported name exists as an export in its target: **NONE missing**.
- Workbench fidelity (mechanical diff): `<style>` verbatim, importmap
  verbatim, HTML body verbatim except the one added `⌂ Home` link;
  only 2 `<script>` tags (importmap + `src/main.js`); every element id
  referenced by JS exists in the body (dynamic cutaway ids excepted).
- Block core purity: `src/physics/block-core.js` contains no `document`,
  no `THREE`, no `window`, no app state (header comment only).
- Engine core: no invented cycle numbers; `step` / `pressureAtTheta` /
  `torqueNm` / `imepBar` all throw `NOT_IMPLEMENTED`.
- Smoke test (pure modules, Node): presets load (6, 1KD first); 1CYL
  material `cast_iron_gg25`, balancerMode `single`; sanitize V7→8,
  inline12→8, 1CYL stays 1; JSON alias parse works; Vogel μ(95 °C) =
  3.80 mPa·s, μ(90 °C) = 4.33 mPa·s; `getLastOutput()` returns a clone;
  no-context `step()` returns `{}` (no crash — bug found and fixed, below).
- Parity smoke test vs an independent Python replica of the basis
  formulas — 1KD, 2000 rpm / 50% load / 115 bar / 82 °C coolant /
  95 °C oil, displacement 2.984 L: **every value EXACT** —
  oil 2.80/2.77 bar, flow 19.4 L/min, μ 3.80 mPa·s, Re 7232;
  coolant 54.4 L/min, out 91.7 °C, heat 34.8 kW; liner 138.7 °C,
  deck 152.7 °C, skirt 93.0 °C, bore Δ +125.4 µm, deck Δ +373.7 µm;
  peak force 83.2 kN, web stress 67.4 MPa, SF 3.71, deck defl 2.12 µm.
- 1CYL (Twin-corrected GG25) run, 3000 rpm / 80% / 150 bar, disp 0.296 L:
  oil 3.98/3.96 bar, flow 16.8 L/min, Re 9249; liner 154.4 °C,
  bore Δ +115.3 µm; force 71.7 kN, stress 117.6 MPa, SF 2.13.
- Two real defects found by the smoke test and fixed in the refactor:
  1. `src/geometry/helpers.js` — `makeTubeBetween` / `signedVolumeMm3`
     were not exported (only the first function got the prefix); the
     builder imports both. Fixed, re-checked.
  2. `src/physics/block-core.js` — `step()` with no context threw
     `TypeError` reading `cfg.material` before the mass-report guard.
     Fixed: early `if (!cfg || !mr) return this.output;`.

## Boot fix (2026-12-09, after Pages deploy — manager first-hand)

Pages went live, Home rendered (8 tiles), HTTP 200 — but the workbench
FAILED to boot in the browser check: viewport blank/dark, status stuck on
"Booting...", MASS 0.0 kg / TRIS 0, all physics readouts "--", tabs dead.
Console count could not be read in that browser (no DevTools access).

Root cause (found by the manager with a jsdom + real three r160 boot
harness, `/tmp/hmboot/harness.mjs` — NOT by guessing): the refactor left
bare module-scope globals from the basis in split modules. `node --check`
and the subagent's import audit did not catch them (syntax is valid; the
names simply do not exist at runtime, so the module graph throws on load).

1. `src/ui/bindings.js` used `REAL_ENGINE_PRESETS` (lines 65, 70) with no
   import → `ReferenceError` in `initUI()`, before `rebuild()` ever ran.
   That alone explains the whole observed failure (dead tabs, no geometry,
   no physics). Also used `COORDINATE_STANDARD` (line 180) and
   `METAL_MATERIALS` (line 181) in the `window.HMBlockPhysicsCore` bridge
   with no import — would have thrown next. Fixed: all three imported.
2. `src/ui/readouts.js` used bare `blockRoot` (line 18) →
   `ReferenceError` in `updateAllStaticReadouts()` from `rebuild()`.
   Fixed: `appState.blockRoot`.
3. `src/three/export.js` used `showToast` with no import — throws only on
   export click, fixed in the same pass: `showToast` imported.

After the fix the harness reports **BOOT OK**: hudMass 90.5 kg, hudTris
45,600, bbox 534×343×282 mm, status "HM Engine Block Foundation Pro
Ready — 1KD-FTV X-Ray Flow Active", out_oilP 3.08 / 3.05 bar (defaults
2200 rpm / 65% / 115 bar), 6 preset buttons, `window.HMBlockPhysicsCore`
bridge present. A full bare-global sweep after the fix finds no further
unresolved uses (remaining hits are locals declared in their own files).
Fix commit pushed to `main` (see report below); browser re-check pending.

## Browser re-check after boot fix (2026-12-09, manager first-hand)

Re-check on the live Pages workbench — **PASS**: 3D inline-4 block renders
in X-Ray Flow View (liners, main caps, gold oil-gallery pipes, flow
lines), status "HM Engine Block Foundation Pro Ready — 1KD-FTV X-Ray Flow
Active", MASS 90.5 kg / TRIS 45,600 / BBOX 534×343×282 mm (harness numbers
reproduced exactly), 1KD-FTV confirmed as default (preset list + JSON
reader: `Toyota_1KD_FTV_3_0L_CRDi`, bore 96 / stroke 103 / GG25), physics
live (oil 3.08/3.05 bar, flow 21.3 L/min, coolant 59.8 L/min ΔT +11.5 °C,
liner 154.4 °C / deck 170.8 °C, bore ΔD +142 µm, force 83.2 kN, SF 3.71,
heat 45.2 kW, Re 7956, web stress 67.4 MPa, defl 2.12 µm), tabs switch
(ENGINES panel shows 6 presets + JSON reader). Console error count still
NOT determinable in that browser (DevTools cannot be opened there) — page
runs with no visible error, but "0 errors" is not claimed.

**New observation — CLEARANCE WARN badge (basis outcome, NOT a refactor
regression):** the 1KD preset shows CLEARANCE WARN. Verified by hand with
the verbatim basis formulas: crank swing R 95.2 mm, skirt clearance +7.8 mm
OK, but Balancer #1 margin −32.6 mm and #2 −22.1 mm (bal1 (28,−82),
bal2 (52,82), Ø36 vs swing + bore/2 + 6). The check is a crude radial
margin that ignores X separation (balancer shafts sit at main webs, offset
along X from the crank swing plane), and the preset values are the basis's
own — nothing was changed. Recorded as open item 8; values are NOT
"fixed".

## Commits

- `265154d6` — Initial refactor: basis HTML to ES modules + Home page
  (Twin F1/F2 applied). 37 files.
- `ccd38181` — Fix workbench boot: missing imports in bindings/export,
  bare blockRoot in readouts. 37 files (4 changed).
- Pages: `https://hanmintheinn-sys.github.io/hmtech-engine-core-js/`
  (main/root, HTTP 200 on /, workbench.html, src/main.js,
  src/physics/block-core.js; Home 8 tiles rendered; workbench boots).

## NOT checked here (manager verification)

- **Browser boot check NOT done in this subagent** (no live browser):
  1KD default render, physics step running, console errors 0 — to be
  verified first-hand by the manager on the Pages deploy.
- **GitHub repo + Pages deploy NOT done** (out of scope for this
  subagent): repo `hmtech-engine-core-js` (hanmintheinn-sys, Public),
  Pages main/root, HTTP 200 — manager does this.

## Twin corrections F1/F2 (HMTECH-1CYL preset)

Source (read first-hand): `~/workspace/goals/hmtech-digital-twin-v1/files/TWIN-INPUT-HM-ENGINE-CORE-JS-2026-12-09.md`
(md5 `48dc9e27`, 94 lines; Twin check vs live DESIGN 5e429eb4, sweep 121/0/3).
These OVERRIDE the earlier "copy 1CYL A356-T6 as-is" instruction, for
these two fields only. Basis originals are recorded in the config comments.

- **F1 material: `alu_a356_t6` → `cast_iron_gg25` (GG25 class).**
  Twin's BLOCK is cast iron (diesel block/head cast iron); A356-T6 is the
  gasoline HEAD material, not the block.
- **F2 balancerMode: `"na"` → `"single"` (counter-rotating).**
  Twin balancer.json: count 1, single balance shaft, k_bal 0.50,
  counter-rotating at crank speed, eccentric radius 30 mm, gear 40/40 = 1.0.
  balBoreD/bal1Y/bal1Z kept as basis values (unchanged).
- **Confirmed correct, kept as-is:** bore 78.0 / stroke 62.0, layout
  inline, cylCount 1, bankAngleDeg 0, inBlockCam `"na"` (Twin is DOHC).
- **Twin GAP — graded GAP / block-owned in `src/config/grades.js`,
  NEVER cited as Twin values:** deckHeight 166.0 (implies compH 33.0;
  Twin compH is GAP, Factory default 34.0 gives 167 — Twin must derive
  compH), mainBore 40.0, boreSpacing 88.0, skirtDepth 48.0, wallThick 9.0,
  jacketGap 8.5, linerThick 4.0, camY 75 / camZ -55 / camBoreD 36,
  oilMainY 46 / oilMainZ -56 / oilMainD 10, waterInletD 28, freezePlugD 26,
  jacketDepthPct 75, headBoltsPerCyl 4, mainBoltStyle 4bolt,
  deckStyle semi_closed, oilSquirters true. These are BLOCK-CAD values
  (this project's own domain), not Twin leaves.
- **Grading:** bore/stroke + inBlockCam + corrected material +
  corrected balancerMode = VERIFIED (Twin-checked); the GAP list above =
  GAP; the other 5 presets = SINGLE-SOURCE (basis only, no independent
  OEM source cited); empirical constants = EST (list below).
- The other 5 presets are untouched by this input — copied exactly.

## Engine-core interface (Twin)

Recorded in `src/physics/engine-core.js` header + here; no values invented.

- Block-core input packet is (rpm, load_pct, combustion_peak_bar,
  coolant_inlet_C, oil_temp_C, ambient_C); combustion_peak_bar is an
  INPUT. The engine core plugs in via the existing pushInput/postMessage
  JSON bridge. It must supply at minimum rpm, load, p_max (later p(θ),
  torque, IMEP, gas temperatures). The packet SHAPE is already there;
  the Twin defines the VALUES, not the shape.
- Parity rule (standing): JS engine core seeded from SIL plant (JS, 0D)
  but Twin Py core stays source of truth; trusted only when it proves
  parity (same config → same p(θ)/torque/IMEP within Twin tolerances).
  No parity, no trust.
- Scope: prove the full loop on the 1-cyl first, then expand to
  universal. The 1-cyl flow guardrail stands: nothing here breaks the
  Twin's 1-cyl sweep (121/0/3).
- Twin-owned vs block-owned: Twin owns bore/stroke/CR, valve/cam timing,
  Wiebe sets, fuel systems, gas exchange, pressure/torque physics.
  Block project owns casting geometry. A value lives in exactly one place.
- Do NOT invent engine-core config values now — the Twin will supply
  HMTECH-1CYL engine-core values (bore/stroke/CR, rod, valve timing,
  Wiebe sets, fuel systems, graded) on request when the engine core lands.
  The stub stays a stub.

## Animation: GREENFIELD, not a refactor (3D-track input)

First-hand check of the basis: `theta` / `crankAngle` / `crank_angle`
count = **0**; no piston-motion code, no cam/valve motion anywhere (only
"Piston Cooling Oil Squirter" as a part name). The render loop only calls
`physicsCore.step(dt)` + orbit + render. So `src/animation/` does NOT
"extract" piston/cam motion — there is none. What the basis DID have
(flow particles, thermal heatmap, firing-pulse micro-vibration) is kept
verbatim in `src/animation/flow.js`, driven only by block-core output.

Kinematics spec (`src/animation/kinematics.js`, Twin-verified firsthand,
phone-checked in the 40-GLB scene) for when the engine core lands:
crank angle is the master clock; piston/valve motion follows Twin
kinematics exactly — cam = crank/2, piston positions exact at 5 crank
angles; NO keyframes, easing, smoothing or interpolation between computed
points; smoke behaviour from Twin values (diesel smoke, gasoline
no-smoke). The crank-driven motion is left as an interface awaiting the
engine core — no fake motion is implemented now.

## Frame (3D-track input)

Already consistent — Option-A kept. The basis carries COORDINATE_STANDARD
(id `HMTECH_OPTION_A_RIGHT_HANDED`, v1.0.0): X +X front/pulley, Y +Y
crank_to_deck, Z -Z intake/+Z exhaust; authoring mm, export m
(mm_to_m 0.001); twin_mirror_map
`(x, y, z)_Factory -> (z, y, x)_Twin [1u=100mm]`. The HTML frame IS the
Factory frame, matching the Twin's existing Factory→Twin converter
(mirror + scale). Kept as-is; every export payload carries
coordinate_standard + the mirror-map note (GLB via `grp.userData`,
manifest JSON via its `coordinate_standard` field).

**Frame gate: OPEN** — the conversion is pinned for the Twin scene by
the Twin first-hand; until then the frame gate stays open.

Twin GLB consumption (recorded in `src/three/export.js` header):
world-frame only — apply node transforms before measuring extents (raw
local coords give wrong dims); placements baked into vertices with
(0,0,0) node translation. Reference set: 24 live GLBs + the 40-GLB scene
(md5 `f33682c4`, phone-verified "LOADED 40 GLB(S), 0 FAILED"). Factory
GLBs need Twin first-hand verification before entering the scene — never
take them straight in.

## Home page + workbench split (UI-track input)

The foundation file is a desktop CAD workbench (3-column grid, toolbar,
panels) — it opens FROM the Home page, it is not the Home page.
`index.html` is now the Home page (HMV2 pattern: header with title +
status, square icon tiles at most 3 columns in portrait, footer with
copyright; fixed screen, no scroll on Home; portrait/landscape
responsive; native `<a href>` navigation, no SPA router; no Three.js,
no physics, no script at all). The workbench lives in `workbench.html`
(same directory, same importmap, same `src/` modules) with a minimal
additive `⌂ Home` link in its topbar.

Home tiles (8), each with a one-line honest status:

1. Block Workbench → `workbench.html` — REAL
2. 3D Viewer → `workbench.html` — REAL
3. Engines / Config → `workbench.html#tabPresets` — REAL (6 presets)
4. Physics Core → `workbench.html#tabPhysics` — REAL (block core)
5. Environment → `workbench.html#tabFluid` — REAL (ambient, oil/coolant)
6. Animation Physics → `workbench.html` — GREENFIELD (crank kinematics await engine core)
7. Universal Engine Core → `workbench.html#tabBackend` — STUB (never claimed LIVE)
8. Export → `workbench.html#tabExport` — REAL (GLB/STL/manifest)

Hash deep-links (`#tabPhysics` etc.) activate the matching workbench
panel tab at boot (small additive `activateHashTab()` in `src/main.js`);
no separate pages were invented for tracks that do not exist yet.

Workbench on phone: the basis ALREADY collapses (verified first-hand in
its CSS): `@media (max-width: 980px)` — single-column grid, panels
become fixed drawers opened by the mobile dock buttons
(`data-mob` + `mob-open`), top toolbar scrolls (`overflow-x: auto`),
render loop pauses when hidden (`document.hidden`). All kept as-is;
desktop layout untouched.

## Open items

1. **Frame gate (OPEN):** Twin pins the Factory→Twin conversion for the
   scene first-hand. Until then exports carry the note and the gate stays open.
2. **Empirical constants (EST, values unchanged):** heat 28.0 kW scale;
   web stress ×1.45; deck deflection ×18; liner-temp 0.42 / 18×load;
   deck-temp 16×load; oil flow 3.6 + cyl×1.15, squirters ×1.18;
   oil pressure (rpm/900)×1.95×(μ/0.010)^0.45, rear drop ×4.5;
   coolant flow 12.0 + cyl×3.8; Vogel 0.0038·exp(920/(T+95)−920/190);
   animation flow 0.42/0.36, vibration freq/amp factors, thermal
   exaggeration ×2.5. Full list in `src/config/grades.js`.
3. **Engine-core stub:** `HMEngineCore` throws NOT_IMPLEMENTED until the
   Twin supplies graded 1CYL values. No fake numbers.
4. **1CYL GAP values:** block-owned (see Twin corrections section);
   deckHeight/compH must be derived by the Twin, never copied as a Twin value.
5. **STL frame note:** binary STL has no metadata channel — the STL
   export carries no frame note (mm units are in the `_mm.stl` filename);
   GLB + manifest carry it.
6. **ambient_C:** carried in the input packet but the block core's
   `step()` never consumes it (basis behaviour, kept — not a fix).
7. **Library lane (separate chat, 2026-12-09 11:52):** delivered
   `LIBRARY-ASSEMBLY-1KD-FTV.md` + `library-assembly-1kd-ftv.json`
   (17 components, 106 values: 12 VERIFIED / 93 SINGLE-SOURCE / 1 GAP;
   MAP + IAT carry no usable transfer; never-invent list of 13 items).
   Foundation presets are block/geometry only — NO component slots yet,
   so nothing from it is wired in today; recorded here, not acted on.
8. **1KD CLEARANCE WARN (basis outcome, 2026-12-09 re-check):** 1KD preset
   shows CLEARANCE WARN — Balancer #1 margin −32.6 mm, #2 −22.1 mm by the
   basis's own verbatim radial check (skirt +7.8 mm OK). Check ignores X
   separation (balancers at main webs); preset values are the basis's own.
   Open item — values NOT "fixed".

## §9 No-parameters rule + physics world / sandbox (Han, 2026-12-09 14:53–14:55)

Two binding rules from Han, applied after the boot fix (behaviour-identical
by construction, verified by parity test below):

### Rule 1 — No parameters inside the cores
"Core တွေထဲမှာ parameters မရှိရဘူးနော် — Global maths ကလွဲရင် ဘာမှမရှိရ."
`block-core.js` and `engine-core.js` hold ONLY formulas built from global
maths (Math.*, unit conversions, 0/1 guards, Hagen-Poiseuille 128, Math.PI,
output rounding). Every tunable number moved to a new file
`src/physics/parameters.js` (`BLOCK_PHYSICS_PARAMS`, frozen; every value
EST, basis-verbatim) + `DEFAULT_BLOCK_INPUT` (basis defaults minus
ambient_C). The core NEVER imports that file: main.js hands the parameters
in via `setContext({ params })`; without params `step()` returns `{}` (the
no-context guard, extended). The `METAL_MATERIALS` import + fallback was
also removed from the core — material arrives via setContext only. The
engine-core stub already held no parameters (only a status string and
`crankAngleRad = 0` state); a header note records the rule for when it is
implemented.

What stays in the core: `clamp` (global maths) and the environment fluid
imports (`oilViscosityPaS`, densities, cp) — the core CONSUMES fluid
properties across the environment boundary, never defines them.

### Rule 2 — Environment physics boundary = a physics world / sandbox
"Environment physics boundary ကို အရပ်လုပ် — Physics world / sandbox
ပုံလိုမျိုး." New file `src/environment/world.js`: the engine runs INSIDE
a world. The world owns ambient air/pressure/temperature and hands them
across ONE explicit boundary (`worldToInput` → input packet `ambient_C`;
`ambient_kPa` + `air_density_kg_m3` available for future cores — the block
core still does not consume ambient_C, basis behaviour kept). Presets:
AUNGPAN (86.8 kPa, SINGLE-SOURCE Twin/SIL B3 record; density 1.004 kg/m³
at 28 °C) — the boot default; STANDARD (101.325 kPa, 1.172 kg/m³).
Humidity is GAP (`null`, never invented). Air density is the ideal-gas law
(R = 287.05 J/kg·K, a universal constant) computed inside the environment,
never inside a core. `AMBIENT_DEFAULT_C` was removed from `fluids.js`
(it was defined but imported nowhere); its 28 °C value now lives in the
world presets. `appState.world` holds the active world; main.js wires it.

### Verification (Node, 2026-12-09 ~15:00; test at /tmp/hmcore2/parity.mjs)
- `node --check`: all 35 modules PASS (33 + parameters.js + world.js).
- Parity: 1KD at 2000 rpm / 50% / 115 bar / 82 °C coolant / 95 °C oil —
  ALL 16 output numbers EXACT vs pre-refactor (oil 2.80/2.77 bar, flow
  19.4 L/min, visc 3.80 mPa·s, Re 7232, coolant 54.4 L/min, outlet 91.7 °C,
  heat 34.8 kW, liner 138.7 °C, deck 152.7 °C, skirt 93.0 °C, bore +125.4 µm,
  deck +373.7 µm, force 83.2 kN, web 67.4 MPa, SF 3.71, defl 2.12 µm).
- World: AUNGPAN density 1.004, STANDARD 1.172 kg/m³; humidity GAP null.
- No-params guard: core without params → `step()` returns `{}`.
- Literal audit of block-core.js: remaining numbers are only global maths
  (unit conversions, 128, π, toFixed precision) plus comment text (dates,
  the Vogel 0.008–0.014 Pa·s range note). The core imports nothing but
  `clamp` + environment fluids.

### Files changed in this round
- NEW: `src/physics/parameters.js` (104 lines), `src/environment/world.js`
  (71 lines).
- REWRITTEN: `src/physics/block-core.js` (156 lines, formulas only).
- Edited: `src/main.js` (world + params wiring), `src/state.js`
  (`world: null`), `src/physics/index.js` (export parameters),
  `src/environment/index.js` (export world), `src/environment/fluids.js`
  (AMBIENT_DEFAULT_C removed, boundary note), `src/physics/engine-core.js`
  (rule note), `README.md`, `GOAL.md`, this report.

## §10 Sockets + SI communication + Bench page (Han, 2026-12-09 15:01–15:04)

Three more binding rules, applied after §9:

### Rule 3 — Boundaries, sockets, global part physics
"Boundary တွေထား။ socket တွေနဲ့လုပ်။ parts တိုင်းက physics ရှိတယ်
global ဖြစ်ရမယ်." New file `src/physics/sockets.js` mirrors the Twin
socket ontology (`hm-1cyl/sockets.json` v1.0): five connection media —
belt, chain, gear, pipe, wire. A socket is the medium, not a part; ratio
lives ON THE LINK, diameters/lengths are per-link call args from the
owning part. `plug()` enforces the exact quantity set (missing/unknown
quantity throws); swapping the part never changes the interface.
`connect()` allows only same-kind sockets. Twin interface values carried
over, graded: belt efficiency 0.98 DESIGN, gear mesh 0.99 DESIGN, wire
rho 1.68e-8 Ω·m REFERENCE, pipe roughness + chain wear GAP (null).
Every part has physics and it is GLOBAL: one SI system shared by all
parts — no part carries its own units.

### Rule 4 — Communication in physics, not units
"ဆက်သွယ်ရင်လည်း units တွေနဲ့မသွားရဘူး။ physics အတိုင်းသွားရမယ်."
Sockets carry SI physics only (Pa, K, kg/s, N·m, rad/s, V, A, Ω).
Display units (bar, °C, L/min, mm, rpm, kN, kW, MPa, µm) NEVER cross
a socket — the `toSI` converters in sockets.js are the single
display→physics boundary. The block core's basis-verbatim I/O stays in
display units (parity); the socket layer converts at the boundary.
`blockSocketsFromOutput(output, input)` maps the block's REAL core output
onto sockets: oil_gallery (pipe — 280,000 Pa, 0.2813 kg/s, 368.15 K at
the parity point), coolant_jacket (pipe — pressure GAP/null, 0.9429 kg/s,
364.85 K), cylinder_drive (gear — EMPTY, no torque until the engine core
lands; socket declared, undriven).

### Rule 5 — Bench page first
"Bench page ကိုအရင်လုပ်မယ်." New `bench.html` + `src/bench.js`: the HM
Bench — world/sandbox (preset switch, ambient, pressure, air density,
humidity GAP) + live engine (6 presets, 5 sliders, run/pause) + SI
sockets (live values) + honest status. No THREE on this page. The bench
computes displacement from the config by pure maths (2.984 L for 1KD);
mass/CG/inertia are the builder's (Workbench) and stay null here — never
invented. Home gains a Bench tile, first. The world also stays visible
in the workbench (topbar badge + Physics-tab section with preset switch,
wired in `src/ui/bindings.js` / `syncWorldUI()` in `src/ui/readouts.js`).

### Verification (Node, 2026-12-09 ~15:05)
- `node --check`: all 37 modules PASS.
- Socket/SI test (`/tmp/hmcore2/sockets.mjs`): ALL PASS — Twin kinds +
  interface values, 9 toSI conversions exact, plug/swap/connect
  validation (missing/unknown/non-SI rejected, same-kind only), block
  sockets from a real 1KD run (oil 280,000 Pa / 0.2813 kg/s / 368.15 K;
  coolant pressure GAP; cylinder gear empty).
- Parity test (`/tmp/hmcore2/parity.mjs`): still ALL PASS (16 numbers exact).

### Files changed in this round
- NEW: `src/physics/sockets.js`, `bench.html`, `src/bench.js`.
- Edited: `src/physics/index.js` (export sockets), `workbench.html`
  (world badge + Physics-tab world section), `index.html` (Bench tile
  first), `src/ui/bindings.js` + `src/ui/readouts.js` (world switch +
  syncWorldUI), `src/main.js` (syncWorldUI at boot), `README.md`,
  `GOAL.md`, this report.

## §11 Block click-select: part / joint / socket on the 3D model (Han, 2026-12-09 ~15:11)

"Block ကို အရင်လုပ်မယ် — 3d model အပေါ်က parts/joint/socket တစ်ခုစီကို
နှိပ်ပြီး scale/text input လို့ရအောင်လုပ်."

New module `src/three/pick.js` + a Part tab in the workbench right panel:

- **Click to select:** pointer down/up within 5 px (the caliper's own
  rule) raycasts the block; the hit mesh is framed by a cyan BoxHelper.
  Materials are SHARED across meshes, so the highlight never touches a
  material. Dragging the view does not select; clicking empty space
  deselects; the picker stands aside while caliper mode is on.
- **Kind by name rule:** SOCKET = connection/datum point (oil feed,
  filter pad, gallery plug, mount boss, dowel, datum marker, oil riser),
  JOINT = rotating/sliding interface (`_Bearing_<n>`, balancer tunnel,
  lifter boss — but NOT `Main_Bearing_Cap_<n>`, the cap is a PART),
  PART = everything else. The rule is name-based and approximate; it
  does not claim a Twin ontology entry.
- **Scale by text input:** scale X / Y / Z + uniform fields (0.10–3.00),
  typing applies live to `mesh.scale` (builder meshes are origin-centred
  geometries with a position, so the scale is about the part itself).
  Reset returns 1:1:1. Scale is a 3D VIEW transform only — mass / CG /
  physics use the config values, never the visual scale (the inspector
  says so). Scales are stored by part NAME (`appState.partScales`) and
  re-applied after every rebuild, so a preset change does not lose them.
- **Wiring:** `initPicker()` at boot, `reapplyPartScales()` in `rebuild()`,
  `tabPart` in HASH_TABS, generic `wireTabs` picks up the new tab.

### Verification (Node, real three r160, 2026-12-09 ~15:12)
`/tmp/hmcore2/pick-test.mjs` (real meshes in Layer_* groups, real camera,
simulated pointer clicks): **ALL PASS (30/30)** — classification
(6 cases), raycast select (cap + datum), inspector sync, live scale X,
uniform scale, reset, scale survives rebuild (re-bound by name),
deselect on empty click, drag does not select, caliper mode blocks the
picker. One rule fix during testing: the first JOINT regex matched
`Main_Bearing_Cap_1` (contains "Bearing") — narrowed to `_Bearing_<n>`.

## §12 1-cyl block + mounts/bolts + gravity + tilt step 1 (Han, 2026-12-09 15:50–15:51)

"1 cylinder block လုပ်ထား။ engine mounts တွေရော bolt နဲ့တပ်ထား။ gravity
ထည့် environment core မှာ." + "Mounts 2ခုပဲ တပ်ထားရင် weight များတဲ့ဘက်ကို
စောင်းတာမျိုး စမ်းလို့ရအောင် ပထမအဆင့် လုပ်ထားပေး." + "text တွေကို ဘာတွေညာတွေ
လူပိန်းလိုလျောက်ရေးမထားနဲ့" (labels + values only, no prose) + "Part ကို
click မှ info ပြတာမျိုးလုပ်" (info only on click).

- **1-cyl default:** `DEFAULT_CONFIG` is now the HMTECH-1CYL preset
  (workbench + bench; 1KD one click away). 1-cyl verified first-hand
  (real builder, three r160): 83 meshes, dry 21.66 kg, disp 0.296 L,
  CG [-8.5, 44.1, -4.2] mm. Bench boot at 2200/65/115: oil 3.08/3.07,
  flow 12.3 L/m, coolant 34.8/+2.0 °C, heat 4.5 kW, web 55 kN / SF 2.77.
- **Mounts + bolts:** each mount pad (`EngineMount_Boss_NegZ/PosZ`)
  now carries its 3 bolts (shank + hex head, bolts layer, 6 total).
  1KD dry mass 90.5 → 90.58 kg from the bolts. `buildState.mounts`
  reports the 2 pad positions for the tilt calc.
- **Gravity:** `STANDARD_GRAVITY_M_S2 = 9.80665` (defined constant) in
  `src/environment/world.js`; every world carries `gravity_m_s2`,
  shown on bench + workbench. The block core does not consume it.
- **Tilt, step 1 (static only):** `src/physics/mount-tilt.js` —
  gravity moment about the mount axis from block mass + CG
  (1-cyl: 3.28 N·m, CG off axis 25.8 mm, heavy side -X Bell).
  The tilt ANGLE is not computed (mount stiffness GAP): the user types
  a test angle and `src/three/tilt.js` rotates the block about the
  mount axis in 3D. The angle is the user's test input, never a claim.
- **Click-only info:** the Part tab shows nothing before a click
  (hint text removed); info appears on click, hides again on deselect.
- **Browser re-check, cbf30253 (2026-12-09 16:10–16:16): PASS.**
  Workbench opens on the 1-cyl (78×62, 21.7 kg, 17,432 tris,
  bbox 184×230×238, 0.30 L); Mounts & Tilt 2/6, axis Z @ x 7.0 y 23.4,
  CG off 25.8 mm, moment 3.28 N·m, heavy -X Bell; Part tab blank
  before click, populates on click; tilt 5° visible, 20° unambiguous,
  reset to 0° upright. Bench defaults to HMTECH-1CYL (0.296 L),
  gravity 9.81 m/s² shown. Two fixes from the check: (1) tilt input
  now shows the clamped value (20 typed → field showed invalid while
  10° applied); (2) flow labels "L/m" → "L/min" on bench + workbench
  telemetry (footer already said L/min).

### Verification (Node, 2026-12-09 ~15:52)
- Tilt test: ALL PASS (30/30) — gravity, 1-cyl default, 1-cyl build
  (83 meshes, bolts 6+6), moment 3.28 N·m / heavy -X / offset 25.8 mm,
  tilt transform (0° identity, axis point fixed at 5°), 1KD bolts.
- Bench-boot (1-cyl default): ALL PASS. Pick: ALL PASS (30/30).
  Sockets, parity: ALL PASS. `node --check`: 40 modules.

## 13. HM Builder — Step 1 (empty 3D world, 2026-12-09 ~19:00, NOT pushed)

Han (2026-12-09 18:48–18:50): "Block add ချင် add မယ်, ကျန် part တွေ
တစ်ခုချင်း add လို့ရမယ်။ click edit, drag drop လုပ်လို့ရမယ့် physics
environment" + "Minecraft... empty 3d virtual environment" + "ငါ build
ချင်တာ build လို့ရမယ့်နေရာ, စမ်းသပ်လို့ရမယ့်နေရာ bench ကိုပြောတာ".
The Bench is a Minecraft-like EMPTY 3D virtual environment: build what
you want, test it. Fallback (Han): if the builder can't be done, merge
back to single HTML.

### Files (new)
- `builder.html` (213 lines) — shell mirroring the workbench grid
  (280px + 1fr + 300px), same importmap (three r160), palette left,
  viewport centre, inspector + Block Physics right, world badge, status
  bar. Terse labels only, no prose. Mobile: panels stack below a 55vh
  viewport (no drawer pattern).
- `src/builder.js` (147 lines) — boot: AUNGPAN world, `createViewport()`
  (reused, root renamed `HM_BUILDER_ROOT`), `initParts`, block core
  two-phase setup like bench.js (constructor with `{params, input}`,
  `setContext` only when a Block is added), palette wiring (added part
  auto-selected), Remove / Clear, parts-count HUD, rAF loop (core steps
  only while a Block exists; `document.hidden` pause).
- `src/builder/parts.js` (167 lines) — palette factories. Stage once,
  clone: the 1-cyl block is built ONCE off-scene into a detached staging
  group (`ensureStaged`, swaps `appState.blockRoot` temporarily); adds
  CLONE staged meshes (shared geometry/material — cheap; removing a
  part never disposes staging geometry). Block clones the whole staged
  block; singles clone one staged mesh (Bolt = shank + head group).
  ALL dims from the hm_1cyl preset only — no invented dim. Balancer
  shaft has no builder mesh: built from MEASURED staged geometry —
  length = staged tunnel bbox X (129 mm), journal Ø = balBoreD − 4
  (24 mm, builder bush inner Ø), at the tunnel position (0, 18, −64);
  eccentric lobe NOT modelled (Twin value exists, no geometry spec —
  GAP). Names unique per kind (`Block_1`, `Liner_1`, ...); kind by the
  pick.js name rule (`MountPad_1` = SOCKET, rest PART). Single parts
  placed on the grid (3 per row, 170 mm X / 180 mm Z, first slot
  x = 220, z = 0), bbox bottom at y = 0. One Block at a time — palette
  Block button disables while a Block exists.
- `src/builder/drag.js` (88 lines) — one pointer handler owns click +
  drag (5 px threshold, pick.js rule): click selects the hit part root
  (or deselects on empty space); drag slides the SELECTED part on the
  ground plane (XZ at its own Y, grab offset kept); orbit disabled only
  while a drag actually runs, restored on pointer-up; orbit still owns
  empty-space drags. Pure `dragPointOnPlane(origin, dir, planeY)`.
- `src/builder/inspector.js` (86 lines) — mirrors the workbench Part
  tab via pick.js (`selectPart` / `clearSelection` / `applyPartScale`,
  BoxHelper highlight): name/kind/layer/position/size + scale X/Y/Z +
  uniform (0.10–3.00) + Reset / Deselect + Remove. Info shows ONLY
  after a click — nothing before, hidden again on deselect. Scale is a
  3D view transform only; mass/physics never use it.
- Links: Home tile "Builder" after the Bench tile (`index.html`, now
  10 tiles) + `bench.html` header nav → `builder.html`.
- `bench.html` physics untouched; workbench default untouched; no Twin
  files touched. NOT pushed to GitHub (task rule).

### Bugs found by the harness (fixed in this step)
- `parts.js` looked up the balancer tunnel as `Balancer_A_Tunnel` —
  no such mesh exists; the builder names it `Balancer_1_Tunnel`
  (`block-builder.js:655`, `Balancer_${bal.id}_Tunnel`, id 1). Fixed
  to `Balancer_1_Tunnel`; Balancer add now works.
- Stale figure corrected: the §12 "83 meshes" 1-cyl count predates
  the 12 mount-bolt meshes (6 shanks + 6 heads, Layer_bolts). The
  staged 1-cyl block now measures **95 meshes** (layer census:
  casting 26, liners 4, caps 2, bolts 44, water 3, oil 12, flow 0,
  hardpoints 4); dry mass 21.66 kg and displacement 0.296 L unchanged.
- Pre-existing builder quirk (not fixed here): one UNNAMED mesh sits
  in Layer_bolts between `MainCap_BoltHead_2_4` and
  `OilGallery_FrontPlug_PosX`.

### Verification (Node, 2026-12-09 ~19:00, real three r160)
- `node --check`: all **44 modules** pass (40 existing + builder.js +
  builder/parts.js + builder/drag.js + builder/inspector.js).
- Harness `/tmp/hmcore2/builder-test/builder-test.mjs` — boots the REAL
  `src/builder.js` against a DOM stub, real three r160, stub
  WebGLRenderer via a Node module loader (no WebGL context in Node;
  PMREM is try/catch-guarded in `scene.js`). **52/52 PASS**, including:
  empty scene 0 part meshes, world badge AUNGPAN / 86.8 kPa, inspector
  hidden before any click; Add Block = Block_1, 95 meshes, at origin,
  button disabled, physics **0.296 L / 3.08 / 3.07 bar / 4.5 kW**
  (matches bench 1-cyl values); Liner_1 bbox 86.80 × 122.76 × 86.80 mm
  (OD 86 + bevel 0.4×2, length 121.76 + bevel 0.5×2,
  block-builder.js:448), bottom y = 0; MainCap_1 = staged cap mesh,
  bbox identical to the staged cap inside Block_1; Balancer_1 Ø24 ×
  129 mm (geometry r 12, height 129; bbox Y 23.64 is 18-segment
  faceting, not a wrong diameter); Bolt_1 = shank + head; MountPad_1
  62 × 46 × 12 mm; Liner_2 unique name + different slot; click selects
  Liner_1 (inspector PART, visible), empty click deselects (hidden);
  drag moves the part on XZ, Y unchanged, orbit off during drag and
  back on after; `dragPointOnPlane` (0,0,150), parallel → null,
  upward → null; scale X 1.5 live; Remove deletes the selected part;
  Clear empties the scene, re-enables the Block button, clears the
  physics readout; re-add after Clear = Block_2, 95 meshes, physics
  back (3.08 / 3.07 bar).
- Browser / Pages check NOT done (not pushed) — owed by the parent
  agent after the push decision.

## Follow-ups (manager routes; not acted on now)

- **UI-track verification:** the UI Development chat owns first-hand
  verification of `src/ui/` + the Home page and the phone check on the
  Pages deploy (portrait tiles, workbench panels, render, console errors).
- **3D-track offer:** the 3D Models & Animation chat offers to own the
  animation-core kinematics spec and verify Twin kinematics for the 3D
  track when those tracks are reached.

## 14. Phase 1 Part 4 — history / clear / copy-paste / plate / drill / oil cooler / placement lane (2026-12-10, NOT pushed)

Han's prompt, final stage. Twin-independent throughout: Phase 1's own
values are the base (generic 84×86, STANDARD 101.325 default); no Twin
values forced in; every new constant EST in `parameters.js`
(`phase1.builder`: history_limit 50, copy_offset_mm 60, plate_teeth
36, plate_thickness_mm 11, oil_cooler_size_mm 60×40×30). No parameters
inside cores (new tunables live in parameters.js only). SI-only comms
via `toSI`. Info only on click. Labels + values only, no prose, no
emojis. Basis files re-verified UNCHANGED at start and end
(Phase 1 `a0bdc719`, old basis `53582e1e`).

### Files (new)

| File | Lines | Notes |
|---|---|---|
| `src/builder/history.js` | 67 | Pure bounded undo/redo stack (limit from params, redo-tail drop, failed undo leaves index) |
| `src/builder/plate.js` | 83 | Timing gear plate: seat front +80.5 / rear −80.5 mm (frontX ± thickness/2), gear 36T EST, `movePlateLinks()` re-solves link endpoints |
| `src/builder/oil-cooler.js` | 63 | Cooler seats from the gallery endpoints (front (71,58,−64) / rear (−71,58,−64)); pipe socket, undriven nulls until fed from live core output via `toSI` |
| `src/builder/placement-lane.js` | 60 | STUB ONLY — hook table, no place-model code (see §14.5) |
| `src/ui/drill.js` | 319 | Workbench drill + bolt modes, Repair/Reset, workbench undo/redo |
| `src/ui/history-ui.js` | 16 | Shared Undo/Redo button state |
| `tests/phase1-part4/run-builder.mjs` | 347 | Builder runner, 66 checks |
| `tests/phase1-part4/run-workbench.mjs` | 218 | Workbench runner, 48 checks |
| `tests/phase1-part4/setup.mjs` | 33 | Aggregator (spawns both runners as separate processes) |
| `tests/phase1-part4/setup-builder.mjs` | 6 | Builder entry |
| `tests/phase1-part4/setup-workbench.mjs` | 6 | Workbench entry |
| `tests/phase1-part4/README.md` | 49 | Harness notes |

### Files (changed)

- `src/builder.js` (152 → 428): history wiring for add / remove /
  drag-end move / scale / clear / paste / plate / cooler; copy/paste
  buttons; plate + oil-cooler selectors; Ctrl+Z / Ctrl+Shift+Z /
  Ctrl+Y; plate + cooler meshes are scene-level (boot scene stays
  empty, 0 part meshes).
- `src/builder/parts.js` (+31): `duplicatePart()` — new unique id via
  the per-kind counters, +60/+60 mm offset, socketId cleared (a copy
  is a lone part, no links carried), Block rejected ("one Block at a
  time").
- `src/builder/drag.js` (+12): drag-start pose captured; one history
  entry per drag on pointer-up.
- `src/builder/inspector.js` (+55): scale changes push one entry on
  "change" (not per keystroke); Reset pushes an entry.
- `builder.html` (213 → 250): Undo/Redo, Copy/Paste, plate selector,
  oil-cooler seat + Place + SI readout.
- `src/ui/drill.js` (NEW, see above): drill mode (key 2) — click the
  block, 5-guard solver, kind select cam/balancer/general; a cam hole
  becomes gear socket `cam_hole_N`, a balancer hole `balancer_hole_N`,
  a general hole no socket; invalid spots rejected with the solver's
  EXACT reason strings in the solver log. Bolt mode (key 3) — click a
  hole to bolt/unbolt; Bolt All; Unbolt All drops the mounts.
  Repair/Reset — clears links + drilled holes + damage, re-seats +
  re-bolts (blockMeta kept); ONE undo restores everything via
  `snapshotWorldState` / `snapshotMountState`.
- `src/ui/connect.js` (+25): link create/delete push history; drilled
  hole sockets + the plate seat are connect seats (`allSeats()`).
- `src/ui/bridge.js` (+6): `seatPos()` resolves drilled-hole sockets.
- `src/ui/bindings.js` (+38): mount-type change pushes history;
  Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y.
- `src/three/pick.js` (+1): picker stands aside in drill/bolt modes.
- `src/main.js` (+5): workbench history created at boot;
  `initDrillBolt()`.
- `src/state.js` (+3): `history`, `plateSeat`, `oilCooler`.
- `src/physics/world-state.js` (+56): `holeSeq` (hole_001…),
  `snapshotWorldState` / `restoreWorldState`.
- `src/physics/mounts.js` (+16): `snapshotMountState` /
  `restoreMountState`.
- `src/physics/parameters.js` (+14): `phase1.builder` group (EST).
- `workbench.html` (+16): Undo/Redo buttons; drill inputs + kind
  select enabled; Bolt All / Unbolt All / Repair-Reset enabled.

### Verification (Node, real three r160, 2026-12-10)

- `node --check` every module, **0 fail**.
- `tests/phase1-part4/setup.mjs`: **PART4: 114/114 passed**
  (builder 66/66, workbench 48/48).
- Priors re-run GREEN after the changes: part1 **80/80**, part2
  **98/98**, part3 **106/106**, builder-test **29/29**.
- Measured numbers the harness pins: plate seats +80.5 / −80.5 mm;
  plate-link centre distance 151.5 mm (front) → 9.5 mm (rear), ratio
  1.8 unchanged; copy offset +60/+60 mm; cooler SI fed live
  (3.04 bar · 0.1467 kg/s · 367.15 K at the test point); drill points
  solver-probed (cam (68,95,−62) +X, balancer (68,22,−76) +X, general
  (0,0,−74) −Z valid; edge (74,0,0) +X and pitch (68,95,−50) +X
  rejected with exact reason strings).
- Two real defects found by the harness and fixed in the build:
  1. Add-redo did not re-attach the part root to the scene (count
     said 1, the mesh was gone) — redo now re-adds to the recorded
     parent first.
  2. The drag test grabbed the pasted clone (occlusion from the
     camera) instead of the original — the harness now drags before
     pasting; the app code was correct.

### §14.5 Placement lane (stub only — documented extension point)

`src/builder/placement-lane.js` + this section: the later-phase
position-pick → part-list → place-model feature plugs in here, and
nowhere else is implemented. Registry hooks: `src/builder/parts.js`
`addPart(kind, sceneRoot)` (the factory the lane calls once a model
is chosen), `nextSlot()` / `placeOnGrid(obj, x, z)` (the grid the
picked position snaps onto, bbox-bottom at y = 0),
`src/physics/world-state.js` `registerPart(state, {...})` (id
`P_###_<kind>`), `src/builder/history.js` `pushHistory(history, label,
undo, redo)` (every placement pushes its remove-inverse). UI slot:
`builder.html` left panel, below the palette — a "Place" section
(mode button + part-list host + picked-position readout); the section
does not exist yet and mode key 6 is reserved (1–5 are taken).
Geometry contract: bbox bottom at y = 0, unique name per kind
(`parts.js` COUNTERS rule), Block placement rejected (one Block at a
time). The harness asserts the stub exports nothing that places a
model (no `placeModel` / `pickPosition` / `placePart` function).

### Open item carried forward (NOT fixed here)

**Phase 1 default config fails crank-swing clearance −18.2 mm**
(Swing R=82.2 mm vs Inner Half-Z=64.0 mm, measured first-hand from
the staged block, `src/geometry/block-builder.js` clearance check).
Geometry is NOT changed to fix it — the finding stays open, as
instructed.

### Scope boundary (honest note)

The plate's link-endpoint update is implemented pure
(`movePlateLinks()`, proven by the harness: 151.5 → 9.5 mm, ratio
unchanged) and the Connect seat table reads the live plate seat, so
link LINES follow a front↔rear switch. The builder itself holds no
link registry (links live in the workbench Connect UI), so there is
no live builder-side link to re-solve — the re-solve runs wherever a
registry references `timing_plate_gear`.

## END OF FILE
