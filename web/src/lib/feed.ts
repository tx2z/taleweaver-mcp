import { formatBreakdown, type DiceBreakdown, type EventData } from "@taleweaver/core"

const puzzleActions = {
  attempt_correct: "answered correctly",
  attempt_incorrect: "wrong answer",
  hint_revealed: "hint revealed",
  hint_withheld: "hint withheld",
} as const

/** One line for the roll feed: rolls and checks with the breakdown as the server recorded it, other events summarised. */
export function eventText(event: EventData): string {
  switch (event.type) {
    case "campaign":
      return `Campaign "${event.payload.name}" started`
    case "roll": {
      const text = formatBreakdown(event.payload.breakdown)
      return event.payload.reason === undefined ? text : `${event.payload.reason}: ${text}`
    }
    case "check": {
      const { characterName, label, reason, breakdown, autoFail } = event.payload
      const outcome = breakdown === undefined ? (autoFail ?? "automatic failure") : formatBreakdown(breakdown)
      return `${characterName}, ${label}${reason === undefined ? "" : ` (${reason})`}: ${outcome}`
    }
    case "character_change":
      return `${event.payload.characterName}: ${event.payload.changes.map((change) => change.text).join("; ")}`
    case "puzzle": {
      const { puzzleId, action, hintNumber } = event.payload
      return `Puzzle ${puzzleId}: ${puzzleActions[action]}${hintNumber === undefined ? "" : ` (hint ${String(hintNumber)})`}`
    }
    case "recap":
      return "Session saved"
    case "map":
      return event.payload.text
  }
}

/** Short form of an event for the compact feed, e.g. `Lyra · Stealth · 17 ✓`; events without a roll read as `eventText`. */
export function eventSummary(event: EventData): string {
  const mark = (outcome: "success" | "failure" | undefined) =>
    outcome === undefined ? "" : outcome === "success" ? " ✓" : " ✗"
  switch (event.type) {
    case "roll":
      return `${event.payload.reason ?? event.payload.breakdown.expression} · ${String(event.payload.breakdown.total)}`
    case "check": {
      const { characterName, label, breakdown, autoFail } = event.payload
      const result =
        breakdown === undefined
          ? `${autoFail === undefined ? "" : "auto-fail"} ✗`.trim()
          : `${String(breakdown.total)}${mark(breakdown.outcome)}`
      return `${characterName} · ${label} · ${result}`
    }
    case "campaign":
    case "character_change":
    case "puzzle":
    case "recap":
    case "map":
      return eventText(event)
  }
}

/** The die a roll or check shows: a natural d20 when there is one, otherwise the total of a dice roll. */
export interface DieFace {
  value: number
  /** Set when the d20 was a critical hit (`hit`, a natural 20 or the lower critical range) or a natural 1 (`miss`). */
  glow?: "hit" | "miss"
}

/** The value of the only d20 a free roll keeps, e.g. `1d20+5`; `undefined` for any other expression. */
function singleD20(breakdown: DiceBreakdown): number | undefined {
  const dice = breakdown.terms.filter((term) => term.kind === "dice")
  const [only] = dice
  const kept = only?.kind === "dice" && only.sides === 20 && only.sign > 0 ? only.rolls.filter((roll) => roll.kept) : []
  return dice.length === 1 && kept.length === 1 ? kept[0]?.value : undefined
}

const naturalGlow = (die: number): DieFace["glow"] => (die === 20 ? "hit" : die === 1 ? "miss" : undefined)

const withGlow = (value: number, glow: DieFace["glow"]): DieFace => (glow === undefined ? { value } : { value, glow })

export function dieFace(event: EventData): DieFace | undefined {
  switch (event.type) {
    case "check": {
      const breakdown = event.payload.breakdown
      return breakdown && withGlow(breakdown.die, breakdown.critical ?? naturalGlow(breakdown.die))
    }
    case "roll": {
      const die = singleD20(event.payload.breakdown)
      return die === undefined ? { value: event.payload.breakdown.total } : withGlow(die, naturalGlow(die))
    }
    case "campaign":
    case "character_change":
    case "puzzle":
    case "recap":
    case "map":
      return undefined
  }
}
