// src/physics/sockets.js — PART SOCKETS: the boundary between parts
// (Han, 2026-12-09, binding rules):
//   "Boundary တွေထား။ socket တွေနဲ့လုပ်။ parts တိုင်းက physics ရှိတယ်
//    global ဖြစ်ရမယ်" — Put boundaries. Do it with sockets. Every part
//    has physics, and it must be GLOBAL.
//   "ဆက်သွယ်ရင်လည်း units တွေနဲ့မသွားရဘူး။ physics အတိုင်းသွားရမယ်" —
//    When parts communicate, do NOT go with units. Go by PHYSICS.
//
// WHAT A SOCKET IS (Twin socket ontology, hm-1cyl/sockets.json v1.0 —
// the JS kinds mirror the Twin's five connection media exactly):
// a socket is a connection MEDIUM, not a part. Ratio lives ON THE LINK,
// never in the socket; diameters/lengths are per-link call args from the
// owning part, never stored leaves. A part PLUGS into a socket; swapping
// the part must NOT change the socket interface (same kind, same SI
// quantities) — Twin rule, Han 2026-11-29.
//
// GLOBAL PHYSICS: there is ONE physics system, shared by every part —
// SI quantities under one set of laws (the cores + the world). A part
// never carries its own unit system. Part physics receives SI and returns
// SI. Display units (bar, °C, L/min, mm, rpm, kN, kW) exist ONLY at the
// UI/presentation edge and at the block core's basis-verbatim I/O; they
// NEVER cross a socket. The toSI converters below are the single place
// display units become physics.
//
// Twin interface values (NOT invented — from sockets.json v1.0):
//   belt efficiency 0.98 DESIGN, gear mesh efficiency 0.99 DESIGN,
//   wire rho 1.68e-8 Ω·m REFERENCE (copper at 20 °C),
//   pipe roughness GAP (null), chain wear/tensioner/guide GAP (null).

export const SOCKET_INTERFACE_RULE =
  "A part swap must not change the socket interface (same kind, same SI quantities).";
export const PART_PHYSICS_RULE =
  "Every part has physics, and it is GLOBAL: one SI physics system shared by all parts. No part carries its own units.";

// Socket kinds — the Twin's five connection media. `quantities` is the
// fixed SI interface of the kind; `interface` carries the Twin's own
// socket values with their grades.
export const SOCKET_KINDS = Object.freeze({
  gear: Object.freeze({
    quantities: Object.freeze(["torque_Nm", "angle_rad", "speed_rad_s"]),
    si: Object.freeze({ torque_Nm: "N·m", angle_rad: "rad", speed_rad_s: "rad/s" }),
    interface: Object.freeze({ mesh_efficiency: 0.99 }), // DESIGN (Twin)
    note: "Gear mesh. Backlash GAP (Twin P-NS-27)."
  }),
  belt: Object.freeze({
    quantities: Object.freeze(["torque_Nm", "speed_rad_s"]),
    si: Object.freeze({ torque_Nm: "N·m", speed_rad_s: "rad/s" }),
    interface: Object.freeze({ efficiency: 0.98 }), // DESIGN (Twin)
    note: "Belt drive. Stretch/slip/wear GAP (Twin P-NS-25)."
  }),
  chain: Object.freeze({
    quantities: Object.freeze(["torque_Nm", "speed_rad_s"]),
    si: Object.freeze({ torque_Nm: "N·m", speed_rad_s: "rad/s" }),
    interface: Object.freeze({ wear_elongation_pct: null, tensioner_take_up_mm: null, guide_wear_mm: null }), // GAP (Twin P-NS-26)
    note: "Chain drive. Wear/tensioner/guide GAP."
  }),
  pipe: Object.freeze({
    quantities: Object.freeze(["pressure_Pa", "mass_flow_kg_s", "temperature_K"]),
    si: Object.freeze({ pressure_Pa: "Pa", mass_flow_kg_s: "kg/s", temperature_K: "K" }),
    interface: Object.freeze({ roughness_m: null }), // GAP (Twin P-NS-28)
    note: "Fluid pipe. Diameter/length are per-link call args, never stored here."
  }),
  wire: Object.freeze({
    quantities: Object.freeze(["voltage_V", "current_A", "resistance_Ohm"]),
    si: Object.freeze({ voltage_V: "V", current_A: "A", resistance_Ohm: "Ω" }),
    interface: Object.freeze({ rho_Ohm_m: 1.68e-8 }), // REFERENCE, copper at 20 °C (Twin)
    note: "Electric wire. Length/area are per-link call args, never stored here."
  })
});

