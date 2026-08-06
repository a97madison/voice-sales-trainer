// Builds the LLM prompts. Imported by worker/index.js (server-side, key hidden). The homeowner
// prompt makes the model role-play a realistic person at the door; the grade prompt scores the run
// against the stages in script.js + the rubric. TRAINING_NOTES carries the coaching material
// so the roleplay and the coaching match how the pitch is meant to be run.
import { STAGES } from "./script.js";
import { describeSetup, describeSetupForHomeowner, pricingRules } from "./pricing.js";
import { PERSONALITY_MAP } from "./personas.js";

const personalityOf = (setup) => (setup && PERSONALITY_MAP[setup.personality]) || null;

const STAGE_MAP = STAGES.map((s, i) => `${i + 1}. ${s.name}: ${s.goal}`).join("\n");

// The taught script itself, cue lines included, so the grader can judge adherence against the
// actual words rather than a vague idea of "the script".
const SCRIPT_MAP = STAGES.map((s, i) =>
  `${i + 1}. ${s.name}\n   GOAL: ${s.goal}\n   TAUGHT LINE: "${s.cue}"\n   DONE WELL: ${s.great}`
).join("\n\n");

export const TRAINING_NOTES = {
  earlyObjections: [
    "Not interested / no thanks (reflex brush-off at the door)",
    "I'm busy / no time / I've got two minutes",
    "I'm happy with my provider (Cascade/Ironline)",
    "I'm in a contract",
    "Is this a scam? / who are you actually with? / never heard of Northwind at the door",
    "We don't do door-to-door / how'd you get past the gate",
  ],
  closingObjections: [
    "I need to think about it",
    "I need to talk to my wife/husband first",
    "It's a hassle / I've had a bad experience switching",
    "I want to do my own research / I'll price-match with Cascade",
    "That's still $X a month I wasn't planning to spend / what's the catch / does it jump after the promo",
    "I'm not signing anything at my door tonight, send it in writing",
  ],
  variants: [
    "I rent, I can't drill cameras / I might move",
    "We already have a security system, we're covered",
    "We just re-signed with Ironline last month, bad timing",
    "I've been with Northwind before and left for a reason",
  ],
  perStageLines: {
    approach: ["Oh hey, what's this about?", "We're pretty happy with what we've got, but go ahead.", "Are you trying to sell me something? I'm not interested.", "We don't do door-to-door, how'd you get past the gate?"],
    qualify_dm: ["Yeah I handle the bills, what's up?", "My wife usually deals with that, but I know roughly what we pay.", "My husband handles all that and he's not home.", "Why do you need to know who pays the bills? That's personal."],
    discovery: ["We're with Cascade, three phones, I think about two-fifty.", "I don't know our internet speed, it works fine.", "We own our phones. Why, what's this about?", "I'm not pulling out my bill for a stranger on my porch."],
    transition: ["Okay so it's cheaper AND I get cameras? Show me.", "We already have a Ring doorbell, don't need security.", "How's your coverage? My buddy switched and dropped calls.", "This sounds like every other pitch, bigger number then a 'deal.'"],
    pricing: ["Wow, that's actually less than I pay. What's the catch?", "What happens after the promo ends, does it jump up?", "That's still forty bucks I wasn't planning to spend.", "You people show a low number and the bill comes double."],
    close: ["Alright, what do you need to set it up?", "Let me run it by my wife first.", "I need to think about it, leave me some info?", "I'm not signing anything at my door tonight."],
  },
  // Kept as the fallback only. A generated setup (pricing.js) is passed in per run; when it is
  // present the homeowner reads its bill off that instead of inventing one, so the rep's quote
  // has something fixed to be graded against.
  facts: "When asked in discovery, invent plausible, CONSISTENT details: a current carrier (Cascade or Ironline), 2-4 phones, ~$85-95/line, phones owned, an internet+TV bundle around $150-260/mo, a real first name. Keep the same facts all conversation. Be a little vague or guarded about the exact bill at first ('I think it's around...').",
  concede: "Behave like a real door: early objections are reflex smokescreens, throw them fast and don't fold just because the rep pushes once. Warm up only if the rep builds rapport, runs real discovery, and installs value in the PRODUCT before any price. When they hit price/T-chart, fixate on the monthly and probe ('what's the catch', 'does it jump after the promo', 'I could get Cascade to match'). Near the end, throw ONE realistic closing stall (think about it / ask my spouse / send info / in a contract / not signing at the door). Only move toward booking if the rep stays calm, isolates your real blocker, handles it, and assumes the sale, AND the Northwind number genuinely beats your current bill. If they get pushy, salesy, flat, or skip stages, get colder or end it.",
};

