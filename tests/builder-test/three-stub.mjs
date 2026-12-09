// tests/builder-test/three-stub.mjs — re-export real three@0.160.0 with a
// stub WebGLRenderer (no GL in Node). The loader maps bare "three" to this
// file; this file's own `from "three"` is resolved by the loader to the
// REAL build (see loader.mjs). Explicit named export wins over `export *`.

export * from "three";
import * as THREE from "three";

// Minimal renderer stand-in: satisfies createViewport() (setPixelRatio,
// setSize, domElement, toneMapping fields) and the PMREMGenerator try/catch
// in scene.js (fromScene throws without GL and is caught -> iblEnabled=false).
export class WebGLRenderer {
  constructor(opts = {}) {
    this._opts = opts;
    this.domElement = {
      width: 640,
      height: 480,
      clientWidth: 640,
      clientHeight: 480,
      style: { touchAction: "" },
      _listeners: new Map(),
      addEventListener(type, fn) {
        if (!this._listeners.has(type)) this._listeners.set(type, []);
        this._listeners.get(type).push(fn);
      },
      removeEventListener(type, fn) {
        const arr = this._listeners.get(type);
        if (!arr) return;
        const i = arr.indexOf(fn);
        if (i >= 0) arr.splice(i, 1);
      },
      getBoundingClientRect() {
        return { left: 0, top: 0, width: 640, height: 480, right: 640, bottom: 480 };
      },
      setPointerCapture() {},
      releasePointerCapture() {},
      ownerDocument: globalThis.document,
    };
    this.capabilities = { isWebGL2: false };
    this.outputColorSpace = THREE.SRGBColorSpace;
    this.toneMapping = THREE.NoToneMapping;
    this.toneMappingExposure = 1;
    this.localClippingEnabled = false;
  }
  setPixelRatio() {}
  setSize(w, h) {
    this.domElement.width = w;
    this.domElement.height = h;
    this.domElement.clientWidth = w;
    this.domElement.clientHeight = h;
  }
  getPixelRatio() { return 1; }
  getSize(target) { return target.set(this.domElement.width, this.domElement.height); }
  render() {}
  compile() {}
  setRenderTarget() {}
  getRenderTarget() { return null; }
  clear() {}
  dispose() {}
}
