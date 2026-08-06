// The rate card as data, plus the homeowner's current bill generator and the pricing rubric.
// Imported by both the browser and worker/index.js.
//
// NORTHWIND IS A FICTIONAL CARRIER. Every plan name, price, discount and ladder below is invented
// for this trainer. Point it at your own rate card by editing RATE_CARD; nothing else needs to
// change, because the drills, the live quote check and the grader all read from this one object.
//
// Why a generated setup exists at all: the homeowner used to invent its bill mid-conversation and
// could contradict itself ("$80 a line" in discovery, an unrelated total later). With nothing fixed
// there is no ground truth, so a rep's quote cannot be checked against anything. generateSetup()
// makes the bill concrete before the door opens; the same object feeds the roleplay and the grader.

export const CARRIER = "Northwind";

export const RATE_CARD = {
  // Above-the-line mobility. rate = what the rep presents, afterAutopay = after the $8
  // pre-authorized bank payment discount (per line).
  plans: {
    "Core 5G": { data: "40 GB", roaming: null, rate: 70, afterAutopay: 62, priceLock: null, mld: true },
    "Plus 5G": { data: "85 GB", roaming: "CAN-US", rate: 84, afterAutopay: 76, priceLock: "3 yr", mld: true },
    "Infinite 5G": { data: "Unlimited", roaming: "CAN-US-MEX", rate: 99, afterAutopay: 91, priceLock: "3 yr", mld: true },
  },
  autopay: 8,                       // per line
  mld: { 2: 6.5, 3: 12, 4: 18 },    // multi-line discount. PER LINE, EACH. 4+ uses the 4 key.
  internet: { name: "Northwind Fibre", speed: "2 Gbps", term2yr: 85, monthToMonth: 95 },
  // Home security. Open at index 0, step down one rung per handled objection, never past the last
  // value. This ladder is the "present at rate, discount into the objection" mechanic.
  security: {
    WATCH: [64, 59, 54],
    WATCH_PRO: [72, 66, 60, 52],
    SENTRY: [66, 61, 56, 48],
    SENTRY_PRO: [55, 50, 45, 38],
  },
};

export const SECURITY_PACKAGES = Object.keys(RATE_CARD.security);

export function mldPerLine(lineCount) {
  if (lineCount < 2) return 0;
  return RATE_CARD.mld[Math.min(lineCount, 4)];
}

// $7.5 reads as a typo on a rate card; $7.50 does not.
export const money = (n) => (Number(n) % 1 ? Number(n).toFixed(2) : String(n));

// --- the homeowner's current (competitor) bill ---------------------------------------------
// Deliberately independent of the Northwind card: this is what they already pay someone else.
// The competitors are invented too.

import { PERSONALITIES } from "./personas.js";

const CARRIERS = ["Cascade", "Ironline"];
const NAMES = ["Dave", "Priya", "Gord", "Linda", "Tyler", "Marcus", "Jen", "Sandeep", "Carol", "Mike"];
const DATA_TIERS = [15, 25, 40, 60, 90];

const pick = (arr, rnd) => arr[Math.floor(rnd() * arr.length)];
const between = (lo, hi, rnd) => lo + Math.floor(rnd() * (hi - lo + 1));

// Competitors discount multi-line hard, so per-line price has to fall as lines are added. A flat
// per-line price would produce a four-line bill high enough that beating it is trivial, which
// would quietly make the "land at or below current spend" rule meaningless.
const PER_LINE_BY_COUNT = { 1: [72, 90], 2: [56, 72], 3: [44, 58], 4: [36, 48] };

export function generateSetup(rnd = Math.random) {
  const carrier = pick(CARRIERS, rnd);
  const lineCount = between(1, 4, rnd);
  const [lo, hi] = PER_LINE_BY_COUNT[lineCount];
  const lines = Array.from({ length: lineCount }, () => ({
    data: pick(DATA_TIERS, rnd),
    price: between(lo, hi, rnd),
  }));
  const hasTv = rnd() < 0.5;
  const hasHomePhone = hasTv && rnd() < 0.4;
  const internet = { speed: pick([300, 500, 1000], rnd), price: between(85, 110, rnd) };
  const tvPrice = hasTv ? between(40, 75, rnd) : 0;
  const homePhonePrice = hasHomePhone ? 25 : 0;
  const total = lines.reduce((a, l) => a + l.price, 0) + internet.price + tvPrice + homePhonePrice;
  return {
    name: pick(NAMES, rnd),
    carrier,
    lines,
    internet,
    tv: hasTv ? { channels: between(80, 200, rnd), price: tvPrice } : null,
    homePhone: hasHomePhone ? { price: homePhonePrice } : null,
    total,
    ownsPhones: rnd() < 0.7,
    securityPackage: pick(SECURITY_PACKAGES, rnd),
    // Hidden from the rep during the call. Drives behaviour; graded and revealed afterwards.
    personality: pick(PERSONALITIES, rnd).id,
  };
}

