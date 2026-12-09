// src/three/cutaway.js — section cutaway planes X/Y/Z (basis §6, verbatim).
// initCutaway() builds the cutaway HUD and wires its controls. Called once
// by main.js at boot.

import * as THREE from "three";
import { el } from "../utils.js";
import { appState } from "../state.js";

export function initCutaway() {
const cutState = { open: false, x: { on: false, pos: 0, s: -1 }, y: { on: false, pos: 160, s: -1 }, z: { on: false, pos: 0, s: -1 } };
const cPlanes = { x: new THREE.Plane(), y: new THREE.Plane(), z: new THREE.Plane() };
function updateCutPlanes() {
  const act = [];
  if (cutState.x.on) { cPlanes.x.set(new THREE.Vector3(cutState.x.s, 0, 0), -cutState.x.s * cutState.x.pos); act.push(cPlanes.x); }
  if (cutState.y.on) { cPlanes.y.set(new THREE.Vector3(0, cutState.y.s, 0), -cutState.y.s * cutState.y.pos); act.push(cPlanes.y); }
  if (cutState.z.on) { cPlanes.z.set(new THREE.Vector3(0, 0, cutState.z.s), -cutState.z.s * cutState.z.pos); act.push(cPlanes.z); }
  appState.renderer.clippingPlanes = act;
  appState.blockRoot.traverse(c => {
    if (c.isMesh && !c.userData.__edge && c.material) {
      (Array.isArray(c.material) ? c.material : [c.material]).forEach(m => { m.side = act.length ? THREE.DoubleSide : THREE.FrontSide; });
    }
  });
}
el("cutawayHud").innerHTML = `
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;padding-bottom:4px;border-bottom:1px solid var(--border);">
    <strong style="color:var(--cyan);font-size:11px;">✂ SECTION CUTAWAY (mm)</strong>
    <button class="btn btn-sm" id="btnCloseCut" style="padding:1px 6px;">✕</button>
  </div>
  ${["x", "y", "z"].map(ax => `
    <div style="margin-bottom:7px;">
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:10px;">
        <label style="display:flex;align-items:center;gap:5px;cursor:pointer;">
          <input type="checkbox" id="cEn_${ax}" />
          <span class="mono" style="color:${ax === "x" ? "#f87171" : (ax === "y" ? "#4ade80" : "#60a5fa")};font-weight:700;">${ax.toUpperCase()} Plane</span>
        </label>
        <div style="display:flex;align-items:center;gap:4px;">
          <span class="mono" id="cVal_${ax}">${cutState[ax].pos}mm</span>
          <button class="btn btn-sm" id="cFlip_${ax}" style="padding:1px 5px;font-size:9px;">⇄</button>
        </div>
      </div>
      <input type="range" id="cRng_${ax}" min="-420" max="420" step="2" value="${cutState[ax].pos}" />
    </div>
  `).join("")}
  <button class="btn btn-sm btn-danger btn-full" id="btnCutReset">Reset Planes</button>
`;
["x", "y", "z"].forEach(ax => {
  el(`cEn_${ax}`).addEventListener("change", e => { cutState[ax].on = e.target.checked; updateCutPlanes(); });
  el(`cRng_${ax}`).addEventListener("input", e => {
    cutState[ax].pos = Number(e.target.value); el(`cVal_${ax}`).textContent = `${cutState[ax].pos}mm`;
    if (!cutState[ax].on) { cutState[ax].on = true; el(`cEn_${ax}`).checked = true; }
    updateCutPlanes();
  });
  el(`cFlip_${ax}`).addEventListener("click", () => { cutState[ax].s *= -1; updateCutPlanes(); });
});
el("btnCutReset").addEventListener("click", () => { ["x","y","z"].forEach(ax => { cutState[ax].on = false; el(`cEn_${ax}`).checked = false; }); updateCutPlanes(); });
el("btnCutawayToggle").addEventListener("click", () => { cutState.open = !cutState.open; el("cutawayHud").style.display = cutState.open ? "block" : "none"; el("btnCutawayToggle").classList.toggle("active", cutState.open); });
el("btnCloseCut").addEventListener("click", () => { cutState.open = false; el("cutawayHud").style.display = "none"; el("btnCutawayToggle").classList.remove("active"); });

}
