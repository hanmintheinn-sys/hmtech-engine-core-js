// src/physics/output-packet.js — buildOutputPacket + bridge shape (Part 2).
// Pure port of the Phase 1 buildOutputPacket
// (hm_block_foundation_phase1_0_ohkp.html lines 2351-2378): the packet
// an external caller (HMFoundationEnv, Sockets JSON export) reads. No
// THREE, no DOM, no parameters: every value comes from the core's last
// output, the world, the live mount state and the registry passed in.
// One additive Part 2 section: `mounts` (the Phase 1 packet has no mount
// readout; the live mount step needs one in the packet).
//
// Shape:
//   phase, environment {gravity_ms2, atm_kPa, ambient_C, air_density_kg_m3},
//   block_pose_mm {pos, rot_deg} | null, structural {alloy, hoop, web, SF,
//   damage_pct, status, crashed}, fluids {oil front/rear/flow, coolant
//   flow/leak}, mounts {type, fL_N, fR_N, deflection_mm, bolted},
//   drilled_holes [...], bodies [...]

const RAD2DEG = 180 / Math.PI;

function vec3ToArray(v) {
  if (!v) return null;
  if (typeof v.toArray === "function") return v.toArray();
  return [v.x, v.y, v.z];
}

// Build the packet. output: HMBlockPhysicsCore.getLastOutput();
// world: createWorld() object; mountState: the live mount state
// (main.js buildMountState shape) or null; worldState: the registry
// (src/physics/world-state.js) or null; alloyCode: e.g. "GG25".
export function buildOutputPacket({ output, world, mountState = null, worldState = null, alloyCode = null }) {
  const ss = output.structural_state ?? {};
  const fs = output.fluid_state ?? {};
  const ms = output.mount_state ?? {};
  const body = mountState?.body ?? null;
  return {
    phase: "FOUNDATION_PHASE_1",
    environment: {
      gravity_ms2: world.gravity_m_s2,
      atm_kPa: world.ambient_kPa,
      ambient_C: world.ambient_C,
      air_density_kg_m3: Number((output.air_density_kg_m3 ?? world.air_density_kg_m3 ?? 0).toFixed(4))
    },
    block_pose_mm: body ? {
      pos: [body.position.x, body.position.y, body.position.z].map((v) => Number(v.toFixed(2))),
      rot_deg: [body.rotation.x * RAD2DEG, body.rotation.y * RAD2DEG, body.rotation.z * RAD2DEG].map((v) => Number(v.toFixed(2)))
    } : null,
    structural: {
      alloy: alloyCode,
      hoop_stress_MPa: ss.hoop_stress_MPa ?? null,
      web_stress_MPa: ss.web_stress_MPa ?? null,
      safety_factor: ss.safety_factor ?? null,
      damage_pct: ss.damage_pct ?? null,
      status: ss.status ?? null,
      crashed: ss.crashed ?? false
    },
    fluids: {
      oil_front_bar: fs.oil_pressure_front_bar ?? null,
      oil_rear_bar: fs.oil_pressure_rear_bar ?? null,
      oil_flow_Lmin: fs.oil_flow_Lmin ?? null,
      coolant_flow_Lmin: fs.coolant_flow_Lmin ?? null,
      coolant_leak_Lmin: fs.coolant_leak_Lmin ?? null
    },
    mounts: {
      type: ms.mount_type ?? world.mountType ?? null,
      mountFL_N: ms.mountFL_N ?? null,
      mountFR_N: ms.mountFR_N ?? null,
      deflection_mm: ms.deflection_mm ?? null,
      bolted: ms.bolted_mounts ?? (mountState ? mountState.boltedMounts.length : null)
    },
    drilled_holes: (worldState?.drilledHoles ?? []).map((d) => ({
      id: d.id,
      diam_mm: d.diamMm,
      depth_mm: d.depthMm,
      bolted: d.bolted ?? false,
      local_pos_mm: (vec3ToArray(d.localPos) ?? [0, 0, 0]).map((v) => Number(v.toFixed(1)))
    })),
    bodies: worldState ? [...worldState.parts.values()].map((p) => ({
      id: p.id,
      kind: p.kind,
      mass_kg: Number((p.massKg ?? 0).toFixed(2)),
      bolted: p.bolted,
      grounded: p.grounded
    })) : []
  };
}
