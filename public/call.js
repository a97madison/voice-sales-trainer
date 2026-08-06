// The live call screen, in two flavours driven by one flag:
//   Roleplay - guide, stage tracking, price alerts and persona blurb all visible, Teach available.
//   Blind    - all four blurred out and Teach disabled. Peeking is allowed but counted, and the
//              count is graded and saved, so the trend shows you needing the crutch less.
//
// The mic stays live while the homeowner talks so the rep can cut them off, the way a real door
// works. speech.js drops anything matching what we are currently saying (speaker echo) and reports
// everything else as a barge-in, which kills the audio.
import { STAGES, detectStage } from "./script.js";
import { PERSONAS, PERSONA_MAP, DIFFICULTIES, PERSONALITY_MAP } from "./personas.js";
import { createRecognizer, speakCloud, stopSpeaking, isSpeaking } from "./speech.js";
import { generateSetup, checkQuote } from "./pricing.js";
import { saveCall, loadCalls, esc, scoreColor } from "./store.js";
import { createRecorder, putAudio, pruneAudio, KEEP_RECORDINGS } from "./audio.js";
import { setStatus } from "./app.js";

const el = (id) => document.getElementById(id);

let mic = null;
let blind = false;
let conversation = [];
let running = false;
let thinking = false;
let respondAgain = false;
let interimEl = null;
let setup = null;
let lastGrade = null;
let teachOn = false;
let openedAt = null;
let peeks = 0;
let recorder = null;
let pendingAudio = null;   // blob from the last finished call, written to IndexedDB on Save

// Called by the router before every screen swap. Without it, navigating away mid-call leaves the
// recognizer running and the homeowner talking over the next screen.
export function leaveCall() {
  running = false; thinking = false; respondAgain = false;
  if (mic) { mic.stop(); mic = null; }
  if (recorder) { recorder.stop(); recorder = null; }   // release the mic stream too
  stopSpeaking();
}

export function renderCall(mount, opts) {
  blind = !!opts.blind;
  conversation = []; setup = null; lastGrade = null;
  teachOn = false; openedAt = null; peeks = 0; running = false;

  mount.innerHTML = `
  <div class="wrap">
    <div class="row" style="margin-bottom:var(--s4)">
      <select id="persona"></select>
      <select id="difficulty"></select>
      <button id="start">Knock &amp; start</button>
      <button id="stop" class="stop" hidden>Stop</button>
      <button id="next" class="ghost" hidden>Next door</button>
      <button id="grade" class="ghost" hidden>Grade</button>
      <button id="save" class="ghost" hidden>Save</button>
      <button id="del" class="ghost" hidden>Clear</button>
      ${blind ? `<span class="pill accent">blind mode</span><span class="pill" id="peekCount">0 peeks</span>`
              : `<button id="teach" class="ghost" aria-pressed="false">Teach</button>`}
    </div>

    <div class="grid call-layout">
      <section>
        ${blind ? "" : `<div id="coach" hidden><div class="label">Coach <span id="coachStage" class="pill"></span></div><div id="coachBody"></div></div>`}
        <div class="panel blindable${blind ? " blind" : ""}" id="guideWrap">
          ${blind ? `<div class="peek-bar"><button id="peek">Hold to peek</button></div>
                     <div class="peek-hint">every peek is counted and shown in your score</div>` : ""}
          <div class="${blind ? "" : "guide-scroll"}">
            <div class="label">The pitch${blind ? " (hidden)" : " (your guide)"}</div>
            <div id="guide"></div>
            <div class="sm muted" id="personaBlurb" style="margin-top:var(--s3)"></div>
          </div>
        </div>
      </section>
      <section class="panel">
        <div class="label">At the door</div>
        <div id="alerts"></div>
        <div id="convo" data-empty="Pick a homeowner, hit Knock, and start pitching out loud. They talk back, and you can talk over them."></div>
      </section>
    </div>
  </div>`;

  el("persona").innerHTML = PERSONAS.map((p) => `<option value="${p.id}">${esc(p.label)}</option>`).join("");
  el("difficulty").innerHTML = DIFFICULTIES.map((d) => `<option${d === "normal" ? " selected" : ""}>${d}</option>`).join("");
  el("persona").addEventListener("change", showBlurb);
  showBlurb();
  renderGuide();
  syncControls();
  wireControls();
}

