// A door-to-door telecom pitch encoded as stages. Drives the on-screen guide and gives the
// homeowner roleplay and the grader a shared map of where the rep should be.
//
// The pitch below is written for Northwind, the fictional carrier in pricing.js. The seven-stage
// shape (approach, qualify, discovery, transition, presentation, price, close) and the
// agree/isolate/handle pattern are ordinary field-sales structure. Swap the copy for your own and
// everything downstream follows, because the guide, the roleplay prompt and the rubric all read
// from this file.

export const STAGES = [
  {
    id: "approach",
    name: "Intro / Approach",
    goal: "Disarm at the door: your name, who you're with, why you're on this street, and a reason to keep listening. No permission-asking, no pitch energy.",
    cue: "Hey, how's it going? I'm ___, I'm with Northwind, we've been on the street most of the week. We've been getting people off the bundles they've been overpaying on for years, and we've started doing home security too, so I wanted to catch you before we wrap up.",
    great: "Warm and unhurried, states a reason for being there, hints at the outcome without pitching. Doesn't ask 'do you have a minute', which invites a no.",
  },
  {
    id: "qualify_dm",
    name: "Qualify the decision maker",
    goal: "Confirm you're talking to whoever handles the phone and internet bills.",
    cue: "You're the one who deals with the phone and internet bills for the house, I'm guessing?",
    great: "Assumptive phrasing rather than 'are you the decision maker'. If it's not them, finds out when the bill-payer is around without losing the door.",
  },
  {
    id: "discovery",
    name: "Discovery",
    goal: "Get their current setup in their own words. Phones: who with, how many lines, how much data, roughly what per line, do they own the handsets. Internet: who with, what speed, TV or home phone, roughly what it costs.",
    cue: "Who are you with for the phones? How many of you are on it? Do you know the data, or does it just never run out? And roughly what's it running per line? ... Same for internet, who's that with, what speed are you on, and is there TV on there too?",
    great: "One question at a time, conversational. Uses soft cost anchors and lets them correct rather than interrogating. Opens the gap between what they pay and what they get without pitching yet.",
  },
  {
    id: "transition",
    name: "Transition",
    goal: "Get their name and state the outcome plainly: more on the phones and internet, plus security they don't have, for the same or less than they pay now.",
    cue: "What's your name, by the way? Good to meet you. Here's what I'm actually trying to do: get you more data and faster internet, add the security package on top, and have you paying the same or less than you are right now. From what you've told me, there's room to do that.",
    great: "Gets the name, frames the outcome before any product detail, and earns the right to present. Confident rather than grateful.",
  },
  {
    id: "presentation",
    name: "Presentation",
    goal: "Walk the security kit benefit-first: doorbell camera, smoke and glass-break sensors, entry sensors, motion, the panel, and monitoring. Every device tied to something that actually happens to people.",
    cue: "Doorbell camera, so you can see and talk to whoever's at the door from anywhere. Smoke sensor that calls it in even if you're away, which is the one people don't think about until it matters. Glass-break and door sensors, motion inside, and the panel by the door. It's monitored around the clock.",
    great: "Each device tied to a real scenario, not a feature list. Builds the value stack before any number is said.",
  },
  {
    id: "pricing",
    name: "Price / comparison",
    goal: "Put their current setup on the left and yours on the right, recap the value, then give the number. Present at the rate, not at a discount.",
    cue: "So here's where you are now, and here's what I'm putting next to it: the lines with the bigger data, the faster internet, and the whole security system. That package is $___ a month.",
    great: "Side-by-side comparison, value recapped before the number, and the number is the full rate. The total lands at or below what they pay today.",
  },
  {
    id: "close",
    name: "Close",
    goal: "Set expectations, then ask. Terms and fees, the confirmation email, the verification call, porting numbers, any credits that apply, recap the saving, then assume the sale.",
    cue: "Phones and internet are month to month, the security has a term on it. There's an activation fee per line and an install charge, though there's a credit running this week that covers most of it. We do the order here, you get an email, then a short recorded call to confirm it's you. I'll port your numbers over so nothing changes. So you're getting more data, faster internet, the security system, and you're down about $___ a month. What's the best number for that confirmation call?",
    great: "States fees plainly instead of hiding them, saves the credit for the close, and ends on an assumptive question rather than trailing off. Handles a stall without dropping energy.",
  },
];

