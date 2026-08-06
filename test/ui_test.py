"""End-to-end UI test for the D2D trainer.

    pip3 install playwright && python3 -m playwright install chromium
    npx wrangler dev            # in another shell
    python3 test/ui_test.py

Drives a real headless Chromium against the dev server. The API routes are stubbed at the network
layer, so the loop is deterministic and no Groq/OpenAI credits are spent. The Web Speech API is
mocked too, which is what lets the real turn-taking path (endpointing, fragment merging) be tested
without a microphone.

Covers: all six routes, the landing page, study mode, the drill's reveal/score cycle, a full
roleplay including endpointing, Teach, the 13-row scorecard, save/history/delete, blind mode with
counted peeks, navigation teardown, mobile overflow, and console errors.
"""
import json, sys, re
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8787"
import os
SHOTS = os.environ.get("SHOTS", "/tmp/d2d-shots")
os.makedirs(SHOTS, exist_ok=True)

results = []
def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(f"  {'PASS' if ok else 'FAIL'}  {name}" + (f"   [{detail}]" if detail and not ok else ""))

def stub(page):
    """Stub the three API routes so the loop runs without network or credits."""
    def homeowner(route):
        route.fulfill(status=200, content_type="application/json",
                      body=json.dumps({"reply": "Not interested, I'm pretty busy right now."}))
    def coach(route):
        route.fulfill(status=200, content_type="application/json",
                      body=json.dumps({"stage": "Intro / Approach", "read": "Reflex brush-off.",
                                       "say": "Totally fair, most of your neighbours said the same.",
                                       "why": "Agree, don't validate."}))
    def grade(route):
        route.fulfill(status=200, content_type="application/json", body=json.dumps({
            "overall": 7, "result": "SOFT",
            "grades": [{"aspect": a, "score": s, "note": "note"} for a, s in [
                ("Intro / Approach", 8), ("Qualify the decision-maker", 7), ("Short story (discovery)", 6),
                ("Transition", 7), ("Presentation (smart home)", 7), ("T-chart / Pricing", 6), ("Close", 5),
                ("Objection handling", 7), ("Tonality & control", 8), ("Script adherence", 9),
                ("Reading the personality", 4), ("Pricing knowledge", 8), ("Concession discipline", 7)]],
            "wentWell": ["Strong open"], "toImprove": ["Close"], "nextRep": "Assume the sale."}))
    def voice(route):
        route.fulfill(status=200, content_type="audio/mpeg", body=b"\xff\xf3\x00\x00" * 64)
    page.route("**/api/homeowner", homeowner)
    page.route("**/api/coach", coach)
    page.route("**/api/grade", grade)
    page.route("**/api/voice", voice)

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=[
        "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"])
    ctx = browser.new_context(viewport={"width": 1440, "height": 950}, permissions=["microphone"])
    page = ctx.new_page()

    errors = []
    page.on("console", lambda m: errors.append(f"{m.type}: {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    stub(page)
    # Mock the Speech API so the REAL loop runs: endpointing, barge-in, echo rejection and all.
    page.add_init_script("""
      class MockSR {
        constructor(){ this.continuous=false; this.interimResults=false; this.lang='';
                       this._running=false; window.__sr=this; }
        start(){ this._running=true; }
        stop(){ this._running=false; }
      }
      window.SpeechRecognition = MockSR;
      window.__say = (text, isFinal) => {
        const sr = window.__sr; if (!sr || !sr.onresult) return false;
        const alt = { transcript: text };
        const res = [alt]; res.isFinal = !!isFinal;
        sr.onresult({ resultIndex: 0, results: [res] });
        return true;
      };
    """)

    # ---------- 1. landing ----------
    print("\n[1] Landing page")
    page.goto(BASE, wait_until="networkidle")
    check("h1 renders", "Practise the door" in page.inner_text("h1"))
    check("4 mode cards", page.locator(".mode").count() == 4, str(page.locator(".mode").count()))
    check("3 how-it-works steps", page.locator(".steps .step").count() == 3)
    check("nav has 5 links", page.locator("#navLinks a").count() == 5, str(page.locator("#navLinks a").count()))
    check("Chrome/mic warning present", "Chrome" in page.inner_text(".note"))
    page.screenshot(path=f"{SHOTS}/01-landing.png", full_page=True)

    # ---------- 2. routing ----------
    print("\n[2] Routing")
    for hash_, marker in [("#/script", "The script"), ("#/call", "Knock"), ("#/blind", "Knock"),
                          ("#/drill", "Rate-card drill"), ("#/calls", "Saved calls")]:
        page.goto(BASE + "/" + hash_, wait_until="networkidle")
        page.wait_for_timeout(150)
        body = page.inner_text("#screen")
        check(f"{hash_} renders", marker in body, body[:60])
    page.goto(BASE + "/#/drill", wait_until="networkidle"); page.wait_for_timeout(120)
    active = page.locator("#navLinks a.active").inner_text()
    check("nav active state follows route", active == "Drill", active)
    page.goto(BASE + "/#/nonsense", wait_until="networkidle"); page.wait_for_timeout(120)
    check("unknown hash falls back to landing", "Practise the door" in page.inner_text("#screen"))

    # ---------- 3. study ----------
    print("\n[3] Study mode")
    page.goto(BASE + "/#/script", wait_until="networkidle"); page.wait_for_timeout(150)
    check("7 stages listed", page.locator(".stage").count() == 7, str(page.locator(".stage").count()))
    check("6-step method", page.locator(".steps .step").count() == 6, str(page.locator(".steps .step").count()))
    body = page.inner_text("#screen")
    check("all 4 security ladders shown", all(k in body for k in ["WATCH", "WATCH_PRO", "SENTRY", "SENTRY_PRO"]))
    check("floor labelled", "floor $40" in body.lower())
    check("no mic needed here", page.locator("#start").count() == 0)
    page.screenshot(path=f"{SHOTS}/02-study.png", full_page=True)

    # ---------- 4. drill ----------
    print("\n[4] Drill")
    page.goto(BASE + "/#/drill", wait_until="networkidle"); page.wait_for_timeout(150)
    check("7 questions", page.locator(".qa").count() == 7, str(page.locator(".qa").count()))
    check("answers hidden initially", page.locator(".qa .a.hidden").count() == 7)
    pkg1 = page.inner_text(".pkg")
    page.click("#dReveal"); page.wait_for_timeout(120)
    check("reveal unhides all answers", page.locator(".qa .a.hidden").count() == 0)
    check("scoring buttons appear", page.locator("#dRight").count() == 1 and page.locator("#dWrong").count() == 1)
    page.click("#dRight"); page.wait_for_timeout(120)
    check("score updates after Got them all", "1/1" in page.inner_text(".drill-score"), page.inner_text(".drill-score"))
    check("answers re-hide on new card", page.locator(".qa .a.hidden").count() == 7)
    check("scoring a card deals a fresh unrevealed one", page.locator("#dReveal").count() == 1)
    page.click("#dReveal"); page.wait_for_timeout(100)
    page.click("#dWrong"); page.wait_for_timeout(120)
    check("miss counted", "1/2" in page.inner_text(".drill-score"), page.inner_text(".drill-score"))
    seen = set()
    for _ in range(12):
        seen.add(page.inner_text(".scenario")); page.click("#dNext"); page.wait_for_timeout(60)
    check("new package each time (varied scenarios)", len(seen) > 3, f"{len(seen)} distinct in 12")
    page.screenshot(path=f"{SHOTS}/03-drill.png", full_page=True)

    # ---------- 5. roleplay ----------
    print("\n[5] Roleplay")
    page.goto(BASE + "/#/call", wait_until="networkidle"); page.wait_for_timeout(200)
    check("guide visible (not blurred)", page.locator("#guideWrap.blind").count() == 0)
    check("Teach button present", page.locator("#teach").count() == 1)
    check("no peek button", page.locator("#peek").count() == 0)
    check("persona + difficulty selects", page.locator("#persona option").count() == 6 and page.locator("#difficulty option").count() == 4)
    check("call controls hidden before start",
          page.locator("#stop").is_hidden() and page.locator("#grade").is_hidden() and page.locator("#save").is_hidden())
    page.click("#start"); page.wait_for_timeout(700)
    check("homeowner speaks first", page.locator(".turn.homeowner").count() >= 1)
    check("Stop/Next appear when live", page.locator("#stop").is_visible() and page.locator("#next").is_visible())
    check("Start hides when live", page.locator("#start").is_hidden())
    check("selects lock during a call", page.locator("#persona").is_disabled())
    check("live indicator dot shown", page.locator("#status .live").count() == 1)
    # speak through the mocked recognizer: exercises endpointing for real
    check("recognizer was constructed", page.evaluate("() => !!window.__sr"))
    page.evaluate("() => window.__say('Hey there, my name is Anthony with Northwind', true)")
    page.wait_for_timeout(400)
    check("turn NOT flushed before the silence window", page.locator(".turn.rep:not(.interim)").count() == 0,
          "flushed too early")
    page.wait_for_timeout(1400)
    check("turn flushed after ~1300ms of silence", page.locator(".turn.rep:not(.interim)").count() == 1,
          str(page.locator(".turn.rep:not(.interim)").count()))
    page.wait_for_timeout(700)
    check("homeowner replied to the rep turn", page.locator(".turn.homeowner").count() >= 2,
          str(page.locator(".turn.homeowner").count()))
    # two fragments inside one silence window should merge into a single turn
    page.evaluate("() => window.__say('So who is your provider', true)")
    page.wait_for_timeout(300)
    page.evaluate("() => window.__say('and how many lines', true)")
    page.wait_for_timeout(1500)
    reps = page.locator(".turn.rep:not(.interim)").all_inner_texts()
    check("fragments inside one window merge into one turn",
          any("provider" in r and "how many lines" in r for r in reps), " | ".join(reps)[:110])
    page.click("#teach"); page.wait_for_timeout(500)
    check("Teach toggles the coach panel", page.locator("#coach").is_visible())
    check("coach shows a line to say", "neighbours" in page.inner_text("#coachBody"), page.inner_text("#coachBody")[:60])
    page.screenshot(path=f"{SHOTS}/04-roleplay.png", full_page=True)
    page.click("#stop"); page.wait_for_timeout(200)
    check("Grade/Save/Clear appear after stopping",
          page.locator("#grade").is_visible() and page.locator("#save").is_visible() and page.locator("#del").is_visible())
    check("selects unlock after stopping", not page.locator("#persona").is_disabled())

    # ---------- 6. grading overlay ----------
    print("\n[6] Grading")
    page.click("#grade"); page.wait_for_timeout(600)
    check("feedback overlay opens", page.locator("#feedback").is_visible())
    check("13 grade rows", page.locator("#fbInner .gbar").count() == 13, str(page.locator("#fbInner .gbar").count()))
    fb = page.inner_text("#fbInner")
    check("overall score shown", "7" in page.inner_text(".fb-score"))
    check("result pill shown", "SOFT" in fb)
    check("personality revealed", "they were a" in fb.lower(), fb[:80])
    check("nextRep shown", "Assume the sale" in fb)
    page.screenshot(path=f"{SHOTS}/05-grade.png", full_page=True)
    page.click("#fbClose"); page.wait_for_timeout(150)
    check("overlay closes", page.locator("#feedback").is_hidden())

    # ---------- 7. save + calls ----------
    print("\n[7] Save and history")
    page.click("#save"); page.wait_for_timeout(200)
    saved = page.evaluate("() => JSON.parse(localStorage.getItem('d2d-calls')||'[]').length")
    check("call persisted to localStorage", saved == 1, str(saved))
    page.goto(BASE + "/#/calls", wait_until="networkidle"); page.wait_for_timeout(200)
    check("history lists the call", page.locator(".call").count() == 1)
    check("trend bar rendered", page.locator(".trend div").count() == 1)
    hb = page.inner_text("#screen")
    check("weakest aspect surfaced", "weakest aspect" in hb, hb[:80])
    check("weakest is the lowest scorer", "Reading the personality" in hb)
    page.screenshot(path=f"{SHOTS}/06-calls.png", full_page=True)
    page.click(".call button[data-del]"); page.wait_for_timeout(200)
    check("delete removes the call", page.locator(".call").count() == 0)
    check("empty state returns", "Nothing saved yet" in page.inner_text("#screen"))

    # ---------- 8. blind mode ----------
    print("\n[8] Blind mode")
    page.goto(BASE + "/#/blind", wait_until="networkidle"); page.wait_for_timeout(200)
    check("guide is blurred", page.locator("#guideWrap.blind").count() == 1)
    check("peek button present", page.locator("#peek").count() == 1)
    check("peek hint is readable, not blurred", page.evaluate("() => getComputedStyle(document.querySelector('.peek-hint')).filter") in ("none",""))
    check("Teach is gone", page.locator("#teach").count() == 0)
    check("blind pill shown", "blind mode" in page.inner_text("#screen").lower())
    blur = page.evaluate("() => getComputedStyle(document.querySelector('#guideWrap > div:not(.peek-bar):not(.peek-hint)')).filter")
    check("blur actually applied in CSS", "blur" in blur, blur)
    check("peek counter starts at 0", page.inner_text("#peekCount").lower() == "0 peeks")
    page.dispatch_event("#peek", "mousedown"); page.wait_for_timeout(120)
    check("peeking unblurs", page.locator("#guideWrap.peeking").count() == 1)
    unblur = page.evaluate("() => getComputedStyle(document.querySelector('#guideWrap > div:not(.peek-bar):not(.peek-hint)')).filter")
    check("blur removed while peeking", unblur in ("none", ""), unblur)
    check("peek counted", page.inner_text("#peekCount").lower() == "1 peek", page.inner_text("#peekCount"))
    page.dispatch_event("#peek", "mouseup"); page.wait_for_timeout(120)
    check("re-blurs on release", page.locator("#guideWrap.peeking").count() == 0)
    page.dispatch_event("#peek", "mousedown"); page.wait_for_timeout(80)
    page.dispatch_event("#peek", "mouseup"); page.wait_for_timeout(80)
    check("second peek counted", page.inner_text("#peekCount").lower() == "2 peeks", page.inner_text("#peekCount"))
    page.screenshot(path=f"{SHOTS}/07-blind.png", full_page=True)
    page.click("#start"); page.wait_for_timeout(700)
    check("blind call runs", page.locator(".turn.homeowner").count() >= 1)
    check("peek count resets when a new call starts", page.inner_text("#peekCount").lower() == "0 peeks",
          page.inner_text("#peekCount"))
    # peek twice DURING the call, then speak, so the grade has something to report
    for _ in range(2):
        page.dispatch_event("#peek", "mousedown"); page.wait_for_timeout(80)
        page.dispatch_event("#peek", "mouseup"); page.wait_for_timeout(80)
    check("in-call peeks counted", page.inner_text("#peekCount").lower() == "2 peeks", page.inner_text("#peekCount"))
    page.evaluate("() => window.__say('Hi, Anthony with Northwind here', true)")
    page.wait_for_timeout(1500)
    check("blind mode still hides stage tracking", page.locator(".stage.current").count() == 0)
    page.wait_for_timeout(500)
    page.click("#stop"); page.wait_for_timeout(150)
    page.click("#grade"); page.wait_for_timeout(700)
    check("blind grade reports peeks", "peeked at the script 2 times" in page.inner_text("#fbInner"),
          page.inner_text("#fbInner")[:140])
    page.click("#fbClose"); page.wait_for_timeout(100)
    page.click("#save"); page.wait_for_timeout(150)
    page.goto(BASE + "/#/calls", wait_until="networkidle"); page.wait_for_timeout(200)
    ct = page.inner_text(".call").lower()
    check("blind run tagged in history", "blind" in ct and "2 peeks" in ct, ct[:90])
    check("rep turn count is singular-correct", "1 rep turn " in ct or "1 rep turn\u00b7" in ct.replace(" ",""), ct[:90])

    # ---------- 9. navigation teardown ----------
    print("\n[9] Navigation safety")
    page.goto(BASE + "/#/call", wait_until="networkidle"); page.wait_for_timeout(150)
    page.click("#start"); page.wait_for_timeout(600)
    page.goto(BASE + "/#/drill", wait_until="networkidle"); page.wait_for_timeout(400)
    check("status cleared after leaving a live call", page.inner_text("#status").strip() == "",
          repr(page.inner_text("#status")))
    check("no audio still playing", page.evaluate("() => document.querySelectorAll('audio').length === 0 || [...document.querySelectorAll('audio')].every(a=>a.paused)"))
    page.goto(BASE + "/#/call", wait_until="networkidle"); page.wait_for_timeout(200)
    check("returning to call resets to idle", page.locator("#start").is_visible() and page.locator("#stop").is_hidden())
    check("conversation cleared on re-entry", page.locator(".turn").count() == 0)

    # ---------- 9b. adaptive endpointing ----------
    print("\n[9b] Adaptive endpointing")
    page.goto(BASE + "/#/call", wait_until="networkidle"); page.wait_for_timeout(200)
    page.click("#start"); page.wait_for_timeout(800)
    # a finished-sounding sentence should flush on the SHORT window (~700ms)
    page.evaluate("() => window.__say('Who is your current provider', true)")
    page.wait_for_timeout(950)
    check("complete sentence flushes on the short window",
          page.locator(".turn.rep:not(.interim)").count() == 1,
          str(page.locator(".turn.rep:not(.interim)").count()))
    page.wait_for_timeout(900)
    before = page.locator(".turn.rep:not(.interim)").count()
    # a trailing conjunction should NOT flush that fast
    page.evaluate("() => window.__say('I was going to say that we also do security and', true)")
    page.wait_for_timeout(950)
    check("hanging sentence waits longer",
          page.locator(".turn.rep:not(.interim)").count() == before,
          "flushed too early on a trailing 'and'")
    page.wait_for_timeout(900)
    check("hanging sentence flushes eventually",
          page.locator(".turn.rep:not(.interim)").count() == before + 1)
    page.click("#stop"); page.wait_for_timeout(200)

    # ---------- 9c. call detail + audio ----------
    print("\n[9c] Call detail view")
    page.evaluate("() => localStorage.removeItem('d2d-calls')")
    page.goto(BASE + "/#/call", wait_until="networkidle"); page.wait_for_timeout(250)
    page.click("#start"); page.wait_for_timeout(900)
    page.evaluate("() => window.__say('Hey there, Anthony with Northwind', true)")
    page.wait_for_timeout(1100)
    page.wait_for_timeout(900)
    page.click("#stop"); page.wait_for_timeout(400)
    page.click("#grade"); page.wait_for_timeout(700)
    page.click("#fbClose"); page.wait_for_timeout(150)
    page.click("#save"); page.wait_for_timeout(900)
    saved = page.evaluate("() => JSON.parse(localStorage.getItem('d2d-calls')||'[]')")
    check("call saved with personaId", bool(saved and saved[0].get("personaId")), str(saved[0].keys() if saved else None))
    check("rep turn carries an audio offset", any("t" in t for t in saved[0]["conversation"] if t["role"]=="rep"),
          str(saved[0]["conversation"]))
    page.goto(BASE + "/#/calls", wait_until="networkidle"); page.wait_for_timeout(250)
    check("row links into the detail view", page.locator(".call-open").count() == 1)
    bar_w = page.evaluate("() => { const d=document.querySelector('.trend div'); return d ? Math.round(d.getBoundingClientRect().width) : -1; }")
    check("single trend bar is not a full-width slab", 0 < bar_w <= 40, f"{bar_w}px")
    page.click(".call-open"); page.wait_for_timeout(600)
    check("detail route reached", "#/calls/" in page.url, page.url)
    body = page.inner_text("#screen")
    check("detail shows the transcript", "Anthony with Northwind" in body)
    check("detail shows the grading", "Script adherence" in body)
    check("detail shows who was at the door", "who was at the door" in body.lower())
    check("detail reveals the personality", "personality:" in body.lower(), body[:90])
    check("13 grade bars in detail", page.locator("#screen .gbar").count() == 13, str(page.locator("#screen .gbar").count()))
    check("homeowner lines have a Play button", page.locator("[data-say]").count() >= 1)
    check("Calls stays the active nav item", page.locator("#navLinks a.active").inner_text() == "Calls")
    page.wait_for_timeout(900)
    has_player = page.locator("#callAudio").count()
    check("recorded audio player rendered", has_player == 1, f"audio elements: {has_player}")
    if has_player:
        check("player has a source", bool(page.evaluate("() => document.getElementById('callAudio').src")))
        check("rep turn exposes a seek button", page.locator("[data-seek]").count() >= 1)
    voice_reqs = []
    page.on("request", lambda r: voice_reqs.append(r.post_data) if "/api/voice" in r.url else None)
    page.click("[data-say]"); page.wait_for_timeout(900)
    check("homeowner replay calls /api/voice", len(voice_reqs) == 1, f"{len(voice_reqs)} requests")
    if voice_reqs:
        body = json.loads(voice_reqs[0])
        check("replay sends the stored line", "Not interested" in body.get("text", ""), body.get("text", "")[:50])
        check("replay sends a real personaId", body.get("personaId") in
              ["skeptical","busy","friendly","price","gatekeeper","renter"], str(body.get("personaId")))
    page.goto(BASE + "/#/calls/nope-not-real", wait_until="networkidle"); page.wait_for_timeout(250)
    check("unknown call id handled", "not found" in page.inner_text("#screen").lower())

    # ---------- 10. responsive ----------
    print("\n[10] Responsive")
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(BASE + "/#/calls", wait_until="networkidle"); page.wait_for_timeout(200)
    detail_hash = page.evaluate("() => { const a=document.querySelector('.call-open'); return a ? a.getAttribute('href') : '#/calls'; }")
    for h in ["#/", "#/script", "#/call", "#/drill", "#/calls", detail_hash]:
        page.goto(BASE + "/" + h, wait_until="networkidle"); page.wait_for_timeout(150)
        ow = page.evaluate("() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1")
        check(f"{h} no horizontal overflow at 390px", not ow)
    page.screenshot(path=f"{SHOTS}/08-mobile.png", full_page=True)
    page.set_viewport_size({"width": 1440, "height": 950})

    # ---------- console ----------
    print("\n[11] Console")
    real = [e for e in errors if "favicon" not in e.lower()]
    check("no console/page errors", len(real) == 0, "; ".join(real[:4]))

    browser.close()

passed = sum(1 for _, ok, _ in results if ok)
print(f"\n{'='*62}\n{passed}/{len(results)} passed")
fails = [(n, d) for n, ok, d in results if not ok]
if fails:
    print("\nFAILURES:")
    for n, d in fails: print(f"  - {n}   {d}")
sys.exit(1 if fails else 0)
