// Shell: hash router + nav. Each screen owns its own markup and controls, which is what keeps
// the nav from turning back into the twelve-button header this replaced.
//
// Hash routing rather than separate HTML files because every screen shares the same modules
// (personas, pricing, speech). Separate pages would re-create the recognizer and re-parse the
// rate card on every navigation, and the mic permission prompt would come back each time.
import { renderHome, renderStudy, renderDrill, renderCalls, renderCallDetail } from "./screens.js";
import { renderCall, leaveCall } from "./call.js";

const ROUTES = [
  { hash: "#/",      nav: null,      render: renderHome },
  { hash: "#/script", nav: "Script",  render: renderStudy },
  { hash: "#/call",   nav: "Roleplay", render: (m) => renderCall(m, { blind: false }) },
  { hash: "#/blind",  nav: "Blind",   render: (m) => renderCall(m, { blind: true }) },
  { hash: "#/drill",  nav: "Drill",   render: renderDrill },
  { hash: "#/calls",  nav: "Calls",   render: renderCalls },
  // Detail view for one saved call. Matched by prefix so the id can ride in the hash.
  { prefix: "#/calls/", nav: null, navFor: "#/calls", render: (m, id) => renderCallDetail(m, id) },
];

const screen = document.getElementById("screen");
const navLinks = document.getElementById("navLinks");

navLinks.innerHTML = ROUTES.filter((r) => r.nav)
  .map((r) => `<a href="${r.hash}" data-hash="${r.hash}">${r.nav}</a>`).join("");

export function setStatus(html) { document.getElementById("status").innerHTML = html || ""; }

function route() {
  const hash = location.hash || "#/";
  let param = null;
  let r = ROUTES.find((x) => x.hash === hash);
  if (!r) {
    r = ROUTES.find((x) => x.prefix && hash.startsWith(x.prefix));
    if (r) param = decodeURIComponent(hash.slice(r.prefix.length));
  }
  if (!r) r = ROUTES[0];
  leaveCall();                      // always tear down mic/audio before swapping screens
  setStatus("");
  // Each screen gets a FRESH node rather than the persistent #screen. Screens that delegate
  // events from their mount would otherwise stack one live listener per visit, and a click would
  // fire once per time you had been on that route.
  screen.innerHTML = "";
  const mount = document.createElement("div");
  screen.appendChild(mount);
  r.render(mount, param);
  const activeHash = r.navFor || r.hash;
  navLinks.querySelectorAll("a").forEach((a) => {
    a.classList.toggle("active", a.dataset.hash === activeHash);
  });
  window.scrollTo(0, 0);
}

document.addEventListener("click", (e) => {
  const go = e.target.closest && e.target.closest("[data-go]");
  if (go) { location.hash = go.dataset.go; }
});

window.addEventListener("hashchange", route);
route();
