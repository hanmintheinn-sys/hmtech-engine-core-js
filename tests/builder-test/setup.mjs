// tests/builder-test/setup.mjs — entry: DOM globals -> loader -> runner.
import "./dom-stub.mjs";
import { register } from "node:module";
register("./loader.mjs", import.meta.url);
const { main } = await import("./run.mjs");
process.exitCode = await main();
