# tests/builder-test — HM Builder Step 1 harness (rebuilt 2026-12-10, Stage 0)

Boots the REAL `src/builder.js` in Node (no browser): a DOM stub
(`dom-stub.mjs`), a Node ESM loader (`loader.mjs`) that maps bare `three`
to `three-stub.mjs` (real three@0.160.0 + stub WebGLRenderer) and
`three/addons/*` to `node_modules/three/examples/jsm/*`.

Run: `node setup.mjs` (from this dir). Exit 0 = all checks pass.

Result 2026-12-10: **24/29 passed**. The 5 failures all trace to one
restored-tree defect: the old `HMBlockPhysicsCore.step()` reads old packet
names (`coolant_inlet_C` / `combustion_peak_bar`) while the Part 1 packet
renamed them (`coolant_temp_C` / `peak_press_bar`) — `core.step()` throws
`TypeError: Cannot read properties of undefined (reading 'toFixed')` on
Add Block, so the physics readouts stay "—" and SF is undefined. The
builder mechanics (empty scene, Add Block 35 meshes, palette factories,
drag XZ with Y kept, scale X 1.5, Remove / Clear / re-add) all pass.
Fix belongs to the Part 2 core rewrite, not to this harness.
