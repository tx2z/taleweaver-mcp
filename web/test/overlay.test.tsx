import type { D20Breakdown, EventRecord } from "@taleweaver/core";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DecisionBand } from "../src/components/DecisionBand";
import { RollOverlay } from "../src/components/RollOverlay";
import { StringsContext, stringsFor } from "../src/lib/i18n";
import type { Loadable } from "../src/lib/hooks";
import {
  DECISION_BAND_MS,
  rollOverlay,
  spotlightAsk,
  useShownAsk,
} from "../src/lib/overlay";
import {
  OUTCOME_DELAY_MS,
  OUTCOME_HOLD_MS,
  ROLL_DURATION_MS,
  useReveal,
} from "../src/lib/reveal";

vi.mock("../src/lib/data", () => ({ watchEvents: vi.fn() }));

const stamp = (seconds: number) =>
  new Date(Date.UTC(2026, 11, 1, 10, 0, seconds)).toISOString();

const d20 = (patch: Partial<D20Breakdown>): D20Breakdown => ({
  kind: "ability_check",
  mode: "none",
  rolls: [14],
  die: 14,
  modifiers: [{ label: "STR", value: 5 }],
  total: 19,
  dc: 15,
  outcome: "success",
  ...patch,
});

const check = (
  id: string,
  seconds: number,
  breakdown: D20Breakdown,
  physical?: true,
): EventRecord => ({
  id,
  type: "check",
  createdAt: stamp(seconds),
  payload: {
    characterId: "b",
    characterName: "Borrelium",
    label: "Strength (Athletics) check",
    reason: "jump to the islet",
    breakdown,
    ...(physical === undefined ? {} : { physical }),
  },
});

const ask = (id: string, seconds: number): EventRecord => ({
  id,
  type: "ask",
  createdAt: stamp(seconds),
  payload: {
    characterId: "b",
    characterName: "Borrelium",
    question: "What does Borrelium do?",
    options: ["Run", "Fight"],
  },
});

const puzzle = (id: string, seconds: number): EventRecord => ({
  id,
  type: "puzzle",
  createdAt: stamp(seconds),
  payload: { puzzleId: "a", action: "attempt_correct" },
});

const ready = (...events: EventRecord[]): Loadable<EventRecord[]> => ({
  status: "ready",
  value: events,
});

function Probe({ events }: { events: Loadable<EventRecord[]> }) {
  const reveal = useReveal(events);
  const overlay = rollOverlay(reveal);
  const ask = useShownAsk(reveal);
  return (
    <StringsContext.Provider value={stringsFor("es")}>
      {overlay !== undefined && (
        <RollOverlay event={overlay.event} stage={overlay.stage} />
      )}
      {ask !== undefined && <DecisionBand event={ask} />}
      {overlay === undefined && ask === undefined && <p>closed</p>}
    </StringsContext.Provider>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(stamp(60)));
});
afterEach(() => {
  vi.useRealTimers();
});

const advance = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

it("does not reveal the rolls of the first load", () => {
  render(<Probe events={ready(check("k1", 1, d20({})))} />);
  expect(screen.getByText("closed")).toBeInTheDocument();
});

it("reveals a fresh roll in stages: tumbling dice, their number, then the sum, the target and the verdict", () => {
  const view = render(<Probe events={ready(puzzle("p0", 0))} />);
  view.rerender(
    <Probe events={ready(check("k1", 5, d20({})), puzzle("p0", 0))} />,
  );
  expect(screen.getByRole("img", { name: "d20 rodando" })).toBeInTheDocument();
  expect(screen.getByText("Borrelium")).toBeInTheDocument();
  expect(screen.queryByText("Necesita 15")).not.toBeInTheDocument();
  advance(ROLL_DURATION_MS);
  expect(
    screen.getByRole("img", { name: "d20 muestra 14" }),
  ).toBeInTheDocument();
  expect(screen.queryByText("Necesita 15")).not.toBeInTheDocument();
  advance(OUTCOME_DELAY_MS);
  expect(screen.getByText(/🎲14 \+ 5 Fuerza = 19/)).toBeInTheDocument();
  expect(screen.queryByText(/vs dificultad/)).not.toBeInTheDocument();
  expect(screen.getByText("Necesita 15")).toBeInTheDocument();
  expect(screen.getByText("¡Lo consigue!")).toHaveClass("text-emerald-400");
});

