// src/geometry/flow-stream.js — flow-stream tube + particles (basis §4, verbatim).
// addFlowStream builds the visible pipe tube + moving particle Points for one
// oil/water stream. It reads appState.buildState.layers.flow (published by
// the builder before section 4C) and the particle size from appState.uiState.

import * as THREE from "three";
import { appState } from "../state.js";

export function addFlowStream(targetArr, parentGroup, pts, radius, colorHex, particleCount, medium, name) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const tubeMat = new THREE.MeshStandardMaterial({
    color: colorHex, emissive: colorHex, emissiveIntensity: 0.25,
    transparent: true, opacity: medium === "oil" ? 0.34 : 0.26,
    roughness: 0.25, metalness: 0.1, depthWrite: false
  });
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(14, pts.length * 8), radius, 10, false), tubeMat);
  tube.name = `Pipe_${name}`;
  parentGroup.add(tube);

  const positions = new Float32Array(particleCount * 3);
  const phases = new Float32Array(particleCount);
  for (let i = 0; i < particleCount; i++) {
    phases[i] = i / particleCount;
    const p = curve.getPoint(phases[i]);
    positions[i * 3] = p.x; positions[i * 3 + 1] = p.y; positions[i * 3 + 2] = p.z;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const pMat = new THREE.PointsMaterial({
    color: colorHex, size: appState.uiState.flowParticleSize,
    transparent: true, opacity: 0.95, depthWrite: false
  });
  const points = new THREE.Points(pGeo, pMat);
  points.name = `FlowPts_${name}`;
  appState.buildState.layers.flow.add(points);

  targetArr.push({ name, medium, curve, tube, tubeMat, points, pMat, phases });
}

