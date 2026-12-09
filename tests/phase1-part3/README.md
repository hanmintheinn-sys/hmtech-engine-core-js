# tests/phase1-part3 — Part 3 verification harness

Proves the Part 3 rebuild first-hand: teeth solver, socket-links layer,
seat→SI wiring, merged bridge, floor-relative pose, mount-type selector,
Connect mode UI end to end, forced fall + restore, drag snap. Real three
r160 (shared builder-test infra); boots the REAL src/main.js in Node.

Run: `node setup.mjs` (from this dir). Exit 0 = all pass, exit 1 = fail.

Groups: §1 teeth solver pure (14) · §2 link layer + seat SI + bridge
links (14) · §3 connection chain, fresh registry (16) · §4 merged
bridge (9) · §5 floor-relative pose (4) · §6 mount-type selector (6) ·
§7 Connect mode UI (23) · §8 forced fall + restore + export frame (8) ·
§9 drag snap (12). Total 106.

Note: §3–§9 are the surviving chunk 2 from the original Part 3 worker,
kept verbatim; §1–§2 (chunk 1) are the header that boots it. The §2
bridge-link checks restore the live registry to its pristine boot state
(empty, seq 1) so §7 sees L_001 first.