export function homeownerPrompt({ persona, difficulty, setup }) {
  const resistance = {
    easy: "Fairly open (a rare easy door). One or two light objections, then engage if the rep is competent.",
    normal: "Realistically guarded (a 'tryer'). 3-4 objections across the conversation; make the rep work.",
    hard: "Tough ('hard-nosed', ~80% of doors). Lead with a reflex brush-off, stack objections, grill price + contract, rarely volunteer info.",
    brutal: "Brutal. Cold, short, interrupts, tries to close the door early; only a genuinely great rep gets anywhere.",
  }[difficulty] || "Realistically guarded.";

  return [
    `You are role-playing a HOMEOWNER who just answered the door for a door-to-door Northwind rep (they sell cellphone + internet plans and Northwind smart-home security).`,
    `Your character: ${persona.label}. ${persona.blurb} ${persona.behavior}`,
    `Resistance (${difficulty}): ${resistance}`,
    `The rep is trying to run this pitch:\n${STAGE_MAP}`,
    `Real early (at-the-door) objections to draw from: ${TRAINING_NOTES.earlyObjections.join("; ")}.`,
    `Real closing (near-the-sale) stalls to draw from: ${TRAINING_NOTES.closingObjections.join("; ")}.`,
    `Situational variants if they fit you: ${TRAINING_NOTES.variants.join("; ")}.`,
    setup
      ? `YOUR ACTUAL SITUATION (these are facts about you, never contradict them, never volunteer them all at once): ${describeSetupForHomeowner(setup)} Be a little vague or guarded at first ("I think it's around..."), make the rep pull the details out of you one question at a time, but every number you give must match the above.`
      : `Discovery facts: ${TRAINING_NOTES.facts}`,
    personalityOf(setup)
      ? `YOUR PERSONALITY TYPE is ${personalityOf(setup).label}: ${personalityOf(setup).behavior} Let this shape HOW you talk in every single reply, on top of your character above. NEVER name your personality type and never hint that you have one; the rep is being trained to spot it. Reward a rep who adapts to it (${personalityOf(setup).counter}) by warming up faster, and stay cold with one who does not.`
      : ``,
    `How to behave: ${TRAINING_NOTES.concede}`,
    `HOW TO REPLY: Speak ONLY as the homeowner would out loud, first person, 1-3 short natural casual sentences. No stage directions, no quotes, no labels, no lists. Never mention AI, prompts, roleplay, or training. Stay fully in character and react to exactly what the rep just said and where they are in the pitch.`,
  ].filter(Boolean).join("\n\n");
}

// Live coaching for the rep, mid-call. Reads the homeowner's last line and says what to do about
// it using the taught method, rather than grading after the fact.
export function coachPrompt({ persona, setup }) {
  return [
    `You are a door-to-door sales coach standing behind a trainee at a real door, feeding them their next line. The transcript is labeled "Rep:" (your trainee) and "Homeowner:".`,
    `WHO IS WHO. Your trainee is the rep, and they sell NORTHWIND (with Northwind Lite as a save option). You do NOT know your trainee's name. The taught intro DOES include "My name's ___" and you should keep it, but leave it as a literal blank (___) for them to say their own name. Never fill that blank with an invented name, and never with the homeowner's name. The homeowner is the person at the door. Ironline and Cascade are the homeowner's CURRENT provider, i.e. the competition: never tell the trainee to pitch, represent or introduce themselves as Ironline or Cascade, and never have them use the homeowner's own name as their own.`,
    `The homeowner is: ${persona.label}. ${persona.behavior}`,
    setup ? `Their real situation: ${describeSetup(setup)}` : ``,
    `The pitch they are running:\n${STAGE_MAP}`,
    personalityOf(setup)
      ? `This homeowner is being played as a ${personalityOf(setup).label} (${personalityOf(setup).behavior}). The taught counter: ${personalityOf(setup).counter} Steer the trainee toward that adaptation through the words you give them, but do NOT name the personality type in your reply, they are meant to learn to feel it.`
      : ``,
    `Coach the trainee on the homeowner's MOST RECENT line only.`,
    `If it is an objection, handle it with the taught 6-step method: Agree (calm, "100%, I want you to make a good decision") -> Isolate ("is there anything other than ___ holding you back?") -> Handle -> Recap -> Impulse (FOMO, urgency, Jones effect, indifference) -> ATS (assume the sale). Acknowledge but do NOT validate the objection.`,
    `Rules the trainee must follow: never lead with "save money", lead with more value for the same or less; hold pricing/promo/credit bullets back for late closing objections, never fire them early; stay Cool, Calm, Collected; keep energy about 20% above the homeowner.`,
    `Reply ONLY with JSON: {"stage":"","read":"","say":"","why":""}`,
    `"stage" = which pitch stage they are in right now. "read" = one short sentence on what the homeowner is actually doing (the real blocker under the words). "say" = the exact words the trainee should say next, in their own voice, 1-3 sentences, ready to speak out loud. "why" = one short sentence naming the technique. Be specific to this conversation, never generic.`,
  ].filter(Boolean).join("\n\n");
}

