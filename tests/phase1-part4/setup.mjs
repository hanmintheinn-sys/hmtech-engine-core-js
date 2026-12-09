// tests/phase1-part4/setup.mjs — Part 4 entry: runs BOTH runners as
// separate Node processes (the builder runner boots src/builder.js and
// the workbench runner boots src/main.js; both own the appState
// singleton, so they cannot share one process) and aggregates the
// totals. Exit 0 = every check in both runners passed.
//
// Run: `node setup.mjs` (from this dir).

import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const HERE = path.dirname(fileURLToPath(import.meta.url));
let total = 0, passed = 0, failed = false;

for (const setup of ["setup-builder.mjs", "setup-workbench.mjs"]) {
  console.log(`\n===== ${setup} =====`);
  try {
    const out = execFileSync(process.execPath, [path.join(HERE, setup)], { encoding: "utf8" });
    process.stdout.write(out);
    const m = out.match(/PART4-(BUILDER|WORKBENCH): (\d+)\/(\d+) passed/);
    if (m) { passed += Number(m[2]); total += Number(m[3]); }
    else { failed = true; console.log(`NO SUMMARY in ${setup}`); }
  } catch (e) {
    failed = true;
    if (e.stdout) process.stdout.write(e.stdout);
    if (e.stderr) process.stderr.write(e.stderr);
    console.log(`${setup} FAILED (exit ${e.status})`);
  }
}

console.log(`\nPART4: ${passed}/${total} passed${failed ? " — FAILURES PRESENT" : ""}`);
process.exitCode = failed || passed !== total ? 1 : 0;
