import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EventFeed } from "../src/components/EventFeed";
import * as data from "../src/lib/data";
import type { EventRecord } from "../src/lib/data";
import { D20Die } from "../src/components/D20Die";
import {
  dieFace,
  eventSummary,
  eventText,
  readableEventText,
} from "../src/lib/feed";
import { checkLabel, stringsFor } from "../src/lib/i18n";
import { NoticeColumn } from "../src/components/NoticeColumn";
import { useEvents } from "../src/lib/hooks";
import {
  ROLL_DURATION_MS,
  OUTCOME_DELAY_MS,
  OUTCOME_HOLD_MS,
  useReveal,
} from "../src/lib/reveal";

vi.mock("../src/lib/data", () => ({
  watchEvents: vi.fn(),
  watchMap: vi.fn(),
  loadOlderEvents: vi.fn(),
}));

const stamp = (n: number) =>
  new Date(Date.UTC(2026, 11, 1, 10, 0, n)).toISOString();

const check = (n: number): EventRecord => ({
  id: `e${String(n)}`,
  type: "check",
  createdAt: stamp(n),
  payload: {
    characterId: "k1",
    characterName: "Lyra",
    label: `Check ${String(n)}`,
    breakdown: {
      kind: "ability_check",
      mode: "none",
      rolls: [n],
      die: n,
      modifiers: [{ label: "DEX", value: 3 }],
      total: n + 3,
      dc: 10,
      outcome: n + 3 >= 10 ? "success" : "failure",
    },
  },
});

/** Events e1..e`total`, newest first, like Firestore returns them. */
const newestFirst = (total: number, count: number) =>
  Array.from({ length: Math.min(count, total) }, (_, i) => check(total - i));

let total = 0;
let publish: (events: EventRecord[]) => void = () => undefined;

beforeEach(() => {
  vi.mocked(data.watchMap).mockImplementation((_id, onData) => {
    onData(undefined);
    return () => undefined;
  });
  vi.mocked(data.watchEvents).mockImplementation((_id, count, onData) => {
    onData(newestFirst(total, count));
    publish = (events) => {
      onData(events.slice(0, count));
    };
    return () => undefined;
  });
});

afterEach(() => {
  vi.resetAllMocks();
});

it("summarises a check as character, label and total with the outcome mark", () => {
  expect(eventSummary(check(14))).toBe("Lyra · Check 14 · 17 ✓");
  expect(eventSummary(check(2))).toBe("Lyra · Check 2 · 5 ✗");
});

it("shows one highlighted event with its breakdown and four summaries", () => {
  total = 10;
  render(<EventFeed campaignId="c1" />);
  expect(data.watchEvents).toHaveBeenCalledWith(
    "c1",
    20,
    expect.any(Function),
    expect.any(Function),
  );
  const latest = screen.getByRole("region", { name: "Latest event" });
  expect(latest).toHaveTextContent(
    "Lyra, Check 10: d20 (10) + DEX 3 = 13 vs DC 10: success",
  );
  const previous = within(
    screen.getByRole("list", { name: "Previous events" }),
  ).getAllByRole("listitem");
  expect(previous.map((item) => item.textContent)).toEqual([
    "Lyra · Check 9 · 12 ✓",
    "Lyra · Check 8 · 11 ✓",
    "Lyra · Check 7 · 10 ✓",
    "Lyra · Check 6 · 9 ✗",
  ]);
  for (const element of [latest, ...previous])
    expect(element.closest(".retro, .font-pixel")).toBeNull();
});

it("updates the compact feed live", () => {
  total = 6;
  render(<EventFeed campaignId="c1" />);
  publish(newestFirst(7, 5));
  return waitFor(() => {
    expect(
      screen.getByRole("region", { name: "Latest event" }),
    ).toHaveTextContent("Check 7");
  });
});

it("opens the full history with every breakdown and pages older events", async () => {
  total = 31;
  vi.mocked(data.loadOlderEvents).mockResolvedValue([check(1)]);
  render(<EventFeed campaignId="c1" />);
  await userEvent.click(screen.getByRole("button", { name: "Show all" }));
  const dialog = await screen.findByRole("dialog", { hidden: true });
  expect(data.watchEvents).toHaveBeenCalledWith(
    "c1",
    30,
    expect.any(Function),
    expect.any(Function),
  );
  expect(
    within(dialog).getAllByRole("listitem", { hidden: true }),
  ).toHaveLength(30);
  expect(
    within(dialog).getAllByText(/d20 \(\d+\) \+ DEX 3 = \d+ vs DC 10/),
  ).toHaveLength(30);

  await userEvent.click(
    within(dialog).getByRole("button", { name: "Load more", hidden: true }),
  );
  expect(data.loadOlderEvents).toHaveBeenCalledWith("c1", "e2", 30);
  await waitFor(() => {
    expect(
      within(dialog).getAllByRole("listitem", { hidden: true }),
    ).toHaveLength(31);
  });
  expect(
    within(dialog).queryByRole("button", { name: "Load more", hidden: true }),
  ).not.toBeInTheDocument();
});

