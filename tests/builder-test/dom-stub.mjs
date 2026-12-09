// tests/builder-test/dom-stub.mjs — minimal DOM/browser globals for Node.
// Lets the REAL src/*.js boot in Node: document.getElementById returns a
// stub element per id (created on demand), window/requestAnimationFrame /
// ResizeObserver are stubbed. No jsdom, no browser. The stub records
// listeners so the harness can fire clicks/inputs programmatically.

function makeClassList() {
  const set = new Set();
  return {
    add: (...c) => c.forEach((x) => set.add(x)),
    remove: (...c) => c.forEach((x) => set.delete(x)),
    toggle: (c, force) => {
      if (force === undefined) set.has(c) ? set.delete(c) : set.add(c);
      else force ? set.add(c) : set.delete(c);
      return set.has(c);
    },
    contains: (c) => set.has(c),
    _set: set,
  };
}

export function makeElement(id = "") {
  const listeners = new Map();
  const el = {
    id,
    tagName: "DIV",
    textContent: "",
    innerHTML: "",
    value: "",
    disabled: false,
    checked: false,
    hidden: false,
    className: "",
    classList: makeClassList(),
    style: { display: "", touchAction: "" },
    dataset: {},
    clientWidth: 640,
    clientHeight: 480,
    width: 640,
    height: 480,
    parentNode: null,
    ownerDocument: null, // set below to the document stub
    children: [],
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = listeners.get(type);
      if (!arr) return;
      const i = arr.indexOf(fn);
      if (i >= 0) arr.splice(i, 1);
    },
    appendChild(child) {
      child.parentNode = el;
      el.children.push(child);
      return child;
    },
    removeChild(child) {
      const i = el.children.indexOf(child);
      if (i >= 0) el.children.splice(i, 1);
      return child;
    },
    remove() {
      if (el.parentNode) el.parentNode.removeChild(el);
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width: el.clientWidth, height: el.clientHeight, right: el.clientWidth, bottom: el.clientHeight };
    },
    setPointerCapture() {},
    releasePointerCapture() {},
    click() { fire(el, "click", { target: el, currentTarget: el }); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getContext() { return null; },
    // Harness helper: invoke stored listeners for a type with a fake event.
    _listeners: listeners,
  };
  return el;
}

// Fire stored listeners of `type` on a stub element. Returns the event.
export function fire(el, type, event = {}) {
  const arr = el._listeners.get(type) || [];
  const ev = { type, target: el, currentTarget: el, preventDefault() {}, stopPropagation() {}, ...event };
  for (const fn of [...arr]) fn(ev);
  return ev;
}

const byId = new Map();

const documentStub = {
  hidden: false,
  getElementById(id) {
    if (!byId.has(id)) {
      const el = makeElement(id);
      el.ownerDocument = documentStub;
      byId.set(id, el);
    }
    return byId.get(id);
  },
  createElement(tag) {
    const el = makeElement("");
    el.tagName = String(tag).toUpperCase();
    el.ownerDocument = documentStub;
    return el;
  },
  querySelector() { return null; },
  querySelectorAll() { return []; },
  addEventListener() {},
  removeEventListener() {},
  body: null,
  _byId: byId,
};
documentStub.body = makeElement("body");
documentStub.body.ownerDocument = documentStub;

export const document = documentStub;

export function installDomGlobals() {
  globalThis.document = documentStub;
  globalThis.window = globalThis.window || {};
  globalThis.window.devicePixelRatio = 1;
  globalThis.window.addEventListener = globalThis.window.addEventListener || (() => {});
  globalThis.window.removeEventListener = globalThis.window.removeEventListener || (() => {});
  globalThis.window.innerWidth = 1024;
  globalThis.window.innerHeight = 768;
  // requestAnimationFrame: never fires (the harness steps manually).
  globalThis.requestAnimationFrame = () => 0;
  globalThis.cancelAnimationFrame = () => {};
  globalThis.ResizeObserver = class ResizeObserver {
    constructor() {}
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  try { if (!globalThis.navigator) globalThis.navigator = { userAgent: "node-harness" }; } catch { /* Node 24: navigator is getter-only */ }
  return documentStub;
}

// Install on import (side effect) so `node --import` ordering just works.
installDomGlobals();