const persona = () => PERSONA_MAP[el("persona").value] || PERSONAS[0];
const difficulty = () => el("difficulty").value || "normal";
function showBlurb() { el("personaBlurb").textContent = persona().blurb + " " + persona().behavior; }

function renderGuide(at = -1) {
  el("guide").innerHTML = STAGES.map((s, i) => {
    const cls = i === at ? " current" : i < at ? " done" : "";
    return `<div class="stage${cls}">
      <div class="sname">${esc(s.name)}${i === at ? ` <span class="pill accent">you are here</span>` : ""}</div>
      <div class="sgoal">${esc(s.goal)}</div><div class="scue">"${esc(s.cue)}"</div></div>`;
  }).join("");
}

function syncControls() {
  const finished = !running && conversation.length > 0;
  el("start").hidden = running;
  el("stop").hidden = !running;
  el("next").hidden = !running;
  el("grade").hidden = !finished;
  el("save").hidden = !finished;
  el("del").hidden = !finished;
  el("persona").disabled = running;
  el("difficulty").disabled = running;
  setStatus(running ? `<span class="live"></span> live` : "");
}

function renderConvo() {
  el("convo").innerHTML = conversation.map((t) =>
    `<div class="turn ${t.role}"><span class="who">${t.role === "rep" ? "You" : "Homeowner"}</span>${esc(t.text)}</div>`
  ).join("");
  el("convo").scrollTop = el("convo").scrollHeight;
  interimEl = null;
  // Blind mode hides stage tracking too, so there is nothing to update there.
  if (!blind) renderGuide(running ? detectStage(conversation) : -1);
}

function showInterim(text) {
  if (!interimEl) {
    interimEl = document.createElement("div");
    interimEl.className = "turn rep interim";
    el("convo").appendChild(interimEl);
  }
  interimEl.innerHTML = `<span class="who">You</span>${esc(text)}`;
  el("convo").scrollTop = el("convo").scrollHeight;
}

function status(s) { setStatus(running ? `<span class="live"></span> ${esc(s)}` : esc(s)); }

// ---------- the loop ----------
function startMic() {
  mic = createRecognizer({
    onTurn: (text, at) => { if (running && text) repSaid(text, at); },
    onInterim: (text) => { if (running) showInterim(text); },
    onStatus: (s) => { if (running && !thinking && !isSpeaking()) status(s === "listening" ? "your turn" : s); },
    onBargeIn: () => { if (running && isSpeaking()) { stopSpeaking(); status("you cut them off"); } },
  });
  mic.start();
}

async function repSaid(text, at) {
  // Offset into the call recording, so the detail view can play back this exact turn.
  const t = at && recorder && recorder.startedAt() ? Math.max(0, at.startedAt - recorder.startedAt()) : null;
  conversation.push({ role: "rep", text, ...(t == null ? {} : { t: Math.round(t / 100) / 10 }) });
  renderConvo();
  checkPricing(text);
  if (thinking) { respondAgain = true; return; }
  await homeownerRespond();
}

async function homeownerRespond() {
  thinking = true;
  status("homeowner thinking...");
  let reply = "";
  try {
    const r = await fetch("/api/homeowner", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ conversation, persona: persona().id, difficulty: difficulty(), setup }),
    });
    reply = (await r.json()).reply || "";
  } catch (_) {}
  thinking = false;
  if (!running) return;
  if (respondAgain) { respondAgain = false; return homeownerRespond(); }
  if (!reply) reply = "Sorry, you cut out there, say that again?";
  conversation.push({ role: "homeowner", text: reply });
  renderConvo();
  if (teachOn && !blind) coach();
  status("they're talking, cut in whenever");
  speakCloud(reply, persona(), () => { if (running) status("your turn"); });
}