// --- The single display-units -> physics boundary (global maths only) ---
export const toSI = Object.freeze({
  barToPa: (bar) => bar * 1e5,
  mpaToPa: (mpa) => mpa * 1e6,
  cToK: (c) => c + 273.15,
  lMinToM3s: (lMin) => (lMin / 1000) / 60,
  mmToM: (mm) => mm * 0.001,
  umToM: (um) => um * 1e-6,
  kNToN: (kn) => kn * 1000,
  kWToW: (kw) => kw * 1000,
  rpmToRadS: (rpm) => (rpm * 2 * Math.PI) / 60,
  // Volume flow (m³/s) to mass flow (kg/s) at a fluid density (kg/m³).
  volFlowToMassFlow: (m3s, density_kg_m3) => m3s * density_kg_m3
});

// A socket: a named connection point of one kind. Quantities start null
// (undriven) until a part plugs in and drives them — in SI only.
export function createSocket(kind, id) {
  const def = SOCKET_KINDS[kind];
  if (!def) throw new Error(`Unknown socket kind: ${kind}`);
  const quantities = {};
  for (const q of def.quantities) quantities[q] = null;
  return { id, kind, quantities, part: null, note: def.note };
}

// Plug a part into a socket. `values` must provide EXACTLY the kind's
// quantities, all finite numbers or null (GAP). A different part plugged
// later replaces the driver — the interface (kind + quantity names) does
// not change. That is the swap rule.
export function plug(socket, partId, values) {
  const def = SOCKET_KINDS[socket.kind];
  const keys = Object.keys(values || {});
  for (const q of def.quantities) {
    if (!(q in values)) throw new Error(`Socket ${socket.id} (${socket.kind}): part ${partId} is missing quantity ${q}`);
    const v = values[q];
    if (v !== null && (typeof v !== "number" || !Number.isFinite(v))) {
      throw new Error(`Socket ${socket.id} (${socket.kind}): quantity ${q} must be a finite SI number or null, got ${v}`);
    }
  }
  for (const k of keys) {
    if (!def.quantities.includes(k)) throw new Error(`Socket ${socket.id} (${socket.kind}): part ${partId} offers unknown quantity ${k} — the interface does not take it`);
  }
  socket.quantities = { ...values };
  socket.part = partId;
  return socket;
}

// Connect two sockets of the SAME kind. The link carries the kind's SI
// quantities from one part to the other. Different kinds never connect.
export function connect(socketA, socketB) {
  if (socketA.kind !== socketB.kind) {
    throw new Error(`Cannot connect ${socketA.kind} socket ${socketA.id} to ${socketB.kind} socket ${socketB.id} — kinds must match`);
  }
  return Object.freeze({
    kind: socketA.kind,
    from: socketA.id,
    to: socketB.id,
    quantities: [...SOCKET_KINDS[socketA.kind].quantities]
  });
}

// --- The block as the first part: its sockets, from REAL core output ---
// Values come only from the core's actual output packet + input packet,
// converted to SI at this boundary. Nothing is invented. NOTE: the output
// packet carries display-rounded values (oil flow 21.3 not 21.2888 L/min),
// so socket values inherit that display rounding (≤0.05%) — a raw-precision
// socket channel awaits a raw core output; the quantities crossing are
// still SI physics, never display units.
//   oil_gallery (pipe): pressure + mass flow + temperature — all driven.
//   coolant_jacket (pipe): pressure (from the core's coolant_press_bar
//     echo) + mass flow + temperature driven. Temperature is the coolant
//     inlet temp (coolant outlet is DELETED in Phase 1 — no outlet temp
//     exists to report).
//   cylinder_drive (gear): EMPTY — no torque exists until the engine core
//     lands (STUB). The socket is declared so the boundary is visible.
import { OIL_DENSITY_KG_M3, COOLANT_DENSITY_KG_L } from "../environment/fluids.js";

export function blockSocketsFromOutput(output, input) {
  const fs = output.fluid_state;
  const oil = createSocket("pipe", "oil_gallery");
  plug(oil, output.engine_name || "block", {
    pressure_Pa: toSI.barToPa(fs.oil_pressure_front_bar),
    mass_flow_kg_s: toSI.volFlowToMassFlow(toSI.lMinToM3s(fs.oil_flow_Lmin), OIL_DENSITY_KG_M3),
    temperature_K: toSI.cToK(input.oil_temp_C)
  });
  const coolant = createSocket("pipe", "coolant_jacket");
  plug(coolant, output.engine_name || "block", {
    pressure_Pa: toSI.barToPa(fs.coolant_press_bar),
    mass_flow_kg_s: toSI.volFlowToMassFlow(toSI.lMinToM3s(fs.coolant_flow_Lmin), COOLANT_DENSITY_KG_L * 1000),
    temperature_K: toSI.cToK(input.coolant_temp_C)
  });
  const drive = createSocket("gear", "cylinder_drive");
  // No plug(): torque/angle/speed await the engine core. Socket declared, undriven.
  return Object.freeze({ oil_gallery: oil, coolant_jacket: coolant, cylinder_drive: drive });
}
