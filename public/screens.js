// The screens that only render: landing, study, drill, calls. The live call screen is its own
// module (call.js) because it owns the mic, audio and API loop.
import { STAGES, OBJECTION_METHOD, BULLET_THEORY, TONALITY } from "./script.js";
import { TRAINING_NOTES } from "./prompt.js";
import { generateSetup, drillCard, RATE_CARD } from "./pricing.js";
import { loadCalls, deleteCall, esc, scoreColor } from "./store.js";
import { PERSONALITY_MAP, PERSONA_MAP } from "./personas.js";
import { getAudio, deleteAudio } from "./audio.js";

// ---------- landing ----------
const MODES = [
  { hash: "#/script", n: "01", title: "Script", blurb: "Read the whole pitch: all seven stages with the taught line, the objection method, Bullet Theory and the tonality rules. No mic, nothing to fail." },
  { hash: "#/call", n: "02", title: "Roleplay", blurb: "Pitch a real homeowner out loud. The guide stays up, live coaching is one click away, and you can cut them off mid-sentence like a real door." },
  { hash: "#/blind", n: "03", title: "Blind", blurb: "The same call with the script, stage tracker, price alerts and persona blurred out. You can peek, but every peek is counted and shows up in your score." },
  { hash: "#/drill", n: "04", title: "Drill", blurb: "Rate-card flashcards. A random package appears; say the opening price, the floor, the rungs and the discounts, then reveal." },
];

export function renderHome(mount) {
  mount.innerHTML = `
  <div class="wrap">
    <section class="hero">
      <h1>Practise the door before you knock it.</h1>
      <p class="lede">A voice roleplay for the Northwind door-to-door pitch. You pitch out loud,
        an AI plays a realistic homeowner and talks back, and every run is graded against the seven
        stages, the objection method and the real rate card.</p>
      <div class="row">
        <button class="lg" data-go="#/call">Start a roleplay</button>
        <button class="lg ghost" data-go="#/script">Read the script first</button>
      </div>
    </section>

    <section>
      <div class="label">How a run works</div>
      <div class="steps">
        <div class="step"><div class="num">1</div><div><b>Pick a homeowner and a difficulty.</b>
          <div class="sm muted">Six personas, from a chatty easy door to a brutal one. Each run also draws a hidden personality type (Driver, Analytical, Amiable, Expressive) that changes how they talk. Reading it is part of the test.</div></div></div>
        <div class="step"><div class="num">2</div><div><b>Knock and pitch out loud.</b>
          <div class="sm muted">Your mic is live the whole time, including while they're talking, so you can talk over them. They have a real bill with real numbers and won't contradict themselves.</div></div></div>
        <div class="step"><div class="num">3</div><div><b>Get graded on thirteen things.</b>
          <div class="sm muted">All seven stages, objection handling, tonality, script adherence, whether you read the personality, plus pricing knowledge and concession discipline against the live rate card.</div></div></div>
      </div>
    </section>

    <section>
      <div class="label" style="margin-top:var(--s6)">The four modes</div>
      <div class="modes">
        ${MODES.map((m) => `<a class="mode" href="${m.hash}">
          <div class="n">${m.n}</div><h3>${m.title}</h3><p>${m.blurb}</p></a>`).join("")}
      </div>
    </section>

    <div class="note">
      <b>Use Chrome, and allow the microphone.</b> Speech recognition is Chrome-only, and there is no
      typing fallback: this trains speaking. Headphones are optional but make interrupting cleaner,
      since otherwise the mic hears the homeowner through your speakers.
    </div>
  </div>`;
}

