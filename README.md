# D2D Sales Trainer

A voice roleplay for practising a door-to-door sales pitch. You pitch out loud, an AI plays a
realistic homeowner and talks back in voice, and at the end you get a graded scorecard against the
pitch stages and the rubric. Cloudflare Worker + Groq + browser speech.

**Northwind is a fictional carrier and the pitch is written for this project.** Everything the
trainer teaches and grades against lives in `public/script.js` and `public/pricing.js`, so pointing
it at a real pitch and a real rate card means editing those two files and nothing else.

## What it does
- **Pick a persona + difficulty**, hit **Knock & start**. The homeowner opens the door and speaks.
- **Pitch with your mic** (Chrome only, no typing fallback). Your mic stays live even while the
  homeowner talks, so you can cut them off like a real door.
- **Read the personality.** Each run draws a hidden type (Driver / Analytical / Amiable /
  Expressive) that changes how they behave. Spotting it is graded, and revealed afterwards.
- **End & grade** scores 13 aspects 0-10: all 7 stages, objection handling, tonality, script
  adherence, reading the personality, plus pricing knowledge and concession discipline against the
  real rate card. You get notes, an overall grade, a BOOKED/SOFT/DEAD result and the one fix to
  make next.
- **Save it and click back in** for the full transcript, the scorecard, your own recorded audio,
  and any homeowner line replayed on demand.

## Run it
```
cd d2d-sales-trainer
npx wrangler dev        # http://localhost:8787  (reads .dev.vars)
```
Needs a Groq API key in `.dev.vars` (free: https://console.groq.com/keys). If you ran this next to
the glide project it's already seeded from there. See `.dev.vars.example` for the full list.

### Homeowner voice
The voice is picked server-side, so nothing in the browser holds a key:

| `VOICE_PROVIDER` | Uses | Notes |
| --- | --- | --- |
| `elevenlabs` | `eleven_flash_v2_5` | ~75ms generation. Needs `ELEVENLABS_API_KEY` **and** a voice id per persona in `personas.js`. |
| `openai` | `gpt-4o-mini-tts` | Needs `OPENAI_API_KEY`. Steers delivery per persona via the `instructions` field. |
| `device` | browser `SpeechSynthesis` | Free, instant, audibly synthetic. |

Leave `VOICE_PROVIDER` unset to use whichever key is configured, preferring ElevenLabs. If a cloud
call fails for any reason (bad key, quota, network) the browser falls back to the on-device voice
so a run never goes silent mid-door.

Voice ids are per-account, so `personas.js` carries six ids mapped to the personas. If you use a
different ElevenLabs account, re-map them:
```
curl -s "https://api.elevenlabs.io/v2/voices?page_size=100" \
  -H "xi-api-key: $ELEVENLABS_API_KEY" | python3 -m json.tool | grep -E '"(voice_id|name)"'
```
A missing or wrong id returns 502 and the app falls back to the on-device voice.

## Deploy (publishes to a *.workers.dev URL)
```
npx wrangler deploy
for k in GROQ_API_KEY OPENAI_API_KEY ELEVENLABS_API_KEY; do
  grep "^$k" .dev.vars | cut -d= -f2- | tr -d '"' | npx wrangler secret put "$k"
done
```
`VOICE_PROVIDER` is not a secret; put it in `[vars]` in `wrangler.toml` if you want to pin it in
production. Deploy is a publish step, run it yourself when you want it live.

## Layout
- `public/index.html` + `app.js` - shell and hash router across the six screens.
- `public/screens.js` - landing, Script (study), Drill, Calls.
- `public/call.js` - the rep<->homeowner loop, used by both Roleplay and Blind.
- `public/style.css` - the design system (tokens, components).
- `public/store.js` - saved calls (localStorage).
- `public/audio.js` - recording your side of the call + IndexedDB storage (last 20 calls).
- `public/speech.js` - mic (Web Speech STT) + homeowner voice (cloud TTS, on-device fallback).
- `test/ui_test.py` - 111-check end-to-end browser test (see Testing below).
- `public/script.js` - the Northwind pitch stages (the on-screen guide + prompt context).
- `public/personas.js` - homeowner personas (behavior + TTS voice hints).
- `public/prompt.js` - homeowner roleplay + grading prompts, driven by `TRAINING_NOTES`.
- `worker/index.js` - `/api/homeowner` + `/api/grade` (Groq) + `/api/voice` (TTS), keys hidden.

## The four modes
| Mode | Route | What it's for |
| --- | --- | --- |
| Script | `#/script` | Read the whole pitch, the objection method, concession discipline, tonality. No mic. |
| Roleplay | `#/call` | Live call with the guide up, stage tracking, price alerts and Teach coaching. |
| Blind | `#/blind` | Same call with all four crutches blurred. Peeking is allowed but counted and graded. |
| Drill | `#/drill` | Rate-card flashcards: opening price, floor, rungs, multi-line and autopay discounts. Self-scored. |
| Calls | `#/calls` | Score trend, weakest aspect, and every saved run. Click one for the full detail. |

## Testing
```
pip3 install playwright && python3 -m playwright install chromium
npx wrangler dev          # in another shell
python3 test/ui_test.py     # 111 browser checks
python3 test/prompt_test.py  # 9 prompt-shape checks, no network
```
Drives headless Chromium against the dev server. API routes are stubbed at the network layer, so
runs are deterministic and cost nothing. The Web Speech API is mocked, which is what lets the real
turn-taking path (endpointing, fragment merging) be tested without a microphone.

## Known TODOs
- Tune the endpointing windows in `speech.js` (`ENDPOINT_MS` 700ms / `ENDPOINT_HANGING_MS` 1500ms)
  by feel: how long a pause ends your turn.
- A/B the ElevenLabs voices against the OpenAI ones by ear and keep the better set.
- Fill in what the security packages (WATCH / WATCH_PRO / SENTRY / SENTRY_PRO) actually contain, so the
  drill can test kit knowledge and not just the price ladders.
