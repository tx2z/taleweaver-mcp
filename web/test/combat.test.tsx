import type {
  D20Breakdown,
  DiceBreakdown,
  EventRecord,
  GameMap,
  MapDoc,
} from "@taleweaver/core";
import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CombatBoard } from "../src/components/CombatScreen";
import { MapView } from "../src/components/MapView";
import { combatants, combatWindow, lastAction } from "../src/lib/combat";
import { StringsContext, stringsFor } from "../src/lib/i18n";
import { useOverlay } from "../src/lib/overlay";
import { useReveal } from "../src/lib/reveal";
import type { Loadable } from "../src/lib/hooks";
import { mapFor } from "../src/lib/maps";
import { screenMode } from "../src/lib/screen";
import { caveMap, woundedFighter } from "./fixtures";

vi.mock("../src/lib/data", () => ({ watchEvents: vi.fn() }));

const found = mapFor("aethermoor", "crystal-caves");
if (found === undefined) throw new Error("the cave map is missing");
const map: GameMap = found;
const characters = [
  { id: "k1", createdAt: "2026-12-01T10:00:00.000Z", sheet: woundedFighter() },
];

const fight: MapDoc = {
  ...caveMap,
  tokens: [
    {
      id: "t1",
      kind: "character",
      characterId: "k1",
      label: "Brunhild",
      x: 3,
      y: 14,
    },
    {
      id: "t2",
      kind: "creature",
      label: "Shadow wisp",
      sprite: "shadow-wisps",
      side: "foe",
      hp: { current: 4, max: 16 },
      ac: 12,
      x: 4,
      y: 13,
    },
    {
      id: "t3",
      kind: "creature",
      label: "Spark",
      sprite: "shadow-wisps",
      side: "foe",
      hp: { current: 0, max: 5 },
      ac: 10,
      x: 5,
      y: 13,
    },
  ],
  combat: { round: 2, order: ["t1", "t2", "t3"], turn: 1 },
};

const stamp = (seconds: number) =>
  new Date(Date.UTC(2026, 11, 1, 10, 0, seconds)).toISOString();

const d20 = (
  kind: D20Breakdown["kind"],
  total: number,
  dc: number,
): D20Breakdown => ({
  kind,
  mode: "none",
  rolls: [total - 5],
  die: total - 5,
  modifiers: [{ label: "str", value: 5 }],
  total,
  dc,
  outcome: total >= dc ? "success" : "failure",
});

const check = (
  id: string,
  seconds: number,
  breakdown: D20Breakdown,
): EventRecord => ({
  id,
  type: "check",
  createdAt: stamp(seconds),
  payload: {
    characterId: "k1",
    characterName: "Brunhild",
    label: "Short sword attack",
    breakdown,
  },
});

const damageDice: DiceBreakdown = {
  kind: "dice",
  expression: "1d8+3",
  critical: false,
  terms: [
    {
      kind: "dice",
      sign: 1,
      count: 1,
      sides: 8,
      rolls: [{ value: 4, kept: true }],
      subtotal: 4,
    },
    { kind: "constant", value: 3 },
  ],
  total: 7,
};

const hit = (id: string, seconds: number): EventRecord => ({
  id,
  type: "map",
  createdAt: stamp(seconds),
  payload: {
    text: "hit",
    hits: [
      {
        label: "Shadow wisp",
        amount: 7,
        current: 4,
        max: 16,
        breakdown: damageDice,
      },
    ],
  },
});

const selfDamage = (id: string, seconds: number): EventRecord => ({
  id,
  type: "character_change",
  createdAt: stamp(seconds),
  payload: {
    characterId: "k1",
    characterName: "Brunhild",
    changes: [{ type: "damage", text: "takes 3 damage", amount: -3 }],
  },
});

const attack = check("a1", 1, d20("attack_roll", 22, 15));

const ready = (...events: EventRecord[]): Loadable<EventRecord[]> => ({
  status: "ready",
  value: events,
});

it("gives combat priority over the scene", () => {
  expect(screenMode({ map, state: fight })).toBe("combat");
  expect(screenMode({ map, state: caveMap })).toBe("scene");
  expect(screenMode("none")).toBe("rest");
});

