// Saved calls. localStorage on purpose: there is no backend account, and a rep's practice runs
// are not worth a database. Shared by the call screen (writes) and the Calls screen (reads).
const KEY = "d2d-calls";

export function loadCalls() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (_) { return []; }
}

export function putCalls(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(-200))); } catch (_) {}
}

export function saveCall(call) {
  const list = loadCalls();
  list.push(call);
  putCalls(list);
  return list.length;
}

export function deleteCall(id) {
  putCalls(loadCalls().filter((c) => c.id !== id));
}

export const esc = (s) =>
  String(s == null ? "" : s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

export const scoreColor = (n) => (n >= 8 ? "var(--good)" : n >= 5 ? "var(--warn)" : "var(--bad)");
