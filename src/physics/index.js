// src/physics/ — block core (REAL, Phase 1) + universal engine core (STUB) +
// the block-physics parameters (which the cores receive, never import) +
// part sockets (the boundary between parts, SI physics only) + live
// mounts + structural stress/damage + drill solver + output packet.
export * from "./block-core.js";
export * from "./engine-core.js";
export * from "./parameters.js";
export * from "./sockets.js";
export * from "./mounts.js";
export * from "./structural.js";
export * from "./drill-solver.js";
export * from "./output-packet.js";
export * from "./world-state.js";