export const STAGE_IDS = STAGES.map((s) => s.id);

// The objection pattern and tonality rules taught with this pitch. Kept beside the stages so Study
// mode reads the whole thing from one file.
export const OBJECTION_METHOD = {
  name: "Handling a closing objection",
  steps: [
    { n: "Agree", d: "Slow down and take the tension out first. \"That's fair, I want you making the right call here either way.\" Agreement is not the same as conceding the point." },
    { n: "Isolate", d: "Find out whether the thing they said is the actual blocker. \"Other than ___, is there anything else that would stop you doing this today?\"" },
    { n: "Handle", d: "Deal with the one blocker you isolated and nothing else. Answering three objections when they raised one invents two new problems." },
    { n: "Recap", d: "Restate what they're getting: the data, the speed, the security, and the number." },
    { n: "Urgency", d: "Give a real reason today is different, whether that's a credit ending, the crew leaving the area, or nothing at all if there isn't one." },
    { n: "Ask", d: "Assume the sale, then stop talking. Loop back to Isolate if they're still not there." },
  ],
  rules: [
    "Acknowledge without validating. Hear the objection; don't agree that it's a real problem.",
    "Stay on the same side of it as them. Calm beats clever.",
    "Don't lead with saving money. Lead with getting more for the same or less.",
    "Break a price down to something small enough to picture.",
    "Steer a vague brush-off toward a concrete objection you can actually solve.",
  ],
};

export const BULLET_THEORY = {
  name: "Spending concessions",
  points: [
    "Your concessions are pricing, promotions and credits, and there are only so many of them.",
    "Present at the rate. Discount into an objection, never ahead of one.",
    "Hold the credits for a late closing objection. Spend them early and you're out of road.",
    "One rung at a time, each step earned by an objection you handled.",
  ],
};

export const TONALITY = [
  "Sit slightly above the homeowner's energy. You set the level and they follow it.",
  "Change by stage: warm at the door, matter-of-fact at the price, calm at the close.",
  "Unbothered is persuasive. Urgency only lands if you don't sound like you need it.",
  "Assume rather than ask. 'You're the one who handles the bills' beats 'are you the one who...'.",
  "Hold the energy through the close, and relax only once the order is in.",
];

// Live "you are here" tracking. Deliberately a keyword heuristic rather than an LLM call: this runs
// after every single turn, and a highlight that lags a second behind the conversation is worse than
// one that is occasionally a stage optimistic.
const STAGE_MARKERS = [
  [/\bnorthwind\b/, /on the street/, /wrap(ping)? up/, /i'?m ___/, /my name'?s/, /catch you/],
  [/pay the bills?/, /takes? care of/, /who handles/, /decision maker/, /the one who/, /deals? with/],
  [/who are you with/, /who'?s your (cell|phone|internet)/, /how many (phones|lines|people)/, /how much data/, /what speed/, /own (the|your) phones/, /current provider/],
  [/what'?s your name/, /trying to do/, /more data/, /same or less/, /good to meet/],
  [/doorbell/, /smoke (sensor|detector)/, /glass.?break/, /motion/, /entry sensor/, /panel/, /monitored/],
  [/side by side/, /here'?s where you are/, /next to it/, /\$\d+ a month/, /per month/, /that package is/],
  [/activation/, /verification call/, /confirmation call/, /recorded/, /port (your|the) numbers?/, /best number/, /install/, /month to month/],
];

// Returns the index of the furthest stage the rep has reached, or -1 before anything lands.
export function detectStage(conversation) {
  const said = (conversation || [])
    .filter((t) => t.role === "rep")
    .map((t) => String(t.text || "").toLowerCase())
    .join(" ");
  if (!said.trim()) return -1;
  let furthest = -1;
  STAGE_MARKERS.forEach((markers, i) => {
    if (markers.some((re) => re.test(said))) furthest = Math.max(furthest, i);
  });
  return furthest;
}
