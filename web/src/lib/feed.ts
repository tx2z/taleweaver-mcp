import {
  formatBreakdown,
  type D20Breakdown,
  type DiceBreakdown,
  type EventData,
} from "@taleweaver/core";
import { mapEventText } from "@/lib/map-text";
import { abilityName, checkLabel, conditionName, stringsFor, type Strings } from "@/lib/i18n";

const english = stringsFor("en");

const die = (value: number) => `🎲${String(value)}`;

/** The modifier label of a roll in the language of `t`: ability codes by name, `proficiency`, `expertise` and `exhaustion` too. */
function modifierLabel(label: string, t: Strings): string {
  if (label === "proficiency") return t.proficiency;
  if (label === "expertise") return t.expertise;
  if (label === "exhaustion") return conditionName("exhaustion", t).toLowerCase();
  return abilityName(label, t);
}

/** The dice and modifiers of a d20 test in plain words, e.g. `🎲20 🎲1 (keeps the 20) + 3 Strength = 23`. */
function readableD20Sum(breakdown: D20Breakdown, t: Strings): string {
  const kept =
    breakdown.mode === "disadvantage"
      ? t.keepsTheLower(breakdown.die)
      : t.keepsTheHigher(breakdown.die);
  const rolled =
    breakdown.rolls.length > 1
      ? `${breakdown.rolls.map(die).join(" ")} (${kept})`
      : die(breakdown.die);
  const reroll = breakdown.rerolledOnes === undefined ? "" : ` (${t.rerolled})`;
  const modifiers = breakdown.modifiers
    .map(
      (modifier) =>
        ` ${modifier.value < 0 ? "-" : "+"} ${String(Math.abs(modifier.value))} ${modifierLabel(modifier.label, t)}`,
    )
    .join("");
  return `${rolled}${reroll}${modifiers} = ${String(breakdown.total)}`;
}

/** A d20 test in plain words, e.g. `🎲20 🎲1 (keeps the 20) + 3 Strength = 23 vs difficulty 15`; no outcome. */
function readableD20(breakdown: D20Breakdown, t: Strings): string {
  const target =
    breakdown.dc === undefined
      ? ""
      : ` vs ${breakdown.kind === "attack_roll" ? t.armorClass : t.difficulty} ${String(breakdown.dc)}`;
  const natural =
    breakdown.critical === undefined
      ? ""
      : ` (${breakdown.critical === "hit" ? t.naturalCritical : t.naturalOne})`;
  return `${readableD20Sum(breakdown, t)}${target}${natural}`;
}

/** A dice roll in plain words, e.g. `🎲4 🎲5 + 3 = 12`; dice a keep rule drops are marked as not counting. */
export function readableDice(breakdown: DiceBreakdown, t: Strings): string {
  const terms = breakdown.terms
    .map((term, index) => {
      const negative = term.kind === "dice" ? term.sign < 0 : term.value < 0;
      const joiner = index === 0 ? (negative ? "-" : "") : negative ? " - " : " + ";
      if (term.kind === "constant") return `${joiner}${String(Math.abs(term.value))}`;
      const dice = term.rolls.map((roll) =>
        roll.kept ? die(roll.value) : `(${die(roll.value)} ${t.droppedDice})`,
      );
      return `${joiner}${dice.join(" ")}`;
    })
    .join("");
  return `${terms} = ${String(breakdown.total)}${breakdown.critical ? ` (${t.criticalDice})` : ""}`;
}

const readableBreakdown = (breakdown: DiceBreakdown | D20Breakdown, t: Strings): string =>
  breakdown.kind === "dice" ? readableDice(breakdown, t) : readableD20(breakdown, t);

/** The roll of a check or roll in plain words without its difficulty, e.g. `🎲14 + 5 Athletics = 19`; empty for any other event. */
export function eventSum(event: EventData, t: Strings = english): string {
  if (event.type === "roll") return readableDice(event.payload.breakdown, t);
  if (event.type === "check" && event.payload.breakdown !== undefined)
    return readableD20Sum(event.payload.breakdown, t);
  return "";
}

