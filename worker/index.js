// D2D Sales Trainer worker. Three endpoints, all proxying an upstream API with the key hidden:
//   POST /api/homeowner  { conversation:[{role:"rep"|"homeowner",text}], persona, difficulty } -> { reply }
//   POST /api/grade      { transcript }                                                        -> graded JSON
//   POST /api/voice      { text, personaId }                                                   -> audio/mpeg
// Everything else is served from the static assets (the training UI). Mic is allowed on the app.
// Every request, page or API, needs the TRAINER_PASSWORD secret first.
import { homeownerPrompt, gradePrompt, coachPrompt } from "../public/prompt.js";
import { PERSONA_MAP } from "../public/personas.js";

// HTTP Basic sign-in against the TRAINER_PASSWORD secret; any username. No secret set means nobody gets in.
async function signedIn(request, env) {
  if (!env.TRAINER_PASSWORD) return false;
  const [scheme, value] = (request.headers.get("authorization") || "").split(" ");
  if (!/^basic$/i.test(scheme) || !value) return false;
  let given;
  try { given = atob(value); } catch { return false; }
  given = given.slice(given.indexOf(":") + 1);
  const hash = async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [a, b] = await Promise.all([hash(given), hash(env.TRAINER_PASSWORD)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

// A browser that is signed in sends the password along with requests other sites trigger. Refuse those.
const fromAnotherSite = (request) => /^(cross-site|same-site)$/.test(request.headers.get("sec-fetch-site") || "") &&
  request.method !== "GET";

export default {
  async fetch(request, env) {
    // The whole site is private, so no path is checked here and no new route can be left open.
    if (!(await signedIn(request, env))) {
      return new Response("Sign in needed.", {
        status: 401,
        headers: { "www-authenticate": 'Basic realm="Sales trainer"', "cache-control": "no-store" },
      });
    }
    if (fromAnotherSite(request)) return json({ error: "Not allowed." }, 403);
    const res = await routes(request, env);
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  },
};

async function routes(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/homeowner") {
      if (request.method !== "POST") return withMic(json({ error: "POST only" }, 405));
      return withMic(await handleHomeowner(request, env));
    }
    if (url.pathname === "/api/grade") {
      if (request.method !== "POST") return withMic(json({ error: "POST only" }, 405));
      return withMic(await handleGrade(request, env));
    }
    if (url.pathname === "/api/coach") {
      if (request.method !== "POST") return withMic(json({ error: "POST only" }, 405));
      return withMic(await handleCoach(request, env));
    }
    if (url.pathname === "/api/voice") {
      if (request.method !== "POST") return withMic(json({ error: "POST only" }, 405));
      return withMic(await handleVoice(request, env));
    }
    return withMic(await env.ASSETS.fetch(request));
}

async function handleHomeowner(request, env) {
  const d = await readJson(request);
  const persona = PERSONA_MAP[d.persona] || PERSONA_MAP.skeptical;
  const difficulty = d.difficulty || "normal";
  const convo = Array.isArray(d.conversation) ? d.conversation.slice(-24) : [];
  const messages = [{ role: "system", content: homeownerPrompt({ persona, difficulty, setup: d.setup }) }];
  for (const m of convo) messages.push({ role: m.role === "rep" ? "user" : "assistant", content: String(m.text || "") });
  if (messages.length === 1) messages.push({ role: "user", content: "(the rep just knocked; you opened the door)" });
  try {
    const reply = await groq(env, { messages, temperature: 0.85, max_tokens: 120 });
    return json({ reply: (reply || "").replace(/^["']|["']$/g, "").trim() || "Sorry, what was that?" });
  } catch (_) {
    return json({ reply: "" , error: "upstream" }, 502);
  }
}

async function handleGrade(request, env) {
  const d = await readJson(request);
  const transcript = String(d.transcript || "").slice(-8000);
  try {
    const content = await groq(env, {
      messages: [
        { role: "system", content: gradePrompt(d.setup) },
        { role: "user", content: transcript || "(no conversation)" },
      ],
      temperature: 0.2,
      json: true,
      model: GRADE_MODEL,
    });
    return json(parseJson(content) || {});
  } catch (_) {
    return json({ error: "upstream" }, 502);
  }
}

// Live coaching mid-call. Uses the grading model: the rep is reading this and acting on it, so a
// wrong read costs more than the extra second it takes to generate.
async function handleCoach(request, env) {
  const d = await readJson(request);
  const persona = PERSONA_MAP[d.persona] || PERSONA_MAP.skeptical;
  const convo = Array.isArray(d.conversation) ? d.conversation.slice(-12) : [];
  if (!convo.length) return json({ error: "no_conversation" }, 400);
  const transcript = convo.map((m) => (m.role === "rep" ? "Rep: " : "Homeowner: ") + String(m.text || "")).join("\n");
  try {
    const content = await groq(env, {
      messages: [
        { role: "system", content: coachPrompt({ persona, setup: d.setup }) },
        { role: "user", content: transcript },
      ],
      temperature: 0.3,
      json: true,
      model: GRADE_MODEL,
    });
    return json(parseJson(content) || {});
  } catch (_) {
    return json({ error: "upstream" }, 502);
  }
}

// Homeowner voice. Returns mp3 bytes so the browser just plays them; on any failure it returns
// JSON with a reason and the browser falls back to the on-device voice rather than going silent.
// Replies are already capped at 120 tokens upstream, so this cap is a guard, not a feature.
const VOICE_MAX_CHARS = 600;
// Global words-per-minute multiplier on top of each persona's own rate, so the relative pacing
// between personas survives (Busy Priya stays faster than Skeptical Dave).
const VOICE_SPEED = 1.25;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

async function handleVoice(request, env) {
  const d = await readJson(request);
  const text = String(d.text || "").trim().slice(0, VOICE_MAX_CHARS);
  if (!text) return json({ error: "bad_text" }, 400);
  const persona = PERSONA_MAP[d.personaId] || PERSONA_MAP.skeptical;
  const provider = pickProvider(env);
  if (provider === "device") return json({ error: "no_provider" }, 503);
  let res;
  try {
    res = provider === "elevenlabs"
      ? await elevenLabsSpeech(env, text, persona)
      : await openaiSpeech(env, text, persona);
  } catch (_) {
    return json({ error: "provider_error", provider }, 502);
  }
  if (!res.ok) {
    const code = res.status === 401 || res.status === 403 ? "provider_auth"
      : res.status === 429 ? "provider_quota"
      : "provider_error";
    return json({ error: code, provider, status: res.status }, 502);
  }
  return new Response(res.body, {
    status: 200,
    headers: { "content-type": "audio/mpeg", "cache-control": "no-store", "x-voice-provider": provider },
  });
}

// VOICE_PROVIDER pins a provider; otherwise use whichever key is configured. A pinned provider
// with no key falls through rather than hard-failing, so a typo degrades instead of breaking.
function pickProvider(env) {
  const want = String(env.VOICE_PROVIDER || "").trim().toLowerCase();
  if (want === "device") return "device";
  if (want === "elevenlabs" && env.ELEVENLABS_API_KEY) return "elevenlabs";
  if (want === "openai" && env.OPENAI_API_KEY) return "openai";
  if (env.ELEVENLABS_API_KEY) return "elevenlabs";
  if (env.OPENAI_API_KEY) return "openai";
  return "device";
}

// Flash v2.5: ~75ms generation. A homeowner who answers instantly reads as more real than a
// better-sounding one who pauses first.
function elevenLabsSpeech(env, text, persona) {
  const v = (persona.voice && persona.voice.elevenlabs) || {};
  if (!v.voiceId) return Promise.resolve(new Response(null, { status: 400 }));
  // ElevenLabs caps voice_settings.speed at 1.2.
  const settings = { ...v.settings, speed: clamp((v.settings?.speed ?? 1) * VOICE_SPEED, 0.7, 1.2) };
  return fetch(`https://api.elevenlabs.io/v1/text-to-speech/${v.voiceId}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": env.ELEVENLABS_API_KEY, "content-type": "application/json" },
    body: JSON.stringify({ text, model_id: "eleven_flash_v2_5", voice_settings: settings }),
  });
}

// gpt-4o-mini-tts takes an instructions string that steers tone and pace per request, which is
// what lets one model play six different people at a door.
function openaiSpeech(env, text, persona) {
  const v = (persona.voice && persona.voice.openai) || {};
  return fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: { authorization: `Bearer ${env.OPENAI_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: "gpt-4o-mini-tts",
      input: text,
      voice: v.voice || "alloy",
      ...(v.instructions ? { instructions: v.instructions } : {}),
      speed: clamp(VOICE_SPEED * (persona.voice?.rate || 1), 0.25, 4),
      response_format: "mp3",
    }),
  });
}

// Homeowner replies run on the fast small model because the rep is waiting mid-conversation.
// Grading runs once at the end, so it uses the bigger model: the 8b one silently dropped rows
// from the 11-aspect scorecard and misread the pricing rubric.
const CHAT_MODEL = "llama-3.1-8b-instant";
const GRADE_MODEL = "llama-3.3-70b-versatile";

async function groq(env, { messages, temperature, max_tokens, json: wantJson, model }) {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${env.GROQ_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: model || CHAT_MODEL,
      temperature: temperature ?? 0.6,
      ...(max_tokens ? { max_tokens } : {}),
      ...(wantJson ? { response_format: { type: "json_object" } } : {}),
      messages,
    }),
  });
  const raw = await res.json();
  return raw.choices && raw.choices[0] ? raw.choices[0].message.content : "";
}

async function readJson(request) {
  try { return await request.json(); } catch { return {}; }
}
function parseJson(s) {
  try { return JSON.parse(s); } catch {}
  const m = String(s).match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch {} }
  return null;
}
function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });
}
// Allow the microphone on the app pages.
function withMic(res) {
  const h = new Headers(res.headers);
  h.set("Permissions-Policy", "microphone=(self)");
  return new Response(res.body, { status: res.status, headers: h });
}
