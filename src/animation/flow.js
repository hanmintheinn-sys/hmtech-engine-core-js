// src/animation/flow.js — basis-driven animation (flow particles, thermal colour, vibration).
// Extracted VERBATIM from HMBlockPhysicsCore._drive3DAnimation (basis §5):
// oil/water flow particles, jacket thermal colour, liner heatmap, thermal
// expansion exaggeration, firing micro-vibration. Driven ONLY by block-core
// output + input (main.js calls it after every step). No crank kinematics
// here — that is the greenfield kinematics shell (src/animation/kinematics.js).
// Fitted factors are marked EST; values unchanged.

import * as THREE from "three";
import { clamp } from "../utils.js";
import { appState } from "../state.js";

export function drive3DAnimation({ dt, time, output, input }) {
  const fs = output.fluid_state;
  const ts = output.thermal_state;
  if (!fs || !ts) return;

  // 1. Animate 3D Oil Pipe Flow Particles proportional to Oil Flow L/min
  const oilSpeed = clamp(fs.oil_flow_Lmin / 24.0 /* EST */, 0.05, 2.8);
  const oilHotNorm = clamp((input.oil_temp_C - 40) / 100, 0, 1);
  const oilCol = new THREE.Color().setHSL(0.11 - oilHotNorm * 0.05, 0.95, 0.54);
  for (const s of appState.buildState.oilStreams) {
    s.pMat.color.copy(oilCol);
    s.pMat.size = appState.uiState.flowParticleSize;
    const attr = s.points.geometry.attributes.position;
    for (let i = 0; i < s.phases.length; i++) {
      s.phases[i] = (s.phases[i] + dt * 0.42 /* EST */ * oilSpeed) % 1.0;
      const pt = s.curve.getPoint(s.phases[i]);
      attr.setXYZ(i, pt.x, pt.y, pt.z);
    }
    attr.needsUpdate = true;
  }

  // 2. Animate 3D Coolant Water Pipe Flow Particles + Thermal Color Shift (Cyan -> Warm Orange/Red)
  const watSpeed = clamp(fs.coolant_flow_Lmin / 55.0 /* EST */, 0.05, 2.8);
  const coolNorm = clamp((fs.coolant_outlet_C - 60) / 55, 0, 1);
  const watCol = new THREE.Color().lerpColors(new THREE.Color(0x38bdf8), new THREE.Color(0xf97316), coolNorm);
  for (const s of appState.buildState.waterStreams) {
    s.tubeMat.color.copy(watCol);
    s.pMat.color.copy(watCol);
    s.pMat.size = appState.uiState.flowParticleSize;
    const attr = s.points.geometry.attributes.position;
    for (let i = 0; i < s.phases.length; i++) {
      s.phases[i] = (s.phases[i] + dt * 0.36 /* EST */ * watSpeed) % 1.0;
      const pt = s.curve.getPoint(s.phases[i]);
      attr.setXYZ(i, pt.x, pt.y, pt.z);
    }
    attr.needsUpdate = true;
  }
  for (const jm of appState.buildState.jacketMeshes) {
    jm.material.color.copy(watCol);
    jm.material.emissive.copy(watCol);
  }

  // 3. Optional Thermal Heatmap Overlay on Liners & Deck
  const heatNorm = clamp((ts.liner_temp_C - 75) / 150, 0, 1);
  const heatCol = new THREE.Color().setHSL(0.58 - heatNorm * 0.56, 0.88, 0.50);
  for (const lm of appState.buildState.linerMeshes) {
    if (appState.uiState.heatmap) {
      lm.material.color.copy(heatCol);
      lm.material.emissive.copy(heatCol);
      lm.material.emissiveIntensity = 0.32;
    } else {
      lm.material.color.set("#cbd5e1");
      lm.material.emissive.set(0x000000);
      lm.material.emissiveIntensity = 0;
    }
  }

  // 4. Visual Thermal Expansion Exaggeration & Subtle Firing Micro-Vibration
  const exagg = Number(input.thermal_exagg) || 0;
  const scaleExp = 1.0 + (ts.bore_expansion_um * 1e-6) * exagg * 2.5 /* EST */;
  appState.blockRoot.scale.setScalar(scaleExp);

  if (input.vibration_on && input.rpm > 100 && !appState.uiState.caliper) {
    const freq = (input.rpm / 60) * (appState.activeConfig.cylCount * 0.5) * 0.25 /* EST */;
    const amp = clamp((input.combustion_peak_bar / 200) * 0.38, 0.05, 0.5);
    appState.blockRoot.position.z = Math.sin(time * freq * 12) * amp;
    appState.blockRoot.position.y = Math.cos(time * freq * 24) * amp * 0.45;
  } else {
    appState.blockRoot.position.set(0, 0, 0);
  }
}