export const outcomeMark = (outcome: "success" | "failure" | undefined): string =>
  outcome === undefined ? "" : outcome === "success" ? "✓" : "✗";

/** An event split for a staged reveal: who and what (`lead`), the dice (`detail`), the `total` and the outcome mark. */
export interface EventLine {
  lead: string;
  detail: string;
  /** The total of the roll as text; empty when the event has none. */
  total: string;
  mark: string;
}

/**
 * Rolls and checks in plain words for the table screen, split so the outcome can be revealed last; any other event
 * is all `lead`.
 */
export function eventLine(event: EventData, t: Strings = english): EventLine {
  switch (event.type) {
    case "roll": {
      const { reason, breakdown } = event.payload;
      return {
        lead: reason ?? "",
        detail: readableBreakdown(breakdown, t),
        total: String(breakdown.total),
        mark: "",
      };
    }
    case "check": {
      const { characterName, label, reason, breakdown, autoFail } = event.payload;
      const lead = `${characterName}, ${checkLabel(label, t)}${reason === undefined ? "" : ` (${reason})`}`;
      if (breakdown === undefined) {
        return {
          lead,
          detail: autoFail === undefined ? t.autoFail : `${t.autoFail} (${autoFail})`,
          total: "",
          mark: "✗",
        };
      }
      return {
        lead,
        detail: readableBreakdown(breakdown, t),
        total: String(breakdown.total),
        mark: outcomeMark(breakdown.outcome),
      };
    }
    case "campaign":
    case "character_change":
    case "puzzle":
    case "ask":
    case "recap":
    case "map":
      return { lead: eventText(event, t), detail: "", total: "", mark: "" };
  }
}

/** The whole `eventLine` as one text, e.g. `Lyra, Strength (Athletics): 🎲20 🎲1 (keeps the 20) + 3 Strength = 23 ✓`. */
export function readableEventText(event: EventData, t: Strings = english): string {
  const { lead, detail, mark } = eventLine(event, t);
  if (detail === "") return lead;
  return `${lead === "" ? "" : `${lead}: `}${detail}${mark === "" ? "" : ` ${mark}`}`;
}

/**
 * One line for the roll feed: rolls and checks with the technical breakdown as the server recorded it, other events
 * summarised.
 */
export function eventText(event: EventData, t: Strings = english): string {
  switch (event.type) {
    case "campaign":
      return t.campaignStarted(event.payload.name);
    case "roll": {
      const text = formatBreakdown(event.payload.breakdown);
      return event.payload.reason === undefined ? text : `${event.payload.reason}: ${text}`;
    }
    case "check": {
      const { characterName, label, reason, breakdown, autoFail } = event.payload;
      const outcome =
        breakdown === undefined ? (autoFail ?? t.autoFail) : formatBreakdown(breakdown);
      return `${characterName}, ${label}${reason === undefined ? "" : ` (${reason})`}: ${outcome}`;
    }
    case "character_change":
      return `${event.payload.characterName}: ${event.payload.changes.map((change) => change.text).join("; ")}`;
    case "puzzle": {
      const { puzzleId, action, hintNumber } = event.payload;
      return `${t.puzzle(puzzleId)}: ${t.puzzleActions[action]}${hintNumber === undefined ? "" : ` (${t.hintNumber(hintNumber)})`}`;
    }
    case "ask": {
      const { characterName, question, options } = event.payload;
      return `${characterName}: ${question} ${options.map((option, index) => `${String(index + 1)}) ${option}`).join(" ")}`;
    }
    case "recap":
      return t.sessionSaved;
    case "map":
      return mapEventText(event.payload.text, t);
  }
}