it("keeps the history live and closes with Escape", async () => {
  total = 3;
  render(<EventFeed campaignId="c1" />);
  await userEvent.click(screen.getByRole("button", { name: "Show all" }));
  const dialog = await screen.findByRole("dialog", { hidden: true });
  expect(
    within(dialog).queryByRole("button", { name: "Load more", hidden: true }),
  ).not.toBeInTheDocument();
  publish(newestFirst(4, 30));
  await waitFor(() => {
    expect(
      within(dialog).getAllByRole("listitem", { hidden: true }),
    ).toHaveLength(4);
  });
  await userEvent.keyboard("{Escape}");
  await waitFor(() => {
    expect(
      screen.queryByRole("dialog", { hidden: true }),
    ).not.toBeInTheDocument();
  });
});

it("shows the natural d20 and animates it only for events that arrive live", () => {
  total = 6;
  vi.useFakeTimers();
  render(<EventFeed campaignId="c1" />);
  expect(screen.getByRole("img", { name: "d20 showing 6" })).not.toHaveClass(
    "motion-safe:animate-d20",
  );
  act(() => {
    publish(newestFirst(7, 5));
  });
  expect(screen.getByRole("img", { name: "d20 rolling" })).toBeInTheDocument();
  act(() => {
    vi.advanceTimersByTime(ROLL_DURATION_MS);
  });
  const die = screen.getByRole("img", { name: "d20 showing 7" });
  expect(die).toHaveClass("motion-safe:animate-d20");
  vi.useRealTimers();
});

it("glows on a natural 20 and a natural 1 and is a plain static die otherwise", () => {
  const face = (value: number, glow?: "hit" | "miss") => (
    <D20Die
      face={glow === undefined ? { value } : { value, glow }}
      animate={false}
    />
  );
  const { rerender } = render(face(20, "hit"));
  expect(
    screen.getByRole("img", { name: "d20 showing 20" }).getAttribute("class"),
  ).toContain("#c9a45c");
  rerender(face(1, "miss"));
  expect(
    screen.getByRole("img", { name: "d20 showing 1" }).getAttribute("class"),
  ).toContain("#e5484d");
  rerender(face(12));
  const plain =
    screen.getByRole("img", { name: "d20 showing 12" }).getAttribute("class") ??
    "";
  expect(plain).not.toContain("drop-shadow");
  expect(plain).not.toContain("animate");
});

it("takes the die from the natural d20 of a check and the total of a roll", () => {
  expect(dieFace(check(17))).toEqual({ value: 17 });
  expect(dieFace(check(20))).toEqual({ value: 20, glow: "hit" });
  expect(dieFace(check(1))).toEqual({ value: 1, glow: "miss" });
  expect(
    dieFace({ type: "recap", createdAt: stamp(1), payload: { n: 1 } }),
  ).toBeUndefined();
  expect(
    dieFace({ type: "map", createdAt: stamp(1), payload: { text: "x" } }),
  ).toBeUndefined();
});

it("glows on the critical range of an attack, not only on a natural 20", () => {
  const attack = check(19);
  if (attack.type !== "check" || attack.payload.breakdown === undefined)
    throw new Error("fixture");
  const critical = {
    ...attack,
    payload: {
      ...attack.payload,
      breakdown: { ...attack.payload.breakdown, critical: "hit" as const },
    },
  };
  expect(dieFace(critical)).toEqual({ value: 19, glow: "hit" });
});

it("shows the d20 of a free roll that keeps one d20 and the total of any other roll", () => {
  const roll = (
    expression: string,
    terms: Extract<
      EventRecord,
      { type: "roll" }
    >["payload"]["breakdown"]["terms"],
    total: number,
  ): EventRecord => ({
    id: "r",
    type: "roll",
    createdAt: stamp(1),
    payload: {
      breakdown: { kind: "dice", expression, critical: false, terms, total },
    },
  });
  const d20 = (value: number) => ({
    kind: "dice" as const,
    sign: 1 as const,
    count: 1,
    sides: 20,
    subtotal: value,
    rolls: [{ value, kept: true }],
  });
  const plus5 = { kind: "constant" as const, value: 5 };
  expect(dieFace(roll("1d20+5", [d20(20), plus5], 25))).toEqual({
    value: 20,
    glow: "hit",
  });
  expect(dieFace(roll("1d20+5", [d20(12), plus5], 17))).toEqual({ value: 12 });
  expect(dieFace(roll("1d20+1d20", [d20(12), d20(3)], 15))).toEqual({
    value: 15,
  });
  expect(
    dieFace(roll("1d20-5", [{ ...d20(12), sign: -1 as const }, plus5], 7)),
  ).toEqual({ value: 7 });
});

