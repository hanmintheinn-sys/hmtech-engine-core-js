# tests/phase1-part1 — Part 1 verification harness, 80 checks (rebuilt 2026-12-10, Stage 0)

Re-proves the Part 1 record against the restored tree. Shares the
builder-test infra (DOM stub + loader + three@0.160.0).

Run: `node setup.mjs` (from this dir). Exit 0 = 80/80.

Result 2026-12-10: **69/80 passed**. The 11 failures trace to two
restored-tree defects (recorded, not fixed here — Stage 0 is a restore):
1. `[29]` world default: `createWorld()` returns AUNGPAN (86.8 kPa);
   builder.js / bench.js / main.js all comment that the default is
   STANDARD (101.325 kPa).
2. `[63,65,66,67,73,75,76,77,78,79]` core-input rename: the old
   `HMBlockPhysicsCore.step()` reads `coolant_inlet_C` /
   `combustion_peak_bar`, the Part 1 packet renamed them — `core.step()`
   throws TypeError on Add Block and at bench boot, so all physics
   readouts stay blank. Groups A–F (presets, parameters, world presets,
   staged block, world-state, pedestals/generators) pass 59/60.