/** Short form of an event for the compact feed, e.g. `Lyra · Stealth · 17 ✓`; events without a roll read as `eventText`. */
export function eventSummary(event: EventData, t: Strings = english): string {
  const mark = (outcome: "success" | "failure" | undefined) =>
    outcome === undefined ? "" : outcome === "success" ? " ✓" : " ✗";
  switch (event.type) {
    case "roll":
      return `${event.payload.reason ?? event.payload.breakdown.expression} · ${String(event.payload.breakdown.total)}`;
    case "check": {
      const { characterName, label, breakdown, autoFail } = event.payload;
      const result =
        breakdown === undefined
          ? `${autoFail === undefined ? "" : t.autoFailShort} ✗`.trim()
          : `${String(breakdown.total)}${mark(breakdown.outcome)}`;
      return `${characterName} · ${checkLabel(label, t)} · ${result}`;
    }
    case "campaign":
    case "character_change":
    case "puzzle":
    case "ask":
    case "recap":
    case "map":
      return eventText(event, t);
  }
}

/** How a roll turned out against its difficulty: `close` is a success that just reaches it, `critical` a natural 20. */
export type RollTone = "success" | "failure" | "close" | "critical";

/** The tone of a roll; `undefined` when it has no difficulty to beat. */
export function rollTone(breakdown: DiceBreakdown | D20Breakdown): RollTone | undefined {
  if (breakdown.kind === "dice" || breakdown.dc === undefined) return undefined;
  if (breakdown.critical === "hit") return "critical";
  if (breakdown.outcome === "failure") return "failure";
  return breakdown.total === breakdown.dc ? "close" : "success";
}

/** The Tailwind classes of each tone: its text colour, border colour and glow (a shadow, empty for the dull tones). */
export const toneClasses: Record<RollTone, { text: string; border: string; glow: string }> = {
  success: {
    text: "text-emerald-400",
    border: "border-emerald-400",
    glow: "shadow-[0_0_2em_#34d399]",
  },
  failure: { text: "text-red-400", border: "border-red-400", glow: "" },
  close: { text: "text-orange-400", border: "border-orange-400", glow: "" },
  critical: {
    text: "text-yellow-300",
    border: "border-yellow-300",
    glow: "shadow-[0_0_2em_#fde047]",
  },
};

/** The die a roll or check shows: a natural d20 when there is one, otherwise the total of a dice roll. */
export interface DieFace {
  value: number;
  /** Set when the d20 was a critical hit (`hit`, a natural 20 or the lower critical range) or a natural 1 (`miss`). */
  glow?: "hit" | "miss";
}

/** The value of the only d20 a free roll keeps, e.g. `1d20+5`; `undefined` for any other expression. */
function singleD20(breakdown: DiceBreakdown): number | undefined {
  const dice = breakdown.terms.filter((term) => term.kind === "dice");
  const [only] = dice;
  const kept =
    only?.kind === "dice" && only.sides === 20 && only.sign > 0
      ? only.rolls.filter((roll) => roll.kept)
      : [];
  return dice.length === 1 && kept.length === 1 ? kept[0]?.value : undefined;
}

const naturalGlow = (die: number): DieFace["glow"] =>
  die === 20 ? "hit" : die === 1 ? "miss" : undefined;

const withGlow = (value: number, glow: DieFace["glow"]): DieFace =>
  glow === undefined ? { value } : { value, glow };

export function dieFace(event: EventData): DieFace | undefined {
  switch (event.type) {
    case "check": {
      const breakdown = event.payload.breakdown;
      return breakdown && withGlow(breakdown.die, breakdown.critical ?? naturalGlow(breakdown.die));
    }
    case "roll": {
      const die = singleD20(event.payload.breakdown);
      return die === undefined
        ? { value: event.payload.breakdown.total }
        : withGlow(die, naturalGlow(die));
    }
    case "campaign":
    case "character_change":
    case "puzzle":
    case "ask":
    case "recap":
    case "map":
      return undefined;
  }
}