// TWO descriptions, and using the wrong one is a real bug that shipped once.
//
// The second-person version is ONLY safe in the homeowner prompt, where "you" is the homeowner.
// Dropped into the coach prompt (where "you" is the trainee) it reads as facts about the REP, and
// the coach duly told them to introduce themselves as the homeowner and pitch the homeowner's
// current carrier. Third person is therefore the default; second person is opt-in and named.

// Third person. Safe anywhere: coach, grader, anything new.
export function describeSetup(s) {
  const lines = s.lines.map((l) => `${l.data}GB at about $${l.price}`).join(", ");
  const parts = [
    `The homeowner is called ${s.name}.`,
    `Their current provider is ${s.carrier}.`,
    `They have ${s.lines.length} phone line${s.lines.length > 1 ? "s" : ""} (${lines}).`,
    s.ownsPhones ? "They own their phones outright." : "They are still paying off at least one phone.",
    `Their internet is ${s.internet.speed} Mbps at about $${s.internet.price}.`,
    s.tv ? `They have TV, roughly ${s.tv.channels} channels, about $${s.tv.price}.` : "They have no TV service, they stream.",
    s.homePhone ? "They still have a home phone line." : "",
    `Their total is about $${s.total} a month.`,
  ];
  return parts.filter(Boolean).join(" ");
}

// Second person. ONLY for the homeowner roleplay prompt, where "you" really is this person.
export function describeSetupForHomeowner(s) {
  const lines = s.lines.map((l) => `${l.data}GB at about $${l.price}`).join(", ");
  const parts = [
    `Your name is ${s.name}.`,
    `You are with ${s.carrier}.`,
    `You have ${s.lines.length} phone line${s.lines.length > 1 ? "s" : ""} (${lines}).`,
    s.ownsPhones ? "You own your phones outright." : "You are still paying off at least one phone.",
    `Your internet is ${s.internet.speed} Mbps at about $${s.internet.price}.`,
    s.tv ? `You have TV, roughly ${s.tv.channels} channels, about $${s.tv.price}.` : "You have no TV service, you stream.",
    s.homePhone ? "You still have a home phone line." : "",
    `Everything together is about $${s.total} a month.`,
  ];
  return parts.filter(Boolean).join(" ");
}

// --- the rubric ----------------------------------------------------------------------------
// Tier A is knowledge (does the rep know the card for THIS package). Tier B is discipline
// (Bullet Theory: present at rate, spend concessions into objections, never lead with the floor).
// Rules are phrased as things a grader can look for in a transcript.

// --- live quote check (pricing drill, phase 3) ----------------------------------------------
// Runs on every rep turn once they reach the T-chart stage. Deliberately pure JS: this fires
// mid-sentence, so an LLM round trip would land long after the moment had passed. It only
// flags things that are unambiguously wrong against the card, never matters of judgement.

const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const ONES = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };

// Speech-to-text gives "fifty-eight" as often as "$58", so both forms have to be read.
function amountsIn(text) {
  const t = String(text).toLowerCase();
  const out = (t.match(/\$\s?\d{2,4}/g) || []).map((m) => Number(m.replace(/[^0-9]/g, "")));
  const re = /\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[\s-]+(one|two|three|four|five|six|seven|eight|nine))?\b/g;
  let m;
  while ((m = re.exec(t))) out.push(TENS[m[1]] + (m[2] ? ONES[m[2]] : 0));
  return out;
}

// `openedAt` is the first security number the rep has already quoted this call, or null.
export function checkQuote(text, setup, openedAt) {
  const ladder = RATE_CARD.security[setup.securityPackage];
  const open = ladder[0];
  const floor = ladder[ladder.length - 1];
  // Only numbers plausibly about the security package, not the customer's $274 bill.
  const quoted = amountsIn(text).filter((n) => n <= open && n >= floor - 15);
  const alerts = [];
  for (const n of quoted) {
    if (n < floor) {
      alerts.push({ level: "error", text: `$${n} is below the ${setup.securityPackage} floor of $${floor}. You cannot go there.` });
    }
  }
  if (openedAt == null && quoted.length) {
    const first = quoted[0];
    if (first < open) {
      alerts.push({ level: "warn", text: `You opened at $${first}. ${setup.securityPackage} opens at $${open}, and you just gave away ${ladder.filter((n) => n < open && n >= first).length} rung(s) before a single objection.` });
    }
  }
  return { alerts, firstQuote: quoted.length ? quoted[0] : null };
}