// ---------- study ----------
export function renderStudy(mount) {
  const stages = STAGES.map((s, i) => `
    <div class="stage">
      <div class="sname"><span class="pill">${i + 1}</span> ${esc(s.name)}</div>
      <div class="sgoal">${esc(s.goal)}</div>
      <div class="scue">"${esc(s.cue)}"</div>
      <div class="sgreat">Done well: ${esc(s.great)}</div>
    </div>`).join("");

  const method = OBJECTION_METHOD.steps.map((s, i) =>
    `<div class="step"><div class="num">${i + 1}</div><div><b>${esc(s.n)}</b>
      <div class="sm muted">${esc(s.d)}</div></div></div>`).join("");

  const list = (arr) => arr.map((x) => `<li>${esc(x)}</li>`).join("");
  const ladders = Object.entries(RATE_CARD.security).map(([k, v]) =>
    `<div class="qa"><div class="q"><b>${esc(k)}</b></div>
     <div class="a">${v.map((n) => "$" + n).join(" &rarr; ")} <span class="pill">floor $${v[v.length - 1]}</span></div></div>`).join("");

  mount.innerHTML = `
  <div class="wrap narrow">
    <h1>The script</h1>
    <p class="muted">Everything the grader marks you against. Read it, then go run it in
      <a href="#/call">Roleplay</a> or prove it in <a href="#/blind">Blind</a>.</p>

    <div class="label" style="margin-top:var(--s6)">The seven stages</div>
    ${stages}

    <div class="label" style="margin-top:var(--s6)">${esc(OBJECTION_METHOD.name)}</div>
    <div class="panel"><div class="steps">${method}</div></div>

    <div class="label" style="margin-top:var(--s5)">Universal rules</div>
    <div class="panel"><ul class="sm muted" style="margin:0;padding-left:18px">${list(OBJECTION_METHOD.rules)}</ul></div>

    <div class="label" style="margin-top:var(--s5)">${esc(BULLET_THEORY.name)}</div>
    <div class="panel"><ul class="sm muted" style="margin:0;padding-left:18px">${list(BULLET_THEORY.points)}</ul></div>

    <div class="label" style="margin-top:var(--s5)">Security price ladders</div>
    <p class="sm muted">Open at the left. One rung per objection you handle. Never past the floor.</p>
    ${ladders}

    <div class="label" style="margin-top:var(--s5)">Tonality &amp; control</div>
    <div class="panel"><ul class="sm muted" style="margin:0;padding-left:18px">${list(TONALITY)}</ul></div>

    <div class="label" style="margin-top:var(--s5)">Objections you'll hear at the door</div>
    <div class="panel"><ul class="sm muted" style="margin:0;padding-left:18px">${list(TRAINING_NOTES.earlyObjections)}</ul></div>

    <div class="label" style="margin-top:var(--s5)">Stalls you'll hear near the close</div>
    <div class="panel"><ul class="sm muted" style="margin:0;padding-left:18px">${list(TRAINING_NOTES.closingObjections)}</ul></div>
  </div>`;
}

// ---------- drill ----------
// Self-scored on purpose: the answers are fully determined by the rate card, and checking your
// own recall is faster than any grader. Recall training lives or dies on reps per minute.
let drill = { card: null, revealed: false, right: 0, total: 0 };

export function renderDrill(mount) {
  if (!drill.card) drill.card = drillCard(generateSetup());
  paintDrill(mount);
  mount.addEventListener("click", (e) => {
    const id = e.target && e.target.id;
    if (id === "dReveal") drill.revealed = true;
    else if (id === "dNext") { drill.card = drillCard(generateSetup()); drill.revealed = false; }
    else if (id === "dRight") { drill.right++; drill.total++; drill.card = drillCard(generateSetup()); drill.revealed = false; }
    else if (id === "dWrong") { drill.total++; drill.card = drillCard(generateSetup()); drill.revealed = false; }
    else return;
    paintDrill(mount);
  });
}