it("keeps events that leave the live window and disables Load more while loading", async () => {
  total = 31;
  let release: (page: EventRecord[]) => void = () => undefined;
  vi.mocked(data.loadOlderEvents).mockReturnValue(
    new Promise((resolve) => (release = resolve)),
  );
  render(<EventFeed campaignId="c1" />);
  await userEvent.click(screen.getByRole("button", { name: "Show all" }));
  const dialog = await screen.findByRole("dialog", { hidden: true });
  const more = within(dialog).getByRole("button", {
    name: "Load more",
    hidden: true,
  });
  await userEvent.click(more);
  expect(more).toBeDisabled();
  act(() => {
    release([check(1), check(2)]);
  });
  await waitFor(() => {
    expect(
      within(dialog).getAllByRole("listitem", { hidden: true }),
    ).toHaveLength(31);
  });
  act(() => {
    publish(newestFirst(32, 30));
  });
  await waitFor(() => {
    expect(
      within(dialog).getAllByRole("listitem", { hidden: true }),
    ).toHaveLength(32);
  });
});

const advantageCheck: EventRecord = {
  id: "adv",
  type: "check",
  createdAt: stamp(30),
  payload: {
    characterId: "k1",
    characterName: "Lyra",
    label: "Strength (Athletics) check",
    breakdown: {
      kind: "ability_check",
      mode: "advantage",
      rolls: [20, 1],
      die: 20,
      modifiers: [{ label: "STR", value: 3 }],
      total: 23,
      dc: 15,
      outcome: "success",
      critical: undefined,
    },
  },
};

it("reads a roll with advantage in plain words in Spanish and English", () => {
  expect(readableEventText(advantageCheck, stringsFor("es"))).toBe(
    "Lyra, Atletismo (Fuerza): 🎲20 🎲1 (se queda el 20) + 3 Fuerza = 23 vs dificultad 15 ✓",
  );
  expect(readableEventText(advantageCheck, stringsFor("en"))).toBe(
    "Lyra, Strength (Athletics) check: 🎲20 🎲1 (keeps the 20) + 3 Strength = 23 vs difficulty 15 ✓",
  );
});

it("reads attacks against AC and translates check labels, keeping unknown ones", () => {
  const es = stringsFor("es");
  expect(checkLabel("Dexterity saving throw", es)).toBe(
    "Salvación de Destreza",
  );
  expect(checkLabel("Initiative", es)).toBe("Iniciativa");
  expect(checkLabel("Wisdom check", es)).toBe("Prueba de Sabiduría");
  expect(checkLabel("Something else", es)).toBe("Something else");
  expect(checkLabel("Shortsword attack", es)).toBe("Ataque con espada corta");
  expect(checkLabel("Unarmed Strike attack", es)).toBe(
    "Ataque con golpe sin armas",
  );
  expect(checkLabel("Fire Bolt spell attack", es)).toBe(
    "Ataque de conjuro: Rayo de fuego",
  );
  expect(checkLabel("Shortsword attack", stringsFor("en"))).toBe(
    "Shortsword attack",
  );
  expect(stringsFor("pt-BR").hitPointsShort).toBe("HP");
  expect(stringsFor("es-MX").hitPointsShort).toBe("PG");
});

const damage = (n: number): EventRecord => ({
  id: `d${String(n)}`,
  type: "character_change",
  createdAt: stamp(n),
  payload: {
    characterId: "k1",
    characterName: "Lyra",
    changes: [{ type: "damage", text: "Lyra: took 4 damage" }],
  },
});

function Column({ campaignId }: { campaignId: string }) {
  const reveal = useReveal(useEvents(campaignId, 20));
  return <NoticeColumn reveal={reveal} packId="aethermoor" map="none" />;
}

/** Renders `ui` with a feed that starts at `check(1)` and returns the function that publishes newer events. */
function renderLive(ui: React.ReactElement) {
  vi.useFakeTimers();
  let push: (events: EventRecord[]) => void = () => undefined;
  vi.mocked(data.watchEvents).mockImplementation((_id, count, onData) => {
    onData([check(1)]);
    push = (events) => {
      act(() => {
        onData(events.slice(0, count));
      });
    };
    return () => undefined;
  });
  render(ui);
  return (events: EventRecord[]) => {
    push(events);
  };
}

