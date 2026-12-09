// src/three/scene.js — renderer / scene / camera / lights / viewport (basis §3, verbatim).
// Creates the WebGL renderer, scene, camera, OrbitControls, RoomEnvironment
// IBL, lights, grid/axes helpers, blockRoot and caliperGroup, and publishes
// them on appState. The host element is #viewportHost.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { el } from "../utils.js";
import { appState } from "../state.js";

export function createViewport() {
const host = el("viewportHost");
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(host.clientWidth || 640, host.clientHeight || 480);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.localClippingEnabled = true;
host.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x06090f);

const camera = new THREE.PerspectiveCamera(42, (host.clientWidth || 640) / (host.clientHeight || 480), 0.5, 14000);
camera.position.set(420, 320, 480);

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.dampingFactor = 0.07;
orbit.target.set(0, 100, 0);
orbit.update();

let envRT = null, iblEnabled = true;
try {
  const pmrem = new THREE.PMREMGenerator(renderer);
  envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  pmrem.dispose();
} catch { iblEnabled = false; }

scene.add(new THREE.HemisphereLight(0xe0f2fe, 0x0f172a, 0.85));
const keyLight = new THREE.DirectionalLight(0xffffff, 1.55); keyLight.position.set(420, 560, 480); scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85); rimLight.position.set(-420, 260, -360); scene.add(rimLight);
const fillLight = new THREE.DirectionalLight(0xf59e0b, 0.35); fillLight.position.set(180, -280, -220); scene.add(fillLight);

scene.add(new THREE.GridHelper(700, 28, 0x264b6b, 0x131d2b));
const axesHelper = new THREE.AxesHelper(140); axesHelper.position.y = 0.3; scene.add(axesHelper);

const blockRoot = new THREE.Group();
blockRoot.name = "HM_ENGINE_BLOCK_FOUNDATION";
scene.add(blockRoot);

const caliperGroup = new THREE.Group();
scene.add(caliperGroup);

  appState.renderer = renderer;
  appState.scene = scene;
  appState.camera = camera;
  appState.orbit = orbit;
  appState.blockRoot = blockRoot;
  appState.caliperGroup = caliperGroup;
  appState.envRT = envRT;
  appState.iblEnabled = iblEnabled;
  return appState;
}