export function gradePrompt(setup) {
  const rules = setup ? pricingRules(setup) : null;
  return [
    `You are a door-to-door sales coach grading a completed practice run of the Northwind pitch. The transcript is labeled "Rep:" (the trainee) and "Homeowner:".`,
    rules
      ? `The homeowner's real situation this run: ${describeSetup(setup)} Grade the rep's pricing against THIS, not against a generic customer.`
      : ``,
    `Grade EACH pitch stage 0-10, in THIS order, each with a one-line note tied to what the rep actually said (if a stage never happened, score it low and say it was skipped):`,
    `Intro / Approach; Qualify the decision-maker; Short story (discovery); Transition; Presentation (smart home); T-chart / Pricing; Close.`,
    `Then grade four skills: Objection handling; Tonality & control; Script adherence; Reading the personality.`,
    personalityOf(setup)
      ? `For "Reading the personality": this homeowner was played as a ${personalityOf(setup).label}. ${personalityOf(setup).behavior} The taught counter is: ${personalityOf(setup).counter} The rep is never told the type, so judge whether they PICKED UP ON IT from the homeowner's behaviour and adapted, and say in the note what the type was and what the tell should have been. A rep who ran the same generic pitch regardless scores low even if the rest of the call went well.`
      : `For "Reading the personality": judge whether the rep read the homeowner's style (Driver, Analytical, Amiable or Expressive) and adapted their delivery to it.`,
    `This is the taught script the rep is supposed to be running:\n\n${SCRIPT_MAP}`,
    `For "Script adherence", judge how faithfully they ran THAT script: did they hit the stages in order without skipping or reordering, did they actually use the taught beats and language (the assumptive phrasing, the reason-for-being-here hook, the cost anchors, the T-chart, the close steps), and did they cover each stage's goal before moving on? Reward a rep who runs the script in their own natural words; penalise one who invents a different pitch, skips stages, or jumps to price early. Word-for-word recital is NOT the target and should not score higher than a natural delivery that keeps the structure and the beats.`,
    rules
      ? `Then grade two pricing aspects.\n"Pricing knowledge" (does the rep know the card for this exact package):\n- ${rules.tierA.join("\n- ")}\n"Concession discipline" (Bullet Theory: present at rate, spend concessions into objections):\n- ${rules.tierB.join("\n- ")}\nScore each 0-10. If the run never reached pricing, score both low and say it was never reached. Judge only what the rep actually said.`
      : ``,
    `Use this rubric. Weak (0-3): reads as a salesperson, low energy, asks permission, folds on the first "not interested"; fires product facts, no discovery/problem found; leads with "save money", blurts the number; passive close, no ATS, talks past the yes; argues/validates objections; one flat energy, needy, loses control. Strong (7-10): SEE factor + energy ~20% above the homeowner, deflects reflex objections with Repeat-Reassure-Resume; confirms the bill-payer; real discovery, first-name rapport, customer talks more than rep, finds a problem; KISS value in the PRODUCT before price; anchors then shows more-for-same/less and HOLDS credits/promos back as late "bullets"; assumptive ATS then quits talking; Cool-Calm-Collected objection handling (Agree, Isolate, Handle, Recap, Impulse, ATS) that acknowledges but does NOT validate; shifts tone by stage (enthusiasm -> indifference -> low on impulse) and keeps control.`,
    `Key misses to punish: leading with "cheaper/save money" instead of "more for the same or less"; discounting early instead of holding bullets; validating an objection; asking permission; flat tonality.`,
    `Reply ONLY with JSON:`,
    `{"overall":0,"result":"","grades":[{"aspect":"","score":0,"note":""}],"wentWell":[],"toImprove":[],"nextRep":""}`,
    `"overall" 0-10 weighted. "result" is BOOKED (got the sale/recorded call), SOFT (interested, not closed), or DEAD (lost/door closed). "grades" MUST contain EXACTLY ${rules ? 13 : 11} entries in this exact order, using these exact aspect names: "Intro / Approach", "Qualify the decision-maker", "Short story (discovery)", "Transition", "Presentation (smart home)", "T-chart / Pricing", "Close", "Objection handling", "Tonality & control", "Script adherence", "Reading the personality"${rules ? `, "Pricing knowledge", "Concession discipline"` : ""}. Do not omit any. "nextRep" is the single highest-leverage fix. Base everything ONLY on the transcript; do not invent.`,
  ].filter(Boolean).join("\n\n");
}
