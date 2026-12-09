// src/physics/socket-links.js — SOCKET-TO-SOCKET LINK LAYER (Part 3).
// Pure: no DOM, no THREE, no parameters of its own (the teeth solver's
// params arrive per call from the app). A link joins two geometric seats
// (bore_1, cap_1, mount_L, ...) with ONE drive kind (gear | chain |
// belt) and its tooth counts; the link stores the kind, the two ends,
// the resolved ratio/direction/mesh check, and the kind's SI quantities
// (undriven — null — until a part drives them; same-kind only is the SI
// layer's rule, src/physics/sockets.js connect(), which throws when two
// sockets of different kinds are joined).
//
// Registry: the world-state registry (state.links / state.linkSeq —
// createWorldState). IDs are L_001, L_002, ... in creation order.
// A link that fails validation stores NOTHING.
//
// D7 option (a) — geometric seats wired to the SI socket layer:
//   bore seat  -> pipe (fluid seat: oil / coolant pass the bore)
//   cap/mount  -> gear (mechanical seat: the drive path)
// The gear sockets are deliberately NOT plugged with fake torque —
// torque/angle/speed stay null until the engine core lands (same rule
// as the cylinder_drive socket in sockets.js). The kind IS the wiring;
// seatSocketsFromMeta() below is that mapping, used by the Connect UI
// to label each seat with its SI kind.

import { resolveTeeth } from "./teeth-solver.js";
import { SOCKET_KINDS, createSocket } from "./sockets.js";

// Create (but do not store) a link. Returns { ok, link, reason }.
// link: { id: null, fromSocket, toSocket, kind, teethFrom, teethTo,
//   ratio, direction, meshOk, centerDistance_mm, quantities } — the id
//   is assigned by addLink. positions are plain {x,y,z} (or Vector3);
//   without them centerDistance_mm is null and meshOk is null.
export function createLink({ fromSocket, toSocket, kind, teethFrom, teethTo, fromPos, toPos, params }) {
  const solved = resolveTeeth({ kind, teethFrom, teethTo, fromSocket, toSocket, fromPos, toPos, params });
  if (!solved.ok) return { ok: false, link: null, reason: solved.reason };
  const quantities = {};
  for (const q of SOCKET_KINDS[kind].quantities) quantities[q] = null;
  return {
    ok: true,
    link: {
      id: null,
      fromSocket, toSocket, kind, teethFrom, teethTo,
      ratio: solved.ratio,
      direction: solved.direction,
      meshOk: solved.meshOk,
      centerDistance_mm: solved.centerDistance_mm,
      quantities
    },
    reason: "OK"
  };
}

// Store a created link in the registry, assigning its L_### id.
export function addLink(state, link) {
  link.id = `L_${String(state.linkSeq++).padStart(3, "0")}`;
  state.links.push(link);
  return link;
}

export function getLink(state, id) {
  return state.links.find((l) => l.id === id) ?? null;
}

// Delete a link by id. Returns the removed link, or null when unknown.
export function removeLink(state, id) {
  const i = state.links.findIndex((l) => l.id === id);
  if (i < 0) return null;
  return state.links.splice(i, 1)[0];
}

export function listLinks(state) {
  return [...state.links];
}

export function linksAtSocket(state, socketId) {
  return state.links.filter((l) => l.fromSocket === socketId || l.toSocket === socketId);
}

// Resolve a chain end to end (BFS, cycle-safe). Each hop contributes its
// ratio (inverted when traversed backwards) and flips the direction when
// the hop is a gear. Returns { ok, ratio, direction, hops, path, reason }.
// A cyclic registry terminates: visited nodes are never re-expanded, so
// A->B->C->A resolves A->C in 2 hops and reports no chain to an
// unreachable target instead of looping.
export function resolveChainLinks(state, fromId, toId) {
  if (fromId === toId) {
    return { ok: false, ratio: null, direction: null, hops: 0, path: [], reason: `same socket ${fromId}` };
  }
  // Adjacency: for each link, both traversal directions.
  const adj = new Map();
  const hop = (link, from, to, ratio) => ({ link, from, to, ratio, flips: link.kind === "gear" });
  for (const link of state.links) {
    if (!adj.has(link.fromSocket)) adj.set(link.fromSocket, []);
    if (!adj.has(link.toSocket)) adj.set(link.toSocket, []);
    adj.get(link.fromSocket).push(hop(link, link.fromSocket, link.toSocket, link.ratio));
    adj.get(link.toSocket).push(hop(link, link.toSocket, link.fromSocket, 1 / link.ratio));
  }
  // BFS: node -> { ratio, flips, hops, path }. Shortest hop count wins.
  const seen = new Map([[fromId, { ratio: 1, flips: 0, hops: 0, path: [fromId] }]]);
  const queue = [fromId];
  while (queue.length) {
    const cur = queue.shift();
    const curState = seen.get(cur);
    for (const h of adj.get(cur) ?? []) {
      if (seen.has(h.to)) continue; // visited: a cycle edge, never re-expanded
      seen.set(h.to, {
        ratio: curState.ratio * h.ratio,
        flips: curState.flips + (h.flips ? 1 : 0),
        hops: curState.hops + 1,
        path: [...curState.path, h.to]
      });
      if (h.to === toId) {
        const end = seen.get(toId);
        return {
          ok: true, ratio: end.ratio,
          direction: end.flips % 2 === 0 ? "same" : "opposite",
          hops: end.hops, path: end.path, reason: "OK"
        };
      }
      queue.push(h.to);
    }
  }
  return { ok: false, ratio: null, direction: null, hops: 0, path: [], reason: `no chain ${fromId} -> ${toId}` };
}

// D7 option (a): the geometric seats of a built block, wired to SI
// sockets by kind. Gear seats are declared, never plugged (undriven
// until the engine core lands); the bore pipe seat is likewise
// unplugged — no value is invented for any seat.
export function seatSocketsFromMeta(blockMeta) {
  const out = {};
  for (const b of blockMeta?.boreSockets ?? []) out[b.id] = createSocket("pipe", b.id);
  for (const c of blockMeta?.capSockets ?? []) out[c.id] = createSocket("gear", c.id);
  for (const m of blockMeta?.mountSockets ?? []) out[m.id] = createSocket("gear", m.id);
  return out;
}
