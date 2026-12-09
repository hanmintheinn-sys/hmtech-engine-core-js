// src/ui/bridge.js — HMFoundationEnv bridge (Part 2, D12 adopted;
// MERGED in Part 3: it now also covers the retired external bridge's
// methods — COORDINATE_STANDARD, METAL_MATERIALS, loadEngineConfig,
// getFoundationHardpoints, getMassAndInertia — plus the 4 socket-link
// methods (createLink / deleteLink / listLinks / resolveChain), so the
// old bridge is gone entirely: no live reference to it remains in the
// tree. The Phase 1 public backend bridge (hm_block_foundation_phase1_
// 0_ohkp.html lines 3010-3030): loadConfig / pushPhysicsInput /
// getPhysicsOutput / drillHole + the HM_LOAD_CONFIG / HM_PHYSICS_INPUT
// postMessage lane (HM_ENGINE_CONFIG is answered here too).
// Installed by main.js via installFoundationBridge(deps); the deps are
// the live accessors (getCore / getWorld / getWorldState / getConfig /
// getMountState / getBuildState / syncForm / drive / rebuild) so this
// module never holds app state itself. Labels + values only, no prose,
// no emojis.

import { BLOCK_PHYSICS_PARAMS } from "../physics/parameters.js";
import { METAL_MATERIALS } from "../materials/index.js";
import { COORDINATE_STANDARD } from "../config/coordinate.js";
import { buildOutputPacket } from "../physics/output-packet.js";
import { evaluateDrillCandidate } from "../physics/drill-solver.js";
import { parseRealEngineConfigJson } from "../config/parse.js";
import {
  createLink as createSocketLink, addLink, removeLink,
  listLinks as listSocketLinks, resolveChainLinks
} from "../physics/socket-links.js";
import { redrawLinks } from "./connect.js";

export function installFoundationBridge(deps) {
  const { getCore, getWorld, getWorldState, getConfig, getMountState, getBuildState, syncForm, rebuild } = deps;
  const packet = () => buildOutputPacket({
    output: getCore().getLastOutput(),
    world: getWorld(),
    mountState: getMountState ? getMountState() : null,
    worldState: getWorldState ? getWorldState() : null,
    alloyCode: METAL_MATERIALS[getConfig().material]?.code ?? null
  });
  // Seat world positions for a bridge link call: the caller may pass
  // fromPos/toPos, otherwise the live blockMeta supplies them (bore seat
  // on the deck, cap/mount seats at their localPos). Part 4: drilled
  // holes with a socket + the timing plate seat resolve here too.
  const seatPos = (id) => {
    const bm = getBuildState ? getBuildState().blockMeta : null;
    if (!bm) return null;
    const bore = bm.boreSockets.find((s) => s.id === id);
    if (bore) return bore.deckCenter;
    const cap = bm.capSockets.find((s) => s.id === id);
    if (cap) return cap.localPos;
    const mount = bm.mountSockets.find((s) => s.id === id);
    if (mount) return mount.localPos;
    const ws = getWorldState ? getWorldState() : null;
    const hole = ws?.drilledHoles?.find((h) => h.socketId === id);
    if (hole) return hole.localPos;
    return null;
  };
  const env = Object.freeze({
    loadConfig: (jsonObj) => {
      const parsed = parseRealEngineConfigJson(jsonObj, getConfig());
      if (syncForm) syncForm(parsed);
      rebuild(parsed);
      return packet();
    },
    pushPhysicsInput: (patch) => {
      getCore().pushInput(patch);
      return packet();
    },
    getPhysicsOutput: () => packet(),
    drillHole: (localPosArr, localNormalArr, diamMm = 10, depthMm = 24) => {
      const ws = getWorldState ? getWorldState() : null;
      const n = { x: localNormalArr[0], y: localNormalArr[1], z: localNormalArr[2] };
      const len = Math.hypot(n.x, n.y, n.z) || 1;
      n.x /= len; n.y /= len; n.z /= len;
      return evaluateDrillCandidate(
        { x: localPosArr[0], y: localPosArr[1], z: localPosArr[2] },
        n, diamMm, depthMm,
        ws?.blockMeta ?? null, ws?.drilledHoles ?? [],
        BLOCK_PHYSICS_PARAMS.phase1.drill);
    },
    // --- Merged from the retired bridge (Part 3) ---
    COORDINATE_STANDARD,
    METAL_MATERIALS,
    loadEngineConfig: (cfgJson) => {
      const parsed = parseRealEngineConfigJson(cfgJson, getConfig());
      if (syncForm) syncForm(parsed);
      rebuild(parsed);
      return structuredClone(getBuildState().hardpoints);
    },
    getFoundationHardpoints: () => structuredClone(getBuildState().hardpoints),
    getMassAndInertia: () => structuredClone(getBuildState().massReport),
    // --- Socket links (Part 3) ---
    createLink: (spec) => {
      const ws = getWorldState ? getWorldState() : null;
      const res = createSocketLink({
        ...spec,
        fromPos: spec.fromPos ?? seatPos(spec.fromSocket),
        toPos: spec.toPos ?? seatPos(spec.toSocket),
        params: BLOCK_PHYSICS_PARAMS.phase1.teeth
      });
      if (!res.ok || !ws) return res;
      const stored = addLink(ws, res.link);
      redrawLinks();
      return { ok: true, link: stored };
    },
    deleteLink: (id) => {
      const ws = getWorldState ? getWorldState() : null;
      if (!ws) return null;
      const removed = removeLink(ws, id);
      if (removed) redrawLinks();
      return removed;
    },
    listLinks: () => {
      const ws = getWorldState ? getWorldState() : null;
      return ws ? listSocketLinks(ws) : [];
    },
    resolveChain: (fromId, toId) => {
      const ws = getWorldState ? getWorldState() : null;
      return ws ? resolveChainLinks(ws, fromId, toId)
        : { ok: false, ratio: null, direction: null, hops: 0, path: [], reason: "no registry" };
    }
  });
  if (typeof window !== "undefined") {
    window.HMFoundationEnv = env;
    window.addEventListener("message", (ev) => {
      if (ev.data?.type === "HM_LOAD_CONFIG" && ev.data.payload) env.loadConfig(ev.data.payload);
      else if (ev.data?.type === "HM_ENGINE_CONFIG" && ev.data.payload) env.loadEngineConfig(ev.data.payload);
      else if (ev.data?.type === "HM_PHYSICS_INPUT" && ev.data.payload) {
        const out = env.pushPhysicsInput(ev.data.payload);
        ev.source?.postMessage?.({ type: "HM_PHYSICS_OUTPUT", payload: out }, "*");
      }
    });
  }
  return env;
}
