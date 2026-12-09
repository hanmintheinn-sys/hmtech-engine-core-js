// src/three/tilt.js — Apply the mount-tilt test angle to the 3D block.
// Rotates blockRoot about the mount axis (the line between the 2 fitted
// mount pads) by the user's test angle. The angle is a TEST INPUT, not a
// computed value — the static moment/heavy side come from
// src/physics/mount-tilt.js; the angle itself is never claimed.

import { appState } from "../state.js";
import { tiltTransform } from "../physics/mount-tilt.js";

export function applyMountTilt(angleDeg) {
  const root = appState.blockRoot;
  const mounts = appState.buildState?.mounts;
  if (!root || !mounts || mounts.length < 2) {
    if (root) { root.rotation.z = 0; root.position.set(0, 0, 0); }
    return;
  }
  const t = tiltTransform(angleDeg, mounts[0].pos);
  root.rotation.z = t.rotZ_rad;
  root.position.set(t.posX, t.posY, 0);
  appState.tilt.angleDeg = angleDeg;
}