it("pairs an attack with the map hit that follows it", () => {
  const action = lastAction([hit("h1", 2), attack]);
  expect(action?.attack.id).toBe("a1");
  expect(action?.damage).toEqual([
    { target: "Shadow wisp", amount: 7, breakdown: damageDice },
  ]);
});

it("pairs an attack with a character damage change", () => {
  expect(lastAction([selfDamage("c1", 2), attack])?.damage).toEqual([
    { target: "Brunhild", amount: 3 },
  ]);
});

it("shows an attack without damage as a miss", () => {
  expect(lastAction([attack])?.damage).toEqual([]);
  expect(lastAction([])).toBeUndefined();
});

it("resets at the next check: damage after another check is not the first attack's", () => {
  const second = check("a2", 3, d20("attack_roll", 9, 15));
  expect(lastAction([second, hit("h1", 2), attack])?.attack.id).toBe("a2");
  expect(lastAction([second, hit("h1", 2), attack])?.damage).toEqual([]);
  const save = check("s1", 2, d20("saving_throw", 12, 10));
  expect(lastAction([hit("h1", 3), save, attack])?.damage).toEqual([]);
});

it("rings creature tokens by their side", () => {
  const sides = {
    ...fight,
    tokens: [
      ...fight.tokens.slice(0, 2),
      {
        id: "t3",
        kind: "creature" as const,
        label: "Spark",
        sprite: "x",
        x: 5,
        y: 13,
        side: "ally" as const,
      },
      {
        id: "t4",
        kind: "creature" as const,
        label: "Cat",
        sprite: "x",
        side: "neutral" as const,
        x: 6,
        y: 13,
      },
    ],
  };
  render(<MapView map={map} state={sides} characters={characters} fog="dim" />);
  expect(screen.getByRole("img", { name: "Shadow wisp" })).toHaveClass(
    "ring-red-500",
  );
  expect(screen.getByRole("img", { name: "Spark" })).toHaveClass(
    "ring-green-500",
  );
  expect(screen.getByRole("img", { name: "Cat" })).toHaveClass("ring-gray-400");
  expect(screen.getByRole("img", { name: "Brunhild" })).not.toHaveClass(
    "ring-2",
  );
});

function Board({
  state,
  action,
}: {
  state: MapDoc;
  action?: ReturnType<typeof lastAction>;
}) {
  return (
    <StringsContext.Provider value={stringsFor("es")}>
      <CombatBoard
        loaded={{ map, state }}
        characters={characters}
        action={action}
        className=""
      />
    </StringsContext.Provider>
  );
}

it("renders the round, whose turn it is, the order with defeated crossed out, and the Hit Points", () => {
  render(<Board state={fight} action={lastAction([hit("h1", 2), attack])} />);
  expect(screen.getByText("RONDA 2")).toBeInTheDocument();
  expect(screen.getByText("Le toca a Shadow wisp")).toBeInTheDocument();
  const order = within(
    screen.getByRole("list", { name: "Orden de turnos" }),
  ).getAllByRole("listitem");
  expect(order.map((item) => item.textContent)).toEqual([
    "Brunhild",
    "Shadow wisp",
    "Spark",
  ]);
  expect(order[1]).toHaveAttribute("aria-current", "true");
  expect(order[2]).toHaveClass("line-through");
  const foes = within(screen.getByRole("list", { name: "Enemigos" }));
  expect(foes.getByText("4/16")).toBeInTheDocument();
  expect(foes.getByText("CA 12")).toBeInTheDocument();
  expect(
    within(screen.getByRole("list", { name: "Héroes" })).getByText("5/13"),
  ).toBeInTheDocument();
  const box = within(screen.getByRole("region", { name: "Última acción" }));
  expect(box.getByText(/vs CA 15/)).toHaveClass("text-emerald-400");
  expect(box.getByText("7 de daño")).toBeInTheDocument();
});

it("shakes a panel line when its Hit Points drop", () => {
  vi.useFakeTimers();
  const view = render(<Board state={fight} />);
  const line = () =>
    within(screen.getByRole("list", { name: "Enemigos" }))
      .getByText("Shadow wisp")
      .closest("li");
  expect(line()).toHaveAttribute("data-hit", "false");
  const wounded = {
    ...fight,
    tokens: fight.tokens.map((token) =>
      token.id === "t2" ? { ...token, hp: { current: 1, max: 16 } } : token,
    ),
  };
  view.rerender(<Board state={wounded} />);
  expect(line()).toHaveAttribute("data-hit", "true");
  act(() => {
    vi.advanceTimersByTime(1000);
  });
  expect(line()).toHaveAttribute("data-hit", "false");
  vi.useRealTimers();
});

