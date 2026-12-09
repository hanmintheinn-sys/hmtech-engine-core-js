# tests/phase1-part4 — Part 4 verification harness

Proves the Part 4 build first-hand: redo/undo stack, Clear, copy/paste,
timing gear plate front/rear, cam/balancer hole drill UI, oil cooler
socket, and the placement-lane stub (stub only, no implementation).

## Run

```
node setup.mjs            # both runners, aggregated: PART4: n/n
node setup-builder.mjs    # builder runner only: PART4-BUILDER: n/n
node setup-workbench.mjs  # workbench runner only: PART4-WORKBENCH: n/n
```

Exit 0 = all pass. The two runners run as SEPARATE Node processes:
the builder runner boots `src/builder.js` and the workbench runner
boots `src/main.js`; both own the `appState` singleton, so they cannot
share one process. `setup.mjs` spawns both and sums the totals.

Infra reused from `tests/builder-test` (real three r160 +
`three-stub.mjs` WebGL stub + DOM stub + loader): no browser, no WebGL
context. Numbers are MEASURED (plate seats ±80.5 mm, copy offset
60 mm, drill points solver-probed); a failing check reports the
measured value, never the hoped-for one.

## Coverage

- `run-builder.mjs` (66 checks): pure history stack (§0: labels,
  redo-tail drop, bound 50, failed-undo index), plate + oil-cooler
  pure modules (§1: seats from the block geometry, SI feed, plate-link
  re-solve, registry snapshot/restore), placement-lane stub (§2: STUB
  status, hooks named, no place-model code), live builder UI (§3–§8:
  add/move/scale/copy-paste/clear/plate/cooler undo-redo round-trips
  with ids restored exactly; Block paste rejected).
- `run-workbench.mjs` (48 checks): drill (§1: cam/balancer/general
  holes valid, edge + pitch blocked with the solver's exact reason
  strings, holes become gear sockets, undo/redo), bolt (§2: toggle,
  bolt-all, unbolt-all drops the mounts), link history (§3: create /
  delete undo-redo with the same L_001 id), mount-type history (§4),
  workbench Reset (§5: links + holes + damage cleared, ONE undo
  restores everything), plate seat table (§6: Connect seats follow the
  plate front↔rear switch; drilled-hole sockets are connect seats).

## Open item carried forward (NOT fixed here)

Phase 1 default config fails crank-swing clearance −18.2 mm
(Swing R=82.2 mm vs Inner Half-Z=64.0 mm, measured from the staged
block — see `src/geometry/block-builder.js` clearance check). Geometry
is NOT changed to fix it; the finding stays open.
