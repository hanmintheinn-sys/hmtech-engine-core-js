// tests/phase1-part4/setup-builder.mjs — entry for the builder runner:
// DOM globals -> loader -> run-builder.
import "../builder-test/dom-stub.mjs";
import { register } from "node:module";
register("../builder-test/loader.mjs", import.meta.url);
await import("./run-builder.mjs");
