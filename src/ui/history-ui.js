// src/ui/history-ui.js — Undo / Redo button state (Part 4).
// Shared by the workbench modules that push history (drill.js,
// connect.js, bindings.js): one place that enables/disables the
// topbar Undo/Redo buttons from the live stack. The builder has its
// own copy in src/builder.js (its buttons are btnUndo/btnRedo too, but
// the builder boots a different page — same ids, separate DOM).

import { el } from "../utils.js";
import { appState } from "../state.js";
import { canUndo, canRedo } from "../builder/history.js";

export function syncUndoRedoButtons() {
  if (!appState.history) return;
  el("btnUndo").disabled = !canUndo(appState.history);
  el("btnRedo").disabled = !canRedo(appState.history);
}
