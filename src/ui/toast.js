// src/ui/toast.js — toast + status line (basis §3, verbatim).
// showToast(msg): toast element + statusMsg line, 2.6 s.

import { el } from "../utils.js";

let toastTimer = null;
export function showToast(msg) {
  const t = el("toastEl"); t.textContent = msg; t.classList.add("show");
  el("statusMsg").textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}