function paintDrill(mount) {
  const { card, revealed, right, total } = drill;
  const qas = card.questions.map((x) => `
    <div class="qa"><div class="q">${esc(x.q)}</div>
      <div class="a${revealed ? "" : " hidden"}">${revealed ? esc(x.a) : "answer hidden"}</div></div>`).join("");
  mount.innerHTML = `
  <div class="wrap narrow">
    <h1>Rate-card drill</h1>
    <p class="muted">Say every answer out loud before you reveal. That's the rep.</p>
    <div class="scenario" style="margin-top:var(--s5)">They're on <b>${esc(card.scenario)}</b></div>
    <div class="pkg">${esc(card.package)}</div>
    <div class="drill-bar">
      ${revealed
        ? `<button id="dRight">Got them all</button><button id="dWrong" class="stop">Missed one</button>`
        : `<button id="dReveal">Reveal answers</button>`}
      <button id="dNext" class="ghost">New package</button>
      <span class="drill-score">${total ? `${right}/${total} &middot; ${Math.round((right / total) * 100)}%` : "no reps yet"}</span>
    </div>
    ${qas}
  </div>`;
}

// ---------- calls ----------
export function renderCalls(mount) {
  paintCalls(mount);
  mount.addEventListener("click", (e) => {
    const id = e.target && e.target.getAttribute && e.target.getAttribute("data-del");
    if (!id) return;
    e.preventDefault();
    deleteCall(id);
    deleteAudio(id);
    paintCalls(mount);
  });
}