const hiddenFoe: MapDoc = {
  ...fight,
  tokens: [
    ...fight.tokens,
    {
      id: "t4",
      kind: "creature",
      label: "Lurker",
      sprite: "crystal-spiders",
      side: "foe",
      hp: { current: 9, max: 9 },
      x: 4,
      y: 2,
    },
  ],
  combat: { round: 2, order: ["t1", "t2", "t3", "t4"], turn: 3 },
};

it("leaves tokens on unrevealed cells out of the combat: order, name of the turn, panels and window", () => {
  expect(
    combatants(map, hiddenFoe, characters).map((combatant) => combatant.name),
  ).toEqual(["Brunhild", "Shadow wisp", "Spark"]);
  expect(combatWindow(map, hiddenFoe)).toEqual(combatWindow(map, fight));
  render(<Board state={hiddenFoe} />);
  expect(screen.queryByText("Lurker")).not.toBeInTheDocument();
  expect(screen.queryByText(/Le toca a/)).not.toBeInTheDocument();
});

it("falls back to the revealed part of the map when no token in play is revealed", () => {
  const alone: MapDoc = {
    ...hiddenFoe,
    combat: { round: 1, order: ["t4"], turn: 0 },
  };
  expect(combatWindow(map, alone)).toEqual(
    combatWindow(map, { ...alone, combat: undefined }),
  );
  expect(
    combatWindow(map, alone).y + combatWindow(map, alone).height - 1,
  ).toBeGreaterThan(10);
});

it("lists neutral combatants with their Hit Points in their own panel", () => {
  const withCat: MapDoc = {
    ...fight,
    tokens: [
      ...fight.tokens,
      {
        id: "t5",
        kind: "creature",
        label: "Cat",
        sprite: "x",
        side: "neutral",
        hp: { current: 3, max: 4 },
        x: 4,
        y: 14,
      },
    ],
    combat: { round: 2, order: ["t1", "t2", "t3", "t5"], turn: 0 },
  };
  render(<Board state={withCat} />);
  const panel = within(screen.getByRole("list", { name: "Neutrales" }));
  expect(panel.getByText("Cat")).toBeInTheDocument();
  expect(panel.getByText("3/4")).toBeInTheDocument();
  expect(
    within(screen.getByRole("list", { name: "Enemigos" })).queryByText("Cat"),
  ).not.toBeInTheDocument();
});

it("keys several hits on the same target without a duplicate key warning", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const twice = { target: "Shadow wisp", amount: 3 };
  const base = lastAction([attack]);
  if (base === undefined) throw new Error("the attack is missing");
  render(<Board state={fight} action={{ ...base, damage: [twice, twice] }} />);
  expect(error).not.toHaveBeenCalled();
  error.mockRestore();
});

function Probe({
  events,
  inCombat,
}: {
  events: Loadable<EventRecord[]>;
  inCombat: boolean;
}) {
  const overlay = useOverlay(useReveal(events, inCombat));
  return <p>{overlay?.kind ?? "closed"}</p>;
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it("keeps a roll out of the overlay during combat but still opens a decision", () => {
  const first: EventRecord = {
    id: "p0",
    type: "recap",
    createdAt: stamp(0),
    payload: { n: 1 },
  };
  const decision: EventRecord = {
    id: "q1",
    type: "ask",
    createdAt: stamp(9),
    payload: {
      characterId: "k1",
      characterName: "Brunhild",
      question: "What now?",
      options: ["Run", "Fight"],
    },
  };
  const view = render(<Probe events={ready(first)} inCombat />);
  view.rerender(<Probe events={ready(attack, first)} inCombat />);
  expect(screen.getByText("closed")).toBeInTheDocument();
  view.rerender(<Probe events={ready(decision, attack, first)} inCombat />);
  expect(screen.getByText("ask")).toBeInTheDocument();
});