it("skips the rolling stage for physical dice", () => {
  const view = render(<Probe events={ready(puzzle("p0", 0))} />);
  view.rerender(
    <Probe events={ready(check("k1", 5, d20({}), true), puzzle("p0", 0))} />,
  );
  expect(
    screen.queryByRole("img", { name: "d20 rodando" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("img", { name: "d20 muestra 14" }),
  ).toBeInTheDocument();
  advance(OUTCOME_DELAY_MS);
  expect(screen.getByText("¡Lo consigue!")).toBeInTheDocument();
});

it("greys the die that does not count with advantage and tones the verdict", () => {
  const view = render(<Probe events={ready(puzzle("p0", 0))} />);
  const failed = d20({
    mode: "disadvantage",
    rolls: [3, 9],
    die: 3,
    total: 8,
    outcome: "failure",
  });
  view.rerender(
    <Probe events={ready(check("k1", 5, failed, true), puzzle("p0", 0))} />,
  );
  advance(OUTCOME_DELAY_MS);
  const dice = screen.getAllByRole("img");
  expect(dice).toHaveLength(2);
  expect(dice[0]).not.toHaveClass("grayscale");
  expect(dice[1]).toHaveClass("grayscale");
  expect(screen.getByText("No esta vez")).toHaveClass("text-red-400");
});

it("tones an exact hit orange and a natural 20 gold, and has no verdict without a difficulty", () => {
  const show = (breakdown: D20Breakdown) => {
    const view = render(<Probe events={ready(puzzle("p0", 0))} />);
    view.rerender(
      <Probe
        events={ready(check("k1", 5, breakdown, true), puzzle("p0", 0))}
      />,
    );
    advance(OUTCOME_DELAY_MS);
    return view;
  };
  show(d20({ total: 15, rolls: [10], die: 10 }));
  expect(screen.getByText("¡Por los pelos!")).toHaveClass("text-orange-400");
  document.body.innerHTML = "";
  show(d20({ total: 25, rolls: [20], die: 20, critical: "hit" }));
  expect(screen.getByText("¡20 natural!")).toHaveClass("text-yellow-300");
  document.body.innerHTML = "";
  show(d20({ dc: undefined, outcome: undefined }));
  expect(screen.queryByText(/Necesita/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Lo consigue|No esta vez/)).not.toBeInTheDocument();
});

it("keeps the verdict up for the hold even when a newer event already arrived, then closes", () => {
  const view = render(<Probe events={ready(puzzle("p0", 0))} />);
  const roll = check("k1", 5, d20({}));
  view.rerender(<Probe events={ready(roll, puzzle("p0", 0))} />);
  view.rerender(
    <Probe events={ready(puzzle("p1", 6), roll, puzzle("p0", 0))} />,
  );
  advance(ROLL_DURATION_MS + OUTCOME_DELAY_MS);
  expect(screen.getByText("¡Lo consigue!")).toBeInTheDocument();
  advance(OUTCOME_HOLD_MS - 1);
  expect(screen.getByText("¡Lo consigue!")).toBeInTheDocument();
  advance(1);
  expect(screen.getByText("closed")).toBeInTheDocument();
});

it("keeps the first roll until its outcome has been held and then shows the roll that arrived meanwhile", () => {
  const view = render(<Probe events={ready(puzzle("p0", 0))} />);
  const first = check("k1", 5, d20({}));
  const second = check(
    "k2",
    6,
    d20({ rolls: [3], die: 3, total: 8, outcome: "failure" }),
  );
  view.rerender(<Probe events={ready(first, puzzle("p0", 0))} />);
  view.rerender(<Probe events={ready(second, first, puzzle("p0", 0))} />);
  expect(screen.getByRole("img", { name: "d20 rodando" })).toBeInTheDocument();
  advance(ROLL_DURATION_MS + OUTCOME_DELAY_MS);
  expect(screen.getByText("¡Lo consigue!")).toBeInTheDocument();
  advance(OUTCOME_HOLD_MS);
  expect(screen.getByRole("img", { name: "d20 rodando" })).toBeInTheDocument();
  advance(ROLL_DURATION_MS + OUTCOME_DELAY_MS);
  expect(screen.getByText("No esta vez")).toBeInTheDocument();
  advance(OUTCOME_HOLD_MS);
  expect(screen.getByText("closed")).toBeInTheDocument();
});

it("holds a decision that arrives during a roll until the roll is done", () => {
  const view = render(<Probe events={ready(puzzle("p0", 0))} />);
  const roll = check("k1", 5, d20({}));
  view.rerender(<Probe events={ready(roll, puzzle("p0", 0))} />);
  view.rerender(<Probe events={ready(ask("a1", 6), roll, puzzle("p0", 0))} />);
  expect(screen.queryByText("What does Borrelium do?")).not.toBeInTheDocument();
  advance(ROLL_DURATION_MS + OUTCOME_DELAY_MS + OUTCOME_HOLD_MS);
  expect(screen.getByText("What does Borrelium do?")).toBeInTheDocument();
});

function StageProbe({ events }: { events: Loadable<EventRecord[]> }) {
  return <p>{useReveal(events).stage}</p>;
}

it("keeps a physical roll's reveal on its timeline when the roll scrolls out of the events read", () => {
  const view = render(<StageProbe events={ready(puzzle("p0", 0))} />);
  const roll = check("k1", 5, d20({}), true);
  view.rerender(<StageProbe events={ready(roll, puzzle("p0", 0))} />);
  expect(screen.getByText("total")).toBeInTheDocument();
  view.rerender(
    <StageProbe
      events={ready(puzzle("p2", 7), puzzle("p1", 6), puzzle("p0", 0))}
    />,
  );
  expect(screen.getByText("total")).toBeInTheDocument();
  advance(OUTCOME_DELAY_MS);
  expect(screen.getByText("outcome")).toBeInTheDocument();
  advance(OUTCOME_HOLD_MS);
  expect(screen.getByText("done")).toBeInTheDocument();
});

it("shows a decision with its numbered options and something else, and leaves on the next event", () => {
  const view = render(<Probe events={ready(puzzle("p0", 0))} />);
  const question = ask("a1", 5);
  view.rerender(<Probe events={ready(question, puzzle("p0", 0))} />);
  expect(screen.getByText("Le toca a Borrelium")).toBeInTheDocument();
  expect(screen.getByText("What does Borrelium do?")).toBeInTheDocument();
  expect(
    screen.getAllByRole("listitem").map((item) => item.textContent),
  ).toEqual(["1Run", "2Fight", "3Otra cosa: ¡lo que se os ocurra!"]);
  view.rerender(
    <Probe events={ready(puzzle("p1", 6), question, puzzle("p0", 0))} />,
  );
  expect(screen.getByText("closed")).toBeInTheDocument();
});

it("takes a decision down after two minutes", () => {
  const view = render(<Probe events={ready(puzzle("p0", 0))} />);
  view.rerender(<Probe events={ready(ask("a1", 5), puzzle("p0", 0))} />);
  advance(DECISION_BAND_MS - 1);
  expect(screen.queryByText("closed")).not.toBeInTheDocument();
  advance(1);
  expect(screen.getByText("closed")).toBeInTheDocument();
});

it("spotlights the latest decision among the recent events, even after other events arrived", () => {
  expect(spotlightAsk(ready(ask("a1", 5), puzzle("p0", 0)))?.id).toBe("a1");
  expect(spotlightAsk(ready(puzzle("p1", 6), ask("a1", 5)))?.id).toBe("a1");
  expect(spotlightAsk(ready(ask("a2", 7), ask("a1", 5)))?.id).toBe("a2");
  expect(spotlightAsk(ready(puzzle("p1", 6)))).toBeUndefined();
  expect(spotlightAsk({ status: "loading" })).toBeUndefined();
});

it("shows a decision that is the newest event of the first load", () => {
  render(<Probe events={ready(ask("a1", 2), puzzle("p0", 0))} />);
  expect(screen.getByText("What does Borrelium do?")).toBeInTheDocument();
});