function paintCalls(mount) {
  const calls = loadCalls().slice().reverse();
  if (!calls.length) {
    mount.innerHTML = `<div class="wrap narrow"><h1>Saved calls</h1>
      <p class="muted">Nothing saved yet. Finish a run, hit Grade, then Save.</p>
      <div class="row"><button data-go="#/call">Run one now</button></div></div>`;
    return;
  }
  const scored = calls.filter((c) => c.grade && Number(c.grade.overall) >= 0);
  const avg = scored.length ? (scored.reduce((a, c) => a + Number(c.grade.overall), 0) / scored.length).toFixed(1) : "-";
  const best = scored.length ? Math.max(...scored.map((c) => Number(c.grade.overall))) : "-";
  // max-width so a single call renders as a bar, not a full-width slab.
  const bars = scored.slice(0, 30).reverse().map((c) => {
    const n = Math.max(0, Math.min(10, Number(c.grade.overall) || 0));
    return `<div style="height:${Math.max(4, n * 10)}%;background:${scoreColor(n)}" title="${n}/10"></div>`;
  }).join("");

  // Which aspect drags the most across every graded run: the thing actually worth practising.
  const totals = {};
  scored.forEach((c) => (c.grade.grades || []).forEach((g) => {
    if (!g || !g.aspect) return;
    (totals[g.aspect] = totals[g.aspect] || []).push(Number(g.score) || 0);
  }));
  const weakest = Object.entries(totals)
    .map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length])
    .sort((a, b) => a[1] - b[1])[0];

  const rows = calls.map((c) => {
    const n = c.grade ? Math.max(0, Math.min(10, Number(c.grade.overall) || 0)) : null;
    const turns = c.conversation ? c.conversation.filter((t) => t.role === "rep").length : 0;
    return `<div class="call">
      <a class="call-open" href="#/calls/${encodeURIComponent(c.id)}">
        <b style="color:${n == null ? "var(--faint)" : scoreColor(n)}">${n == null ? "-" : n}</b>
        <div class="meta">${esc(c.persona)} &middot; ${esc(c.difficulty)} &middot; ${turns} rep turn${turns === 1 ? "" : "s"}${
          c.mode === "blind" ? ` &middot; <span class="pill accent">blind${c.peeks ? ` · ${c.peeks} peeks` : ""}</span>` : ""
        }${c.hasAudio ? ` &middot; <span class="pill">audio</span>` : ""}${c.grade && c.grade.result ? ` &middot; ${esc(c.grade.result)}` : ""}
          <div class="when">${new Date(c.ts).toLocaleString()}</div></div>
      </a>
      <button class="ghost" data-del="${esc(c.id)}">Delete</button>
    </div>`;
  }).join("");

  mount.innerHTML = `
  <div class="wrap narrow">
    <h1>Saved calls</h1>
    <div class="stat-row" style="margin-top:var(--s5)">
      <div class="stat"><div class="v">${calls.length}</div><div class="k">saved</div></div>
      <div class="stat"><div class="v">${avg}</div><div class="k">average</div></div>
      <div class="stat"><div class="v">${best}</div><div class="k">best</div></div>
      ${weakest ? `<div class="stat"><div class="v" style="color:var(--bad)">${weakest[1].toFixed(1)}</div><div class="k">${esc(weakest[0])}</div></div>` : ""}
    </div>
    ${bars ? `<div class="trend">${bars}</div>` : ""}
    ${weakest ? `<div class="note" style="margin-top:0">Your weakest aspect across every graded run is
      <b>${esc(weakest[0])}</b> at ${weakest[1].toFixed(1)}/10. That's the one to practise.</div>` : ""}
    <div class="label" style="margin-top:var(--s5)">History</div>
    ${rows}
  </div>`;
}

// ---------- one saved call ----------
// Transcript, the full scorecard, and audio: your own recorded side (if the call was recorded)
// plus any homeowner line re-synthesised on demand from its stored text.
export function renderCallDetail(mount, id) {
  const call = loadCalls().find((c) => c.id === id);
  if (!call) {
    mount.innerHTML = `<div class="wrap narrow"><h1>Call not found</h1>
      <p class="muted">It may have been deleted.</p>
      <div class="row"><button data-go="#/calls">Back to saved calls</button></div></div>`;
    return;
  }

  const g = call.grade;
  const pt = call.setup && PERSONALITY_MAP[call.setup.personality];
  const overall = g ? Math.max(0, Math.min(10, Number(g.overall) || 0)) : null;

  const rows = g && Array.isArray(g.grades) ? g.grades.map((x) => {
    const n = Math.max(0, Math.min(10, Number(x.score) || 0));
    return `<div><div class="grade-head"><span>${esc(x.aspect || "")}</span><b style="color:${scoreColor(n)}">${n}/10</b></div>
      <div class="gbar"><div style="width:${n * 10}%;background:${scoreColor(n)}"></div></div>
      ${x.note ? `<div class="gnote">${esc(x.note)}</div>` : ""}</div>`;
  }).join("") : `<div class="muted sm">This call was saved without being graded.</div>`;

  const turns = (call.conversation || []).map((t, i) => {
    const canSeek = t.role === "rep" && call.hasAudio && typeof t.t === "number";
    const btn = t.role === "homeowner"
      ? `<button class="ghost tiny" data-say="${i}">Play</button>`
      : canSeek ? `<button class="ghost tiny" data-seek="${t.t}">${fmtTime(t.t)}</button>` : "";
    return `<div class="turn ${t.role}">
      <span class="who">${t.role === "rep" ? "You" : "Homeowner"}${btn ? " " + btn : ""}</span>${esc(t.text)}</div>`;
  }).join("");

  const s = call.setup;
  const situation = s ? `${esc(s.carrier)}, ${s.lines.length} line${s.lines.length === 1 ? "" : "s"}
    (${s.lines.map((l) => l.data + "GB").join(" / ")}) &middot; internet ${s.internet.speed} Mbps &middot;
    about $${s.total}/mo &middot; security package ${esc(s.securityPackage)}` : "";

  mount.innerHTML = `
  <div class="wrap narrow">
    <a href="#/calls" class="sm">&larr; Saved calls</a>
    <div class="fb-top" style="margin-top:var(--s4)">
      ${overall == null ? "" : `<div class="fb-score" style="color:${scoreColor(overall)}">${overall}<span>/10</span></div>`}
      <div>
        <h2>${esc(call.persona)}</h2>
        <div class="sm muted">${esc(call.difficulty)} &middot; ${new Date(call.ts).toLocaleString()}
          ${call.mode === "blind" ? ` &middot; <span class="pill accent">blind${call.peeks ? ` · ${call.peeks} peeks` : ""}</span>` : ""}
          ${g && g.result ? ` &middot; <span class="pill ${overall >= 7 ? "good" : "bad"}">${esc(g.result)}</span>` : ""}</div>
      </div>
    </div>

    ${situation ? `<div class="panel sm muted" style="margin-bottom:var(--s4)">
      <div class="label">Who was at the door</div>${situation}
      ${pt ? `<div style="margin-top:var(--s2)">Personality: <b style="color:var(--text)">${esc(pt.label)}</b>. ${esc(pt.counter)}</div>` : ""}
    </div>` : ""}

    <div class="label">Your recording</div>
    <div class="panel" id="audioPanel" style="margin-bottom:var(--s5)">
      <div class="sm muted">${call.hasAudio ? "loading..." : "This call was not recorded. Calls recorded from now on will appear here."}</div>
    </div>

    <div class="label">Transcript</div>
    <div class="panel" style="margin-bottom:var(--s5)">
      <div class="detail-convo">${turns || `<div class="muted sm">No turns recorded.</div>`}</div>
    </div>

    <div class="label">Grading</div>
    <div class="panel"><div class="grades">${rows}</div>
      ${g && (g.wentWell || []).length ? `<div class="fb-sec"><div class="label">Went well</div><ul>${(g.wentWell || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
      ${g && (g.toImprove || []).length ? `<div class="fb-sec"><div class="label">Improve</div><ul>${(g.toImprove || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
      ${g && g.nextRep ? `<div class="fb-sec"><div class="label">Fix this first next time</div><div class="sm">${esc(g.nextRep)}</div></div>` : ""}
    </div>
  </div>`;

  wireDetailAudio(mount, call);
}

function fmtTime(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function wireDetailAudio(mount, call) {
  let player = null;   // the recorded call
  let sayer = null;    // a re-synthesised homeowner line

  if (call.hasAudio) {
    getAudio(call.id).then((blob) => {
      const panel = mount.querySelector("#audioPanel");
      if (!panel) return;
      if (!blob) {
        panel.innerHTML = `<div class="sm muted">The recording has been pruned. Audio is kept for the 20 most recent calls; the transcript and score are kept forever.</div>`;
        return;
      }
      const url = URL.createObjectURL(blob);
      panel.innerHTML = `<audio id="callAudio" controls preload="metadata" style="width:100%"></audio>
        <div class="sm muted" style="margin-top:var(--s2)">Your side of the call. Timestamps in the transcript jump to that turn.</div>`;
      player = panel.querySelector("#callAudio");
      player.src = url;
    });
  }

  mount.addEventListener("click", async (e) => {
    const seek = e.target.getAttribute && e.target.getAttribute("data-seek");
    if (seek != null) {
      if (!player) return;
      player.currentTime = Number(seek);
      player.play().catch(() => {});
      return;
    }
    const say = e.target.getAttribute && e.target.getAttribute("data-say");
    if (say == null) return;
    const turn = (call.conversation || [])[Number(say)];
    if (!turn) return;
    const btn = e.target;
    btn.textContent = "...";
    btn.disabled = true;
    try {
      if (sayer) { sayer.pause(); sayer = null; }
      const res = await fetch("/api/voice", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: turn.text, personaId: call.personaId || personaIdFor(call.persona) }),
      });
      if (!res.ok) throw new Error("voice");
      const url = URL.createObjectURL(await res.blob());
      sayer = new Audio(url);
      const done = () => { URL.revokeObjectURL(url); btn.textContent = "Play"; btn.disabled = false; };
      sayer.onended = done; sayer.onerror = done;
      await sayer.play();
    } catch (_) {
      btn.textContent = "n/a"; btn.disabled = false;
    }
  });
}

// Calls saved before personaId was stored only kept the label.
function personaIdFor(label) {
  const hit = Object.values(PERSONA_MAP).find((p) => p.label === label);
  return hit ? hit.id : "skeptical";
}
