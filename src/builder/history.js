// src/builder/history.js — REDO / UNDO STACK (Part 4).
// Pure: no DOM, no THREE, no parameters of its own. The bound arrives
// in `limit` (the app hands in BLOCK_PHYSICS_PARAMS.phase1.builder.
// history_limit, 50, EST); the stack never imports parameters.js.
//
// An entry is { label, undo, redo } — plain functions the caller
// supplies. The stack owns only ordering + the bound: pushing a new
// entry drops the redo tail, and when the stack is full the OLDEST
// entry is dropped (its undo is gone with it — the bound is a hard
// cap, never a silent growth). undo()/redo() call the entry's
// function and move the index; they return the entry's label, or null
// when there is nothing to undo/redo. A failed undo/redo (the
// function throws) leaves the index where it was, so the stack never
// claims a step it did not take.

export function createHistory(limit) {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error(`history needs an integer limit >= 1, got ${limit}`);
  }
  return { limit, entries: [], index: -1 };
}

export function historySize(history) {
  return history.entries.length;
}

export function canUndo(history) {
  return history.index >= 0;
}

export function canRedo(history) {
  return history.index < history.entries.length - 1;
}

export function pushHistory(history, label, undo, redo) {
  if (typeof undo !== "function" || typeof redo !== "function") {
    throw new Error(`history entry "${label}" needs undo + redo functions`);
  }
  // A new action drops the redo tail: the future it replaces is gone.
  history.entries.length = history.index + 1;
  history.entries.push({ label, undo, redo });
  // Bound: drop the oldest entry (its undo is gone with it).
  while (history.entries.length > history.limit) history.entries.shift();
  history.index = history.entries.length - 1;
  return history.entries.length;
}

export function undoHistory(history) {
  if (!canUndo(history)) return null;
  const entry = history.entries[history.index];
  entry.undo();
  history.index -= 1;
  return entry.label;
}

export function redoHistory(history) {
  if (!canRedo(history)) return null;
  const entry = history.entries[history.index + 1];
  entry.redo();
  history.index += 1;
  return entry.label;
}

export function clearHistory(history) {
  history.entries.length = 0;
  history.index = -1;
}