// Price alerts are one of the crutches Blind mode takes away, so they only run in Roleplay.
// Armed only from the T-chart stage: before then, numbers in the security range are almost always
// discovery anchors ("I'm assuming around eighty a line") rather than a quote.
function checkPricing(text) {
  if (blind || !setup || detectStage(conversation) < 5) return;
  const { alerts, firstQuote } = checkQuote(text, setup, openedAt);
  if (firstQuote != null && openedAt == null) openedAt = firstQuote;
  if (alerts.length) {
    el("alerts").innerHTML = alerts.map((a) => `<div class="alert ${a.level}">${esc(a.text)}</div>`).join("");
  }
}

async function coach() {
  el("coachBody").innerHTML = `<div class="coach-read" style="opacity:.5">reading the door...</div>`;
  try {
    const r = await (await fetch("/api/coach", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ conversation, persona: persona().id, setup }),
    })).json();
    if (r.error || !r.say) throw new Error("coach");
    el("coachStage").textContent = r.stage || "";
    el("coachBody").innerHTML =
      `${r.read ? `<div class="coach-read">${esc(r.read)}</div>` : ""}
       <div class="coach-say">"${esc(r.say)}"</div>
       ${r.why ? `<div class="coach-why">${esc(r.why)}</div>` : ""}`;
  } catch (_) {
    el("coachBody").innerHTML = `<div class="coach-read">Coach unavailable.</div>`;
  }
}

// ---------- lifecycle ----------
function beginCall() {
  running = true; thinking = false; respondAgain = false;
  conversation = []; lastGrade = null; openedAt = null; peeks = 0; setup = generateSetup();
  el("alerts").innerHTML = "";
  if (blind) el("peekCount").textContent = "0 peeks";
  renderConvo(); syncControls();
  startMic();
  recorder = createRecorder();
  recorder.start().then((ok) => { if (!ok) status("recording unavailable, call still works"); });
  homeownerRespond();
}

function endCall() {
  running = false; thinking = false; respondAgain = false;
  if (mic) { mic.stop(); mic = null; }
  stopSpeaking();
  if (recorder) { recorder.stop().then((blob) => { pendingAudio = blob; }); recorder = null; }
  syncControls();
  status("idle");
}

function wireControls() {
  el("start").addEventListener("click", beginCall);
  el("stop").addEventListener("click", endCall);
  el("next").addEventListener("click", () => { endCall(); beginCall(); });
  el("grade").addEventListener("click", () => {
    if (conversation.some((t) => t.role === "rep")) grade();
    else status("nothing to grade, you never said anything");
  });
  el("del").addEventListener("click", () => {
    conversation = []; lastGrade = null; setup = null; openedAt = null; peeks = 0; pendingAudio = null;
    el("alerts").innerHTML = "";
    if (!blind && el("coachBody")) { el("coachBody").innerHTML = ""; el("coachStage").textContent = ""; }
    renderConvo(); syncControls(); status("idle");
  });
  el("save").addEventListener("click", () => {
    if (!conversation.length) return;
    const id = String(Date.now());
    saveCall({
      id, ts: new Date().toISOString(),
      persona: persona().label, personaId: persona().id, difficulty: difficulty(),
      mode: blind ? "blind" : "roleplay", peeks,
      hasAudio: !!pendingAudio,
      setup, conversation, grade: lastGrade,
    });
    if (pendingAudio) {
      putAudio(id, pendingAudio).then(() => {
        // Keep audio only for the newest N saved calls; transcripts and scores stay forever.
        pruneAudio(loadCalls().slice(-KEEP_RECORDINGS).map((c) => c.id));
      });
      pendingAudio = null;
    }
    status(lastGrade ? "call saved" : "saved (ungraded)");
  });

  if (blind) {
    // Hold to peek. Counted, graded, and saved with the run.
    const wrap = el("guideWrap"), btn = el("peek");
    const show = (e) => { e.preventDefault(); if (!wrap.classList.contains("peeking")) { peeks++; el("peekCount").textContent = `${peeks} peek${peeks === 1 ? "" : "s"}`; } wrap.classList.add("peeking"); };
    const hide = () => wrap.classList.remove("peeking");
    btn.addEventListener("mousedown", show);
    btn.addEventListener("touchstart", show, { passive: false });
    ["mouseup", "mouseleave", "touchend", "touchcancel"].forEach((ev) => btn.addEventListener(ev, hide));
  } else {
    el("teach").addEventListener("click", () => {
      teachOn = !teachOn;
      el("teach").setAttribute("aria-pressed", String(teachOn));
      el("coach").hidden = !teachOn;
      if (teachOn && conversation.length) coach();
    });
  }
}

