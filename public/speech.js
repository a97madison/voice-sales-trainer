// Voice I/O for the trainer. STT = Web Speech (Chrome) for the rep's mic. TTS = cloud voice via
// /api/voice (ElevenLabs or OpenAI, chosen server-side), falling back to on-device SpeechSynthesis
// whenever the cloud call fails so a run never goes silent mid-door.
//
// Two things make this more than a thin wrapper:
//
// 1. ENDPOINTING. Web Speech marks a result final on any short pause, so answering every final
//    means answering mid-sentence. Fragments are buffered and only flushed as a turn after
//    ENDPOINT_MS of actual silence.
// 2. BARGE-IN OVER SPEAKERS. The mic stays live while the homeowner talks so the rep can cut
//    them off, which means the mic also hears the homeowner through the speakers. Anything that
//    mostly matches what we are currently saying is discarded as echo; anything else is treated
//    as the rep interrupting and kills the audio.

// Endpointing is adaptive. A flat wait has to be long enough for your slowest mid-sentence pause,
// which then taxes every completed sentence: at a flat 1300ms it was ~65% of the delay before the
// homeowner spoke. So: flush fast when the utterance sounds finished, wait longer when the last
// word says you are still going ("...and", "...so", "um").
const ENDPOINT_MS = 700;          // sentence sounds complete
const ENDPOINT_HANGING_MS = 1500; // trailing word says you are mid-thought
const ECHO_TAIL_MS = 700;   // keep rejecting echo briefly after audio ends (speaker tail)
const ECHO_MATCH = 0.6;     // share of words that must appear in our own speech to count as echo

// Trailing words that mean a sentence is not finished, so give the rep room to keep going.
const HANGING = new Set([
  "and", "but", "so", "or", "because", "cause", "if", "when", "while", "that", "which",
  "um", "uh", "erm", "like", "well", "actually", "basically",
  "the", "a", "an", "my", "your", "our", "their", "his", "her", "its",
  "i", "we", "you", "they", "he", "she", "it",
  "is", "are", "was", "were", "do", "does", "did", "can", "could", "would", "should", "will",
  "to", "of", "for", "with", "about", "on", "in", "at", "from", "got", "get", "have", "has",
]);

