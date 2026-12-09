// tests/builder-test/loader.mjs — Node module customization hooks.
// - bare "three" -> ./three-stub.mjs (real three + stub WebGLRenderer),
//   EXCEPT from inside three-stub.mjs itself -> real three build.
// - "three/addons/*" -> node_modules/three/examples/jsm/*
// - relative src/*.js imports pass through untouched.

import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const THREE_REAL = path.join(HERE, "node_modules", "three", "build", "three.module.js");
const THREE_JSM = path.join(HERE, "node_modules", "three", "examples", "jsm");

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "three") {
    if (context.parentURL && context.parentURL.endsWith("three-stub.mjs")) {
      return { url: pathToFileURL(THREE_REAL).href, shortCircuit: true };
    }
    return { url: pathToFileURL(path.join(HERE, "three-stub.mjs")).href, shortCircuit: true };
  }
  if (specifier.startsWith("three/addons/")) {
    const rel = specifier.slice("three/addons/".length);
    return { url: pathToFileURL(path.join(THREE_JSM, rel)).href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
