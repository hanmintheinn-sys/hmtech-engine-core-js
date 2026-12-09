// tests/phase1-part4/setup-workbench.mjs — entry for the workbench runner:
// DOM globals -> loader -> run-workbench.
import "../builder-test/dom-stub.mjs";
import { register } from "node:module";
register("../builder-test/loader.mjs", import.meta.url);
await import("./run-workbench.mjs");