const latest = () => screen.getByRole("region", { name: "Latest event" });
const revealing = () => screen.getByRole("listitem", { name: "Latest event" });

it("reveals a live roll in the notice column in stages and shows an old one at once", () => {
  const push = renderLive(<Column campaignId="c1" />);
  expect(screen.getByText("Lyra · Check 1 · 4 ✗")).toHaveClass("text-red-400");
  push([check(5), check(1)]);
  expect(screen.getByRole("img", { name: "d20 rolling" })).toBeInTheDocument();
  expect(revealing()).toHaveTextContent("Lyra, Check 5...");
  act(() => {
    vi.advanceTimersByTime(ROLL_DURATION_MS);
  });
  expect(
    screen.getByRole("img", { name: "d20 showing 5" }),
  ).toBeInTheDocument();
  expect(revealing()).toHaveTextContent("Lyra, Check 5 · 8");
  expect(revealing()).not.toHaveTextContent("✗");
  act(() => {
    vi.advanceTimersByTime(OUTCOME_DELAY_MS);
  });
  expect(screen.getByText("Lyra · Check 5 · 8 ✗")).toHaveClass("text-red-400");
  vi.useRealTimers();
});

it("holds an event that arrives during a reveal until the outcome has been held", () => {
  const push = renderLive(<Column campaignId="c1" />);
  push([check(5), check(1)]);
  push([damage(6), check(5), check(1)]);
  expect(screen.getByRole("img", { name: "d20 rolling" })).toBeInTheDocument();
  expect(screen.queryByText(/took 4 damage/)).not.toBeInTheDocument();
  act(() => {
    vi.advanceTimersByTime(ROLL_DURATION_MS);
  });
  expect(screen.queryByText(/took 4 damage/)).not.toBeInTheDocument();
  act(() => {
    vi.advanceTimersByTime(OUTCOME_DELAY_MS);
  });
  expect(screen.queryByText(/took 4 damage/)).not.toBeInTheDocument();
  act(() => {
    vi.advanceTimersByTime(OUTCOME_HOLD_MS);
  });
  expect(screen.getByText(/took 4 damage/)).toBeInTheDocument();
  expect(screen.getByText("Lyra · Check 5 · 8 ✗")).toBeInTheDocument();
  vi.useRealTimers();
});

it("reveals a live roll in stages on the roll feed too", () => {
  const push = renderLive(<EventFeed campaignId="c1" />);
  push([check(5), check(1)]);
  expect(screen.getByRole("img", { name: "d20 rolling" })).toBeInTheDocument();
  expect(latest()).not.toHaveTextContent("✗");
  act(() => {
    vi.advanceTimersByTime(ROLL_DURATION_MS + OUTCOME_DELAY_MS);
  });
  expect(
    screen.getByRole("img", { name: "d20 showing 5" }),
  ).toBeInTheDocument();
  vi.useRealTimers();
});

it("writes the lines of a map event in the campaign language and keeps unknown ones", () => {
  const map = (text: string): EventRecord => ({
    id: "m1",
    type: "map",
    createdAt: stamp(1),
    payload: { text },
  });
  const es = stringsFor("es");
  expect(
    eventText(map("Lyra moved to 3,4 (2 squares, dash); reveals Garden"), es),
  ).toBe("Lyra se mueve a 3,4 (2 casillas, carrera); descubre Garden");
  expect(eventText(map("Spider takes 5 damage; Goblin defeated"), es)).toBe(
    "Spider recibe 5 de daño; Goblin cae derrotado",
  );
  expect(eventText(map("Combat: Lyra, Spider"), es)).toBe(
    "Combate: Lyra, Spider",
  );
  expect(eventText(map("Lyra moved out of sight"), es)).toBe(
    "Lyra se pierde de vista",
  );
  expect(eventText(map("Spider regains 3 HP"), es)).toBe(
    "Spider recupera 3 PG",
  );
  expect(eventText(map("Spider (t2) placed at 1,1"), es)).toBe(
    "Spider entra en el mapa en 1,1",
  );
  expect(eventText(map("Spider removed"), es)).toBe("Spider sale del mapa");
  expect(eventText(map("Garden revealed"), es)).toBe("Nueva zona: Garden");
  expect(eventText(map("Something new"), es)).toBe("Something new");
  expect(
    eventText(
      map("Lyra moved to 3,4 (1 square); reveals Garden"),
      stringsFor("en"),
    ),
  ).toBe("Lyra moved to 3,4 (1 square); reveals Garden");
});
