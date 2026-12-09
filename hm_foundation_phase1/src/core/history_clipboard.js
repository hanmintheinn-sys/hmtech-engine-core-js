/**
 * Command Snapshot History (Undo / Redo) + Clipboard (Copy / Paste) Manager.
 * Tracks config, custom sockets (cam/balancer/oil cooler/bolt holes), drive links, and bolt states.
 */
export class HistoryAndClipboard {
  constructor(maxDepth = 45) {
    this.maxDepth = maxDepth;
    this.undoStack = [];
    this.redoStack = [];
    this.clipboard = null;
  }

  pushSnapshot(snap) {
    const serialized = JSON.stringify(snap);
    if (this.undoStack.length && this.undoStack[this.undoStack.length - 1] === serialized) return;
    this.undoStack.push(serialized);
    if (this.undoStack.length > this.maxDepth) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  canUndo() { return this.undoStack.length > 1; }
  canRedo() { return this.redoStack.length > 0; }

  undo() {
    if (!this.canUndo()) return null;
    const current = this.undoStack.pop();
    this.redoStack.push(current);
    return JSON.parse(this.undoStack[this.undoStack.length - 1]);
  }

  redo() {
    if (!this.canRedo()) return null;
    const next = this.redoStack.pop();
    this.undoStack.push(next);
    return JSON.parse(next);
  }

  copyItem(payload) {
    this.clipboard = structuredClone(payload);
    return this.clipboard;
  }

  getClipboard() {
    return this.clipboard ? structuredClone(this.clipboard) : null;
  }
}