// ---------- grading ----------
function feedbackHTML(r) {
  const grades = Array.isArray(r.grades) ? r.grades : [];
  const overall = Number(r.overall) || (grades.length ? Math.round(grades.reduce((a, g) => a + (Number(g.score) || 0), 0) / grades.length) : 0);
  const rows = grades.map((g) => {
    const n = Math.max(0, Math.min(10, Number(g.score) || 0));
    return `<div><div class="grade-head"><span>${esc(g.aspect || "")}</span><b style="color:${scoreColor(n)}">${n}/10</b></div>
      <div class="gbar"><div style="width:${n * 10}%;background:${scoreColor(n)}"></div></div>
      ${g.note ? `<div class="gnote">${esc(g.note)}</div>` : ""}</div>`;
  }).join("");
  const list = (a) => (a || []).map((x) => `<li>${esc(x)}</li>`).join("");
  const pt = setup && PERSONALITY_MAP[setup.personality];
  const reveal = pt ? `<div class="fb-sec"><div class="label">They were a ${esc(pt.label)}</div>
      <div class="sm muted">${esc(pt.behavior)}</div>
      <div class="sm" style="margin-top:var(--s2);color:var(--good)">${esc(pt.counter)}</div></div>` : "";
  const peekLine = blind ? `<div class="fb-sec"><div class="label">Blind run</div>
      <div class="sm ${peeks ? "muted" : ""}" ${peeks ? "" : `style="color:var(--good)"`}>${
        peeks ? `You peeked at the script ${peeks} time${peeks === 1 ? "" : "s"}.` : "You never peeked. That's the whole point."
      }</div></div>` : "";
  return `<div class="fb-top"><div class="fb-score" style="color:${scoreColor(overall)}">${overall}<span>/10</span></div>
      <div><div class="label">Run graded</div><span class="pill ${overall >= 7 ? "good" : "bad"}">${esc(r.result || "?")}</span></div></div>
    <div class="grades">${rows || `<div class="muted">No grades returned.</div>`}</div>
    ${peekLine}${reveal}
    ${(r.wentWell || []).length ? `<div class="fb-sec"><div class="label">Went well</div><ul>${list(r.wentWell)}</ul></div>` : ""}
    ${(r.toImprove || []).length ? `<div class="fb-sec"><div class="label">Improve</div><ul>${list(r.toImprove)}</ul></div>` : ""}
    ${r.nextRep ? `<div class="fb-sec"><div class="label">Fix this first next time</div><div class="sm">${esc(r.nextRep)}</div></div>` : ""}`;
}

async function grade() {
  status("grading...");
  el("feedback").hidden = false;
  el("fbInner").innerHTML = `<div class="muted">Grading your run...</div>`;
  const transcript = conversation.map((t) => (t.role === "rep" ? "Rep: " : "Homeowner: ") + t.text).join("\n");
  try {
    const r = await (await fetch("/api/grade", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ transcript, setup }),
    })).json();
    lastGrade = r;
    el("fbInner").innerHTML = feedbackHTML(r);
  } catch (_) {
    el("fbInner").innerHTML = `<div>Grading unavailable (API offline).</div>`;
  }
  status("idle");
}

document.getElementById("fbClose").addEventListener("click", () => { el("feedback").hidden = true; });
