import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { Units } from "../core/units_adapter.js";

export function disposeObj(obj) {
  obj.traverse(c => {
    if (c.geometry) c.geometry.dispose();
    if (c.material) Array.isArray(c.material) ? c.material.forEach(m => m.dispose()) : c.material.dispose();
  });
}

/**
 * Lightweight Three.js Studio Viewport Controller.
 * Strictly renders presentation mm space converted from pure SI physics via Units adapter.
 */
export class StudioSceneController {
  constructor(hostEl) {
    this.host = hostEl;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(hostEl.clientWidth || 640, hostEl.clientHeight || 480);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.localClippingEnabled = true;
    this.renderer.domElement.style.touchAction = "none";
    hostEl.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x06090f);
    this.scene.fog = new THREE.FogExp2(0x06090f, 0.00055);

    this.camera = new THREE.PerspectiveCamera(42, (hostEl.clientWidth || 640) / (hostEl.clientHeight || 480), 0.5, 12000);
    this.camera.position.set(320, 290, 390);

    this.orbit = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.07;
    this.orbit.target.set(0, 175, 0);
    this.orbit.update();

    this.envRT = null;
    this.iblEnabled = true;
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      this.scene.environment = this.envRT.texture;
      pmrem.dispose();
    } catch { this.iblEnabled = false; }

    this.scene.add(new THREE.HemisphereLight(0xe0f2fe, 0x0f172a, 0.80));
    const key = new THREE.DirectionalLight(0xffffff, 1.55);
    key.position.set(360, 560, 420);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 50; key.shadow.camera.far = 1600;
    const sc = 460;
    key.shadow.camera.left = -sc; key.shadow.camera.right = sc;
    key.shadow.camera.top = sc; key.shadow.camera.bottom = -sc;
    this.scene.add(key);
    this.scene.add(new THREE.DirectionalLight(0x38bdf8, 0.78).translateX(-380).translateY(260).translateZ(-320));
    this.scene.add(new THREE.DirectionalLight(0xf59e0b, 0.35).translateX(160).translateY(-180).translateZ(-180));

    // Workshop Floor Y = 0
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(2200, 2200),
      new THREE.MeshStandardMaterial({ color: "#0b111a", metalness: 0.15, roughness: 0.85 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    const grid = new THREE.GridHelper(1200, 40, 0x264b6b, 0x131d2b);
    grid.position.y = 0.3;
    this.scene.add(grid);
    const axes = new THREE.AxesHelper(90); axes.position.y = 0.5;
    this.scene.add(axes);

    this.worldRoot = new THREE.Group(); this.worldRoot.name = "HM_World"; this.scene.add(this.worldRoot);
    this.pedestalsGroup = new THREE.Group(); this.scene.add(this.pedestalsGroup);
    this.driveLinksGroup = new THREE.Group(); this.driveLinksGroup.name = "DriveLinks3D"; this.scene.add(this.driveLinksGroup);
    this.caliperGroup = new THREE.Group(); this.scene.add(this.caliperGroup);
    this.previewGroup = new THREE.Group(); this.previewGroup.visible = false; this.scene.add(this.previewGroup);

    this.previewMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(8, 8, 18, 16),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.72, depthTest: false })
    );
    this.previewGroup.add(this.previewMesh);

    // Coolant leak particle FX
    const cnt = 48;
    this.leakPhases = new Float32Array(cnt);
    for (let i = 0; i < cnt; i++) this.leakPhases[i] = i / cnt;
    const lGeo = new THREE.BufferGeometry();
    lGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(cnt * 3), 3));
    this.leakPoints = new THREE.Points(lGeo, new THREE.PointsMaterial({ color: 0x38bdf8, size: 5.2, transparent: true, opacity: 0.92 }));
    this.leakPoints.visible = false;
    this.scene.add(this.leakPoints);

    this.driveAnimNodes = []; // { mesh, omegaKey, dir, ratio }
    this.edgeMat = new THREE.LineBasicMaterial({ color: 0x0a1526, transparent: true, opacity: 0.65 });
    this.edgesOn = false;

    new ResizeObserver(() => {
      const w = hostEl.clientWidth || 300, h = hostEl.clientHeight || 300;
      this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.renderer.setSize(w, h);
    }).observe(hostEl);
  }

  setIBL(enabled) {
    this.iblEnabled = enabled;
    this.scene.environment = enabled && this.envRT ? this.envRT.texture : null;
  }

  setEdges(enabled) {
    this.edgesOn = enabled;
    const rem = [];
    this.worldRoot.traverse(c => { if (c.userData.__edge) rem.push(c); });
    rem.forEach(r => { r.parent?.remove(r); r.geometry?.dispose?.(); });
    if (!enabled) return;
    const ms = [];
    this.worldRoot.traverse(c => { if (c.isMesh && !c.userData.__fx && !c.userData.__edge) ms.push(c); });
    ms.forEach(m => {
      try {
        const ls = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 28), this.edgeMat);
        ls.userData.__edge = true; ls.raycast = () => {}; m.add(ls);
      } catch {}
    });
  }

  rebuildPedestals(ccWidth_m, pedestalH_m) {
    while (this.pedestalsGroup.children.length) {
      const c = this.pedestalsGroup.children[0];
      this.pedestalsGroup.remove(c); disposeObj(c);
    }
    const spanZ = Units.mToMm(ccWidth_m) * 0.5 + 22;
    const h = Math.max(60, Units.mToMm(pedestalH_m));
    const pedMat = new THREE.MeshStandardMaterial({ color: "#1e293b", metalness: 0.72, roughness: 0.45 });
    const topMat = new THREE.MeshStandardMaterial({ color: "#334155", metalness: 0.80, roughness: 0.35 });

    [-1, 1].forEach(side => {
      const g = new THREE.Group();
      g.position.set(0, 0, side * spanZ);
      const base = new THREE.Mesh(new THREE.BoxGeometry(84, 10, 72), topMat); base.position.y = 5; base.receiveShadow = true; g.add(base);
      const col = new THREE.Mesh(new THREE.BoxGeometry(46, h - 18, 38), pedMat); col.position.y = 10 + (h - 18) * 0.5; col.castShadow = true; g.add(col);
      const top = new THREE.Mesh(new THREE.BoxGeometry(66, 8, 52), topMat); top.position.y = h - 4; top.castShadow = true; g.add(top);
      this.pedestalsGroup.add(g);
    });
  }

  /**
   * Build 3D animated pitch-circle / gear-wheel / belt / chain visuals for all Connection Tool Chain links!
   */
  rebuildDriveLinks3D(socketReg, blockMesh) {
    while (this.driveLinksGroup.children.length) {
      const c = this.driveLinksGroup.children[0];
      this.driveLinksGroup.remove(c); disposeObj(c);
    }
    this.driveAnimNodes = [];
    if (!blockMesh) return;

    const makeWheel = (rMm, zTeeth, colHex, label) => {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(rMm, 2.2, 10, Math.max(20, zTeeth)),
        new THREE.MeshStandardMaterial({ color: colHex, emissive: colHex, emissiveIntensity: 0.3, metalness: 0.75, roughness: 0.25 })
      );
      ring.rotation.y = Math.PI / 2;
      g.add(ring);
      // Radial spoke markers so rotation direction & speed ratio are visually unmistakable!
      const spokes = Math.min(8, Math.max(3, Math.round(zTeeth / 6)));
      for (let i = 0; i < spokes; i++) {
        const a = (i / spokes) * Math.PI * 2;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(2.6, rMm * 1.85, 2.2), new THREE.MeshBasicMaterial({ color: colHex }));
        bar.rotation.x = a;
        g.add(bar);
      }
      g.name = label;
      return g;
    };

    for (const link of socketReg.listLinks()) {
      const sA = socketReg.get(link.fromSocketId);
      const sB = socketReg.get(link.toSocketId);
      if (!sA || !sB) continue;
      const pA = new THREE.Vector3(...Units.vecMToMm(sA.localPos_m));
      const pB = new THREE.Vector3(...Units.vecMToMm(sB.localPos_m));

      const linkGrp = new THREE.Group();
      linkGrp.name = `DriveVis_${link.id}`;

      if (link.linkKind === "rotational" && link.solved?.valid) {
        const sv = link.solved;
        const xPlane = pA.x;
        const r1 = Units.mToMm(sv.d1_m) * 0.5;
        const r2 = Units.mToMm(sv.d2_m) * 0.5;
        const col = sv.driveType === "gear" ? 0xf59e0b : (sv.driveType === "chain" ? 0x38bdf8 : 0x22c55e);

        const wA = makeWheel(r1, sv.z1, col, `${link.id}_Driver`);
        wA.position.set(xPlane, pA.y, pA.z);
        linkGrp.add(wA);
        this.driveAnimNodes.push({ mesh: wA, link, role: "driver" });

        const wB = makeWheel(r2, sv.z2, col, `${link.id}_Driven`);
        wB.position.set(xPlane, pB.y, pB.z);
        linkGrp.add(wB);
        this.driveAnimNodes.push({ mesh: wB, link, role: "driven" });

        if (sv.useIdler && sv.idler) {
          const pI = Units.vecMToMm(sv.idler.pos_m);
          const wI = makeWheel(Units.mToMm(sv.idler.pitchDiam_m) * 0.5, sv.idler.z, 0xa78bfa, `${link.id}_Idler`);
          wI.position.set(xPlane, pI[1], pI[2]);
          linkGrp.add(wI);
          this.driveAnimNodes.push({ mesh: wI, link, role: "idler" });
        } else if (sv.driveType === "belt" || sv.driveType === "chain") {
          // Draw outer tangent belt/chain strands between wheel A and wheel B
          const dy = pB.y - pA.y, dz = pB.z - pA.z;
          const C = Math.hypot(dy, dz) || 1;
          const uy = dy / C, uz = dz / C;
          const py = -uz, pz = uy;
          const bMat = new THREE.LineBasicMaterial({ color: col });
          [-1, 1].forEach(sign => {
            const aPt = new THREE.Vector3(xPlane, pA.y + py * r1 * sign, pA.z + pz * r1 * sign);
            const bPt = new THREE.Vector3(xPlane, pB.y + py * r2 * sign, pB.z + pz * r2 * sign);
            linkGrp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([aPt, bPt]), bMat));
          });
        }
      } else {
        // Fluid connection line
        const col = link.linkKind === "fluid_oil" ? 0xf59e0b : 0x38bdf8;
        const curve = new THREE.LineCurve3(pA, pB);
        const tube = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 8, 3.2, 8, false),
          new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.72 })
        );
        linkGrp.add(tube);
      }
      this.driveLinksGroup.add(linkGrp);
    }
  }

  stepDriveAnimations(dt_s, blockMesh) {
    if (blockMesh) {
      this.driveLinksGroup.position.copy(blockMesh.position);
      this.driveLinksGroup.quaternion.copy(blockMesh.quaternion);
    }
    for (const node of this.driveAnimNodes) {
      const rt = node.link.runtime;
      if (!rt) continue;
      if (node.role === "driver") {
        node.mesh.rotation.x += rt.omegaA_rad_s * dt_s * 0.15;
      } else if (node.role === "driven") {
        node.mesh.rotation.x += rt.omegaB_rad_s * dt_s * 0.15;
      } else if (node.role === "idler" && node.link.solved?.idler) {
        const ratioI = node.link.solved.idler.z / node.link.solved.z1;
        node.mesh.rotation.x -= (rt.omegaA_rad_s / ratioI) * dt_s * 0.15;
      }
    }
  }

  stepLeakSpray(dt_s, leaking, blockMesh, blockGeomMeta) {
    this.leakPoints.visible = Boolean(leaking && blockMesh && blockGeomMeta);
    if (!this.leakPoints.visible) return;
    const attr = this.leakPoints.geometry.attributes.position;
    const orig = blockMesh.position;
    const baseY = blockGeomMeta.bankBaseYMm;
    const skirtD = Units.mToMm(blockGeomMeta.skirtDepth_m);
    const rad = Units.mToMm(blockGeomMeta.bore_m) * 0.5 + Units.mToMm(blockGeomMeta.linerThick_m);
    for (let i = 0; i < this.leakPhases.length; i++) {
      this.leakPhases[i] = (this.leakPhases[i] + dt_s * 1.45) % 1.0;
      const ph = this.leakPhases[i];
      const ang = (i / this.leakPhases.length) * Math.PI * 6;
      attr.setXYZ(i, orig.x + Math.cos(ang) * rad * 0.7, Math.max(2, orig.y + baseY - ph * (baseY + skirtD + 40)), orig.z + Math.sin(ang) * (rad + ph * 10));
    }
    attr.needsUpdate = true;
  }

  rebuildCracks(crackGrp, geomMeta, severity01) {
    if (!crackGrp || !geomMeta) return;
    while (crackGrp.children.length) { const c = crackGrp.children[0]; crackGrp.remove(c); disposeObj(c); }
    if (severity01 <= 0) return;
    const mat = new THREE.LineBasicMaterial({ color: severity01 > 0.7 ? 0xef4444 : 0xf59e0b });
    const count = Math.ceil(severity01 * 7);
    const lenMm = Units.mToMm(geomMeta.totalLen_m);
    const wMm = Units.mToMm(geomMeta.ccWidth_m);
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x0 = ((i / Math.max(1, count)) - 0.5) * lenMm * 0.7;
      const y0 = geomMeta.bankBaseYMm + 15 + (i % 3) * 26;
      const z0 = side * (wMm * 0.5 + 1.0);
      const pts = [new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x0 + 11, y0 - 14, z0), new THREE.Vector3(x0 + 3, y0 - 28, z0), new THREE.Vector3(x0 + 16, y0 - 44, z0)];
      const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
      ln.userData.__fx = true;
      crackGrp.add(ln);
    }
  }

  focusOnWorld() {
    const box = new THREE.Box3().setFromObject(this.worldRoot);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
    const d = Math.max(sz.x, sz.y, sz.z, 150) * 1.9;
    this.orbit.target.copy(c);
    this.camera.position.set(c.x + d * 0.68, c.y + d * 0.45, c.z + d * 0.78);
    this.orbit.update();
  }

  setCameraPreset(key) {
    const t = this.orbit.target.clone(), d = Math.max(this.camera.position.distanceTo(t), 330);
    const map = {
      iso: [t.x+d*0.65, t.y+d*0.45, t.z+d*0.75], front: [t.x+d, t.y, t.z], rear: [t.x-d, t.y, t.z],
      intake: [t.x, t.y, t.z-d], exhaust: [t.x, t.y, t.z+d], top: [t.x, t.y+d, t.z+0.01], bottom: [t.x, t.y-d*0.55, t.z+d*0.6]
    };
    if (map[key]) { this.camera.position.set(...map[key]); this.orbit.update(); }
  }

  async exportWorldGlb(blockMesh, bodies, exportName) {
    const exp = new THREE.Group();
    exp.name = exportName;
    for (const b of bodies) {
      const cl = b.mesh.clone(true);
      const rem = [];
      cl.traverse(n => {
        if (n.userData.__fx || n.userData.__edge || n.isLineSegments || n.isPoints) rem.push(n);
        else if (n.isMesh && n.material) {
          const cm = n.material.clone();
          cm.transparent = false; cm.opacity = 1; cm.depthWrite = true; cm.clippingPlanes = null;
          n.material = cm;
        }
      });
      rem.forEach(r => r.parent?.remove(r));
      if (blockMesh) cl.position.sub(blockMesh.position);
      exp.add(cl);
    }
    exp.scale.setScalar(Units.MM_TO_M);
    exp.updateMatrixWorld(true);
    try {
      return await new Promise((res, rej) => new GLTFExporter().parse(exp, r => res(r), e => rej(e), { binary: true }));
    } finally {
      disposeObj(exp);
    }
  }

  render() {
    this.orbit.update();
    this.renderer.render(this.scene, this.camera);
  }
}
