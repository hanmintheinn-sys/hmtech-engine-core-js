// src/builder/oil-cooler.js — OIL COOLER SOCKET LOCATION (Part 4).
// The oil cooler is a pipe-kind socket placed at a chosen seat on the
// block's main oil gallery. Seats are DERIVED from the built
// blockMeta's oil gallery endpoints (oilPipesMeta[0]: the main gallery
// front plug and rear plug) — no invented location:
//   oil_cooler_front — the gallery front end (frontX side)
//   oil_cooler_rear  — the gallery rear end (rearX side)
// The socket is wired to the SI layer (pipe: pressure_Pa /
// mass_flow_kg_s / temperature_K) and stays UNDRIVEN (all null) until
// it is fed from a live block-core output — never fake values. Feeding
// plugs the REAL oil values (front pressure, oil flow, oil temp,
// converted at the toSI boundary, same as the oil_gallery socket in
// src/physics/sockets.js).

import * as THREE from "three";
import { createSocket, plug, toSI } from "../physics/sockets.js";

export function oilCoolerSeats(blockMeta) {
  const gallery = blockMeta?.oilPipesMeta?.[0];
  if (!gallery) return [];
  // Gallery a is the front end (frontX side), b the rear end.
  const front = gallery.a.x >= gallery.b.x ? gallery.a : gallery.b;
  const rear = gallery.a.x >= gallery.b.x ? gallery.b : gallery.a;
  return [
    { id: "oil_cooler_front", pos: { x: front.x, y: front.y, z: front.z } },
    { id: "oil_cooler_rear", pos: { x: rear.x, y: rear.y, z: rear.z } }
  ];
}

// The cooler socket: a pipe socket, quantities null (undriven) until fed.
export function createOilCoolerSocket(seatId) {
  return createSocket("pipe", seatId);
}

// Feed the cooler socket from a live block-core output + input (the
// same real values the oil_gallery socket carries). Without an output
// the socket stays undriven — this function is a no-op then, never a
// source of invented values.
export function feedOilCoolerSocket(socket, output, input, oilDensity_kg_m3) {
  const fs = output?.fluid_state;
  if (!fs || !input) return socket;
  plug(socket, output.engine_name || "block", {
    pressure_Pa: toSI.barToPa(fs.oil_pressure_front_bar),
    mass_flow_kg_s: toSI.volFlowToMassFlow(toSI.lMinToM3s(fs.oil_flow_Lmin), oilDensity_kg_m3),
    temperature_K: toSI.cToK(input.oil_temp_C)
  });
  return socket;
}

// The cooler mesh (THREE): a box at the seat, sized from parameters.js
// phase1.builder.oil_cooler_size_mm (EST).
export function createOilCoolerMesh(seat, params) {
  const s = params.oil_cooler_size_mm;
  const geo = new THREE.BoxGeometry(s.x, s.y, s.z);
  const mat = new THREE.MeshStandardMaterial({ color: "#0ea5e9", metalness: 0.7, roughness: 0.35 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = `OilCooler_${seat.id.replace("oil_cooler_", "")}`;
  mesh.position.set(seat.pos.x, seat.pos.y, seat.pos.z);
  mesh.userData.isPartRoot = true;
  mesh.userData.partKind = "oilcooler";
  mesh.userData.socketId = seat.id;
  return mesh;
}