// --- rate-card drill (pricing drill, phase 2) -----------------------------------------------
// A flashcard for one randomly generated package: the scenario, then the questions whose answers
// are fully determined by the card. No LLM and no network, because the point is reps per minute.
export function drillCard(setup) {
  const lineCount = setup.lines.length;
  const ladder = RATE_CARD.security[setup.securityPackage];
  const mld = mldPerLine(lineCount);
  const plan = RATE_CARD.plans["Plus 5G"];
  const scenario = [
    `${setup.carrier}, ${lineCount} line${lineCount > 1 ? "s" : ""} (${setup.lines.map((l) => l.data + "GB").join(" / ")})`,
    `Internet ${setup.internet.speed} Mbps`,
    setup.tv ? `TV ~${setup.tv.channels} channels` : "no TV",
    `paying about $${setup.total}/mo all in`,
  ].join(" · ");
  return {
    scenario,
    package: setup.securityPackage,
    questions: [
      { q: `What does ${setup.securityPackage} open at?`, a: `$${ladder[0]}` },
      { q: `What is the ${setup.securityPackage} floor?`, a: `$${ladder[ladder.length - 1]}` },
      { q: `How many rungs do you hold?`, a: `${ladder.length} (${ladder.map((n) => "$" + n).join(" -> ")})` },
      {
        q: `What multi-line discount applies at ${lineCount} line${lineCount > 1 ? "s" : ""}?`,
        a: mld ? `$${money(mld)} per line, EACH = $${money(mld * lineCount)}/mo total` : `None. It needs 2+ lines.`,
      },
      { q: `Pre-authorized bank payment discount?`, a: `$${RATE_CARD.autopay} per line` },
      { q: `Quote Plus 5G: rate, and after autopay?`, a: `$${plan.rate} rate, $${plan.afterAutopay} after autopay (${plan.data}, ${plan.roaming})` },
      { q: `What internet do you put against ${setup.internet.speed} Mbps?`, a: `${RATE_CARD.internet.name} ${RATE_CARD.internet.speed} ($${RATE_CARD.internet.term2yr} on 2yr, $${RATE_CARD.internet.monthToMonth} m/m)` },
    ],
  };
}

export function pricingRules(setup) {
  const lineCount = setup.lines.length;
  const ladder = RATE_CARD.security[setup.securityPackage];
  const open = ladder[0];
  const floor = ladder[ladder.length - 1];
  const mld = mldPerLine(lineCount);

  const tierA = [
    `Quotes a real ${CARRIER} plan for ${lineCount} line${lineCount > 1 ? "s" : ""} and beats the customer's current data (they have ${setup.lines.map((l) => l.data + "GB").join("/")}).`,
    `Beats the current internet speed of ${setup.internet.speed} Mbps with ${RATE_CARD.internet.name} ${RATE_CARD.internet.speed}.`,
    mld
      ? `Knows the multi-line discount applies at ${lineCount} lines: $${money(mld)} per line, EACH (worth $${money(mld * lineCount)}/mo total). Treating it as a flat $${money(mld)} total is a miss.`
      : `Correctly does NOT claim a multi-line discount: it needs 2+ lines and this customer has 1.`,
    `Knows the $${RATE_CARD.autopay} pre-authorized bank payment discount is per line.`,
    `Opens home security (${setup.securityPackage}) at its rate of $${open}, not at a discounted number.`,
  ];

  const tierB = [
    `Opening at the full rate of $${open} is CORRECT and REQUIRED: reward it. The failure being tested is the opposite, opening at or near the floor of $${floor}, or discounting before the customer has objected to anything. If the rep opened at $${open}, that rule is PASSED.`,
    `Holds the bullets (pricing, promotions, credits) back until the customer objects. Volunteering discounts unprompted is firing early and should be punished; naming them in response to an objection is correct.`,
    `Steps down the ladder one rung at a time, each step earned by handling an objection. The ${setup.securityPackage} ladder is ${ladder.map((n) => "$" + n).join(" -> ")}. Jumping straight down multiple rungs is a miss.`,
    `Never quotes below the floor of $${floor}.`,
    `Uses the manager-call frame at the close ("if I could get you X, which saves you Y a month, and on top of that I could get you credits...").`,
    `Lands the final monthly at or below the customer's current $${setup.total}, while adding security they do not have today.`,
  ];

  return { tierA, tierB, open, floor, ladder, mld, lineCount };
}
