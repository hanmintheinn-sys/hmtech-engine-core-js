// tests/phase1-part3/setup.mjs — entry: DOM globals -> loader -> runner.
import "../builder-test/dom-stub.mjs";
import { register } from "node:module";
register("../builder-test/loader.mjs", import.meta.url);
await import("./phase1-part3.mjs");
