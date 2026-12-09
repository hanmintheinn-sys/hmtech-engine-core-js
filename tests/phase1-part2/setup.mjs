// tests/phase1-part2/setup.mjs — entry: DOM globals -> loader -> runner.
import "../builder-test/dom-stub.mjs";
import { register } from "node:module";
register("../builder-test/loader.mjs", import.meta.url);
const { main } = await import("./run.mjs");
process.exitCode = await main();