function endpointDelay(text) {
  const words = String(text).toLowerCase().replace(/[^a-z0-9' ]/g, " ").trim().split(/\s+/);
  const last = words[words.length - 1];
  if (!last) return ENDPOINT_MS;
  // A very short utterance is usually the start of a thought, not the whole of it.
  if (words.length <= 2 && !/[.?!]$/.test(String(text).trim())) return ENDPOINT_HANGING_MS;
  return HANGING.has(last) ? ENDPOINT_HANGING_MS : ENDPOINT_MS;
}

// --- echo bookkeeping ---
let speakingText = "";
let speakingClearAt = 0;

function normalize(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

function markSpeaking(text) { speakingText = text || ""; speakingClearAt = 0; }
function markSpoken() { speakingClearAt = Date.now() + ECHO_TAIL_MS; }

function echoActive() {
  if (!speakingText) return false;
  if (speakingClearAt && Date.now() > speakingClearAt) { speakingText = ""; return false; }
  return true;
}

// Is this transcript just our own homeowner audio bleeding back in through the speakers?
//
// Known tradeoff: if the rep repeats the objection back verbatim ("Not interested?", the taught
// Repeat-Reassure-Resume opener) WHILE the homeowner is still saying it, this drops it. The window
// is only the clip plus ECHO_TAIL_MS and reps normally repeat after the homeowner finishes, so it
// is worth it to avoid transcribing the homeowner as the rep. Headphones remove the issue entirely.
function isEcho(text) {
  if (!echoActive()) return false;
  const spoken = normalize(speakingText);
  const words = normalize(text).split(" ").filter((w) => w.length > 2);
  if (!words.length) return true;
  const hits = words.filter((w) => spoken.includes(w)).length;
  return hits / words.length >= ECHO_MATCH;
}

export function createRecognizer({ onTurn, onInterim, onStatus, onBargeIn }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { onStatus && onStatus("no-speech-api"); return { start() {}, stop() {}, supported: false }; }
  const rec = new SR();
  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = "en-CA";

  let running = false;
  let buffer = [];
  let timer = null;
  let turnStart = 0;   // when this turn's first audio arrived, for seeking the call recording

  const flush = () => {
    timer = null;
    const text = buffer.join(" ").trim();
    const started = turnStart;
    buffer = [];
    turnStart = 0;
    if (text) onTurn && onTurn(text, { startedAt: started, endedAt: Date.now() });
  };
  const arm = (text) => {
    clearTimeout(timer);
    timer = setTimeout(flush, endpointDelay(text));
  };

  rec.onresult = (e) => {
    let interim = "";
    let heardRep = false;
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      const txt = (r[0].transcript || "").trim();
      if (!txt || isEcho(txt)) continue;
      heardRep = true;
      if (r.isFinal) buffer.push(txt);
      else interim += (interim ? " " : "") + txt;
    }
    if (!heardRep) return;
    if (!turnStart) turnStart = Date.now();
    if (isSpeaking()) onBargeIn && onBargeIn();   // rep talked over the homeowner
    // The delay is judged on everything heard so far, interim included, so a trailing "and..."
    // buys you time even before it is finalised.
    arm(buffer.concat(interim ? [interim] : []).join(" "));
    if (interim) onInterim && onInterim(buffer.concat(interim).join(" "));
  };
  rec.onerror = (e) => onStatus && onStatus("error:" + e.error);
  rec.onend = () => { if (running) { try { rec.start(); } catch (_) {} } };

  return {
    supported: true,
    start() { running = true; try { rec.start(); onStatus && onStatus("listening"); } catch (_) {} },
    stop() {
      running = false;
      clearTimeout(timer); timer = null; buffer = []; turnStart = 0;
      try { rec.stop(); } catch (_) {}
      onStatus && onStatus("idle");
    },
  };
}

// --- TTS ---
let voices = [];
function loadVoices() { voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : []; }
if (window.speechSynthesis) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}
const FEMALE = ["samantha", "karen", "moira", "tessa", "victoria", "zoe", "ava", "susan", "fiona", "serena"];
const MALE = ["alex", "daniel", "fred", "aaron", "reed", "tom", "oliver", "arthur", "gordon"];

// Matches the worker's VOICE_SPEED so the device fallback is not noticeably slower than the cloud.
const DEVICE_SPEED = 1.25;

// The named voices above are the legacy compact ones, which are reliable for guessing gender but
// are the worst-sounding on the machine. So: match gender first (getting it wrong is more jarring
// than a rougher voice), then take the best-quality voice within that group. Network voices
// (localService === false) and Siri/premium ones beat the compact defaults.
function voiceRank(v) {
  return (v.localService ? 0 : 3)
    + (/premium|enhanced|natural|siri/i.test(v.name) ? 3 : 0)
    + (/google/i.test(v.name) ? 2 : 0);
}

function pickVoice(gender) {
  if (!voices.length) loadVoices();
  const en = voices.filter((v) => /en(-|_|$)/i.test(v.lang));
  const pool = en.length ? en : voices;
  if (!pool.length) return null;
  const names = gender === "male" ? MALE : FEMALE;
  const gendered = pool.filter((v) => names.some((n) => v.name.toLowerCase().includes(n)));
  const group = gendered.length ? gendered : pool;
  return group.slice().sort((a, b) => voiceRank(b) - voiceRank(a))[0] || pool[0];
}

export function speak(text, hint = {}, onEnd) {
  if (!window.speechSynthesis) { markSpoken(); onEnd && onEnd(); return; }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice(hint.gender);
  if (v) u.voice = v;
  u.rate = Math.min(4, (hint.rate || 1.0) * DEVICE_SPEED);
  u.pitch = hint.pitch || 1.0;
  let done = false;
  const finish = () => { if (done) return; done = true; markSpoken(); onEnd && onEnd(); };
  u.onend = finish;
  u.onerror = finish;
  window.speechSynthesis.speak(u);
}

let current = null;        // the playing <audio>, so stopSpeaking() can cut it off mid-sentence
let currentFinish = null;  // its cleanup, so an interrupted clip still revokes and reports

export function isSpeaking() {
  return !!current || !!(window.speechSynthesis && window.speechSynthesis.speaking);
}

// pause() fires neither onended nor onerror, so an interrupted clip would otherwise leak its blob
// URL and never call onEnd. Barge-in makes that path the common one, so run cleanup by hand.
export function stopSpeaking() {
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  if (current) { try { current.pause(); } catch (_) {} }
  const finish = currentFinish;
  current = null; currentFinish = null;
  markSpoken();
  if (finish) finish();
}

// --- cloud voice ---
// Fetches mp3 from /api/voice and plays it; falls back to the on-device voice on any failure.
// onEnd resumes the rep's turn, so it must fire exactly once no matter which path we take.
export async function speakCloud(text, persona, onEnd) {
  stopSpeaking();
  markSpeaking(text);
  let url = null;
  let settled = false;
  const finish = () => {
    if (settled) return;
    settled = true;
    currentFinish = null;
    if (url) { URL.revokeObjectURL(url); url = null; }
    current = null;
    markSpoken();
    onEnd && onEnd();
  };
  try {
    const res = await fetch("/api/voice", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, personaId: persona.id }),
    });
    if (!res.ok) throw new Error("voice " + res.status);
    url = URL.createObjectURL(await res.blob());
    const audio = new Audio(url);
    current = audio;
    currentFinish = finish;
    audio.onended = finish;
    audio.onerror = finish;
    await audio.play();
  } catch (_) {
    if (url) { URL.revokeObjectURL(url); url = null; }
    current = null;
    if (settled) return;
    settled = true;
    speak(text, persona.voice, onEnd); // device fallback owns onEnd from here
  }
}
