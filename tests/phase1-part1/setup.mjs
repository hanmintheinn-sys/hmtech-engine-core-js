// tests/phase1-part1/setup.mjs — entry: DOM globals -> loader -> runner.
// Shares the builder-test infra (dom-stub + loader + three@0.160.0).
import "../builder-test/dom-stub.mjs";
import { register } from "node:module";
register("../builder-test/loader.mjs", import.meta.url);
const { main } = await import("./run.mjs");
process.exitCode = await main();
