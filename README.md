# HMTech Engine Core JS

3D model / text input → config → physics core → output → 3D animate.
ES modules, one module per part. Hosted on GitHub Pages.

## Run

```sh
# local
python3 -m http.server 8000
# open http://localhost:8000/  (Home) or /workbench.html (Block Workbench)
```

## Status (honest)

| Track | State |
|---|---|
| Block core (`src/physics/block-core.js`) | REAL — oil, coolant, thermal, structural, verbatim from basis; NO parameters inside (formulas only, global maths) |
| Mounts & tilt (`src/physics/mount-tilt.js`, `src/three/tilt.js`) | REAL — 2 mounts × 3 bolts, gravity moment + heavy side (static), test-angle 3D tilt |
| Part picker (`src/three/pick.js`) | REAL — click part/joint/socket on the 3D model, scale by text input (view only), info only on click |
| Block parameters (`src/physics/parameters.js`) | REAL — all tunable numbers, EST, handed to the core via setContext |
| Part sockets (`src/physics/sockets.js`) | REAL — Twin 5 kinds (belt/chain/gear/pipe/wire), SI physics only, swap-safe interface |
| HM Bench (`bench.html`) | REAL — world/sandbox + live engine + SI sockets, no 3D |
| HM Builder (`builder.html`) | STEP 1 — empty 3D world, add Block + parts one by one, click-edit, drag-drop; Node harness 52/52 PASS, NOT pushed, browser check owed |
| Config / presets / materials / geometry | REAL — 6 presets, 5 alloys, parametric block builder |
| Environment (`src/environment/`) | REAL — physics world / sandbox (AUNGPAN + STANDARD presets, air density), Vogel oil viscosity, coolant properties |
| Animation flow/thermal/vibration | REAL — driven by block-core output |
| Animation crank kinematics | GREENFIELD — shell only, awaits engine core |
| Universal engine core (`src/physics/engine-core.js`) | STUB — interface only, throws NOT_IMPLEMENTED |
| Export (GLB/STL/manifest) | REAL — frame note in GLB + manifest; STL carries none |

## Layout

- `index.html` — Home page (10 tiles, HMV2 pattern, no Three.js; HM Bench first, Builder second)
- `bench.html` — HM Bench: world/sandbox + live engine + SI part sockets (no 3D)
- `builder.html` — HM Builder Step 1: empty 3D world, palette + click-edit + drag-drop (links from Home + bench)
- `workbench.html` — Block Workbench (the basis foundation tool, refactored shell)
- `src/config/` — coordinate standard (Option-A), presets, sanitize, JSON parse, schema, grades
- `src/materials/` — 5-alloy database
- `src/geometry/` — block builder (4A–4G), flow streams, helpers
- `src/physics/` — block core (pure, formulas only — no parameters inside) + engine core (stub) + block-physics parameters
- `src/environment/` — physics world / sandbox + fluid properties
- `src/animation/` — basis-driven flow/thermal/vibration + kinematics shell
- `src/three/` — scene, cutaway, caliper, export, view tools
- `src/builder/` — Builder Step 1: palette part factories, drag-drop, inspector
- `src/ui/` — toast, readouts, bindings
- `src/state.js` — the former module-scope globals, made explicit
- `src/main.js` — wiring + boot (1KD-FTV default)

## Source of truth

- Basis: `hm_engine_block_foundation_17_4jli.html` (138,370 B, md5 `53582e1e`, 2,565 lines) — READ-ONLY, never modified.
- Twin Python core stays the physics source of truth. The JS engine core is trusted only when it proves parity (same config → same p(θ)/torque/IMEP within Twin tolerances). No parity, no trust.
- Twin corrections F1/F2 applied to the HMTECH-1CYL preset (see `files/REFACTOR-REPORT.md`).

## Open items

See `files/REFACTOR-REPORT.md` — frame gate, empirical constants (EST), engine-core stub, 1CYL GAP grading, STL frame-note limitation.
