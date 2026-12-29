import type { D20Breakdown, EventRecord, MapDoc } from "@taleweaver/core";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type {
  CampaignRecord,
  CharacterRecord,
  PlayerDoc,
} from "../src/lib/data";
import * as data from "../src/lib/data";
import { DECISION_BAND_MS } from "../src/lib/overlay";
import { PACE_DELAY_MS } from "../src/lib/pace";
import {
  OUTCOME_DELAY_MS,
  OUTCOME_HOLD_MS,
  ROLL_DURATION_MS,
} from "../src/lib/reveal";
import { caveMap, woundedFighter } from "./fixtures";

vi.mock("../src/lib/data", () => ({
  watchUser: vi.fn(),
  watchMembership: vi.fn(),
  watchCampaign: vi.fn(),
  watchCharacters: vi.fn(),
  watchEvents: vi.fn(),
  watchMap: vi.fn(),
  watchRecap: vi.fn(),
  watchMemberCount: vi.fn(),
  watchInvites: vi.fn(),
  loadOlderEvents: vi.fn(),
  setReadingPace: vi.fn(),
  signOut: vi.fn(),
}));

const campaign: CampaignRecord = {
  id: "c1",
  ownerUid: "alice",
  packId: "aethermoor",
  name: "The Lost Crown",
  language: "en",
  tutorial: true,
  createdAt: "2026-12-01T10:00:00.000Z",
  currentScene: "The group rests at the mill.",
  recapCount: 1,
  readingPace: "normal",
};

/** One live source of the mocked data: every subscription receives the current value and each later one. */
function source<T>(initial: T) {
  let value = initial;
  const listeners = new Set<{ data: (next: T) => void; error: () => void }>();
  return {
    reset: () => {
      value = initial;
      listeners.clear();
    },
    subscribe: (data: (next: T) => void, error: (cause: Error) => void) => {
      const listener = {
        data,
        error: () => {
          error(new Error("denied"));
        },
      };
      listeners.add(listener);
      data(value);
      return () => {
        listeners.delete(listener);
      };
    },
    push: (next: T) => {
      value = next;
      act(() => {
        for (const listener of listeners) listener.data(next);
      });
    },
    fail: () => {
      act(() => {
        for (const listener of listeners) listener.error();
      });
    },
  };
}

const sheet = (current: number): CharacterRecord[] => [
  {
    id: "k1",
    createdAt: "2026-12-01T10:00:00.000Z",
    sheet: { ...woundedFighter(), hp: { current, temp: 0 } },
  },
];

const stamp = (seconds: number) =>
  new Date(Date.UTC(2026, 11, 1, 10, 0, seconds)).toISOString();

const start: EventRecord = {
  id: "p0",
  type: "recap",
  createdAt: stamp(0),
  payload: { n: 1 },
};

const breakdown: D20Breakdown = {
  kind: "ability_check",
  mode: "none",
  rolls: [14],
  die: 14,
  modifiers: [{ label: "STR", value: 5 }],
  total: 19,
  dc: 15,
  outcome: "success",
};

const check = (seconds: number, physical?: true): EventRecord => ({
  id: `k${String(seconds)}`,
  type: "check",
  createdAt: stamp(seconds),
  payload: {
    characterId: "k1",
    characterName: "Brunhild",
    label: "Strength (Athletics) check",
    breakdown,
    ...(physical === undefined ? {} : { physical }),
  },
});

const damage = (seconds: number): EventRecord => ({
  id: `d${String(seconds)}`,
  type: "character_change",
  createdAt: stamp(seconds),
  payload: {
    characterId: "k1",
    characterName: "Brunhild",
    changes: [{ type: "damage", text: "4 damage", amount: -4 }],
  },
});

const ask = (seconds: number, question = "Open the door?"): EventRecord => ({
  id: `a${String(seconds)}`,
  type: "ask",
  createdAt: stamp(seconds),
  payload: {
    characterId: "k1",
    characterName: "Brunhild",
    question,
    options: ["Yes", "No"],
  },
});

const campaigns = source<CampaignRecord>(campaign);
const characters = source(sheet(9));
const events = source<EventRecord[]>([start]);
const maps = source<MapDoc | undefined>(undefined);

const fight: MapDoc = {
  ...caveMap,
  combat: { round: 1, order: ["t1"], turn: 0 },
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(stamp(60)));
  for (const each of [campaigns, characters, events, maps]) each.reset();
  vi.mocked(data.watchUser).mockImplementation((onChange) => {
    onChange({ uid: "alice", displayName: null, anonymous: false });
    return () => undefined;
  });
  vi.mocked(data.watchCampaign).mockImplementation((_id, onData, onError) =>
    campaigns.subscribe(onData, onError),
  );
  vi.mocked(data.watchCharacters).mockImplementation((_id, onData, onError) =>
    characters.subscribe(onData, onError),
  );
  vi.mocked(data.watchEvents).mockImplementation(
    (_id, count, onData, onError) =>
      events.subscribe((list) => {
        onData(list.slice(0, count));
      }, onError),
  );
  vi.mocked(data.watchMap).mockImplementation((_id, onData, onError) =>
    maps.subscribe(onData, onError),
  );
  vi.mocked(data.watchInvites).mockImplementation((_id, onData) => {
    onData([]);
    return () => undefined;
  });
  vi.mocked(data.watchMemberCount).mockImplementation((_id, onData) => {
    onData(0);
    return () => undefined;
  });
  vi.mocked(data.watchRecap).mockImplementation((_id, _n, onData) => {
    onData({
      n: 1,
      summary: "The heroes found the crown.",
      openThreads: [],
      currentScene: "",
      createdAt: stamp(0),
    });
    return () => undefined;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

function open(path: string) {
  act(() => {
    window.history.pushState(null, "", path);
  });
  return render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
const openTable = () => open("/campaigns/c1/table");

function openPlayer() {
  vi.mocked(data.watchUser).mockImplementation((onChange) => {
    onChange({ uid: "p1", displayName: null, anonymous: true });
    return () => undefined;
  });
  const membership: PlayerDoc = { joinedAt: stamp(0), characterId: "k1" };
  vi.mocked(data.watchMembership).mockImplementation((_id, _uid, onData) => {
    onData(membership);
    return () => undefined;
  });
  return open("/play/c1");
}

const advance = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

/** Nothing of `seconds` shows before its end, and `shown` is true right at it. */
function showsAfter(ms: number, shown: () => boolean) {
  advance(ms - 1);
  expect(shown()).toBe(false);
  advance(1);
  expect(shown()).toBe(true);
}

const has = (text: string | RegExp) => () => screen.queryByText(text) !== null;
const band = () =>
  screen.queryByText("Open the door?")?.closest("section") ?? null;
/** A roll shows its die both on the roll overlay or feed and, on the table, in the notice column. */
const landed = () =>
  screen.queryAllByRole("img", { name: "d20 showing 14" }).length > 0;
const rolling = () => screen.queryAllByRole("img", { name: "d20 rolling" });
const fullScreen = () =>
  rolling().find((die) => die.closest("section.absolute") !== null);
const header = () =>
  within(
    screen.getByRole("heading", { level: 1 }).parentElement ?? document.body,
  );

it("shows the stored state at once on opening, under StrictMode", () => {
  events.push([ask(1), start]);
  openTable();
  expect(screen.getByText("The group rests at the mill.")).toBeInTheDocument();
  expect(screen.getByText("HP 9/13")).toBeInTheDocument();
  expect(band()).not.toBeNull();
});

it("shows the latest stored state when reloaded while changes wait", () => {
  const view = openTable();
  characters.push(sheet(5));
  expect(screen.getByText("HP 9/13")).toBeInTheDocument();
  view.unmount();
  openTable();
  expect(screen.getByText("HP 5/13")).toBeInTheDocument();
});

it("shows damage on the card and in the notices together after 15 seconds", () => {
  openTable();
  events.push([damage(1), start]);
  characters.push(sheet(5));
  advance(PACE_DELAY_MS.other - 1);
  expect(screen.queryByText("HP 5/13")).not.toBeInTheDocument();
  expect(screen.queryByText("Brunhild -4 HP")).not.toBeInTheDocument();
  advance(1);
  expect(screen.getByText("HP 5/13")).toBeInTheDocument();
  expect(screen.getByText("Brunhild -4 HP")).toBeInTheDocument();
});

it("holds the scene and the map for 15 seconds", () => {
  openTable();
  campaigns.push({ ...campaign, currentScene: "The cave." });
  maps.push(caveMap);
  advance(PACE_DELAY_MS.other - 1);
  expect(screen.queryByText("The cave.")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("img", { name: "Map grid" }),
  ).not.toBeInTheDocument();
  advance(1);
  expect(screen.getByText("The cave.")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "Map grid" })).toBeInTheDocument();
});

it("shows a decision after 25 seconds, in the band and never over the whole screen", () => {
  openTable();
  events.push([ask(1), start]);
  showsAfter(PACE_DELAY_MS.decision, () => band() !== null);
  expect(band()).not.toHaveClass("absolute");
  expect(header().getByText("Brunhild's turn")).toBeInTheDocument();
  expect(
    header()
      .getAllByRole("listitem")
      .map((i) => i.textContent),
  ).toEqual(["1Yes", "2No", "3Something else: whatever you think of!"]);
});

it("never shows a change before one that arrived earlier", () => {
  openTable();
  events.push([damage(1), start]);
  advance(2000);
  events.push([check(3), damage(1), start]);
  advance(PACE_DELAY_MS.other - 2000 - 1);
  expect(screen.queryByText("Brunhild -4 HP")).not.toBeInTheDocument();
  expect(landed()).toBe(false);
  advance(1);
  expect(landed()).toBe(true);
  expect(screen.getByText("Brunhild -4 HP")).toBeInTheDocument();
});

it("releases exactly the snapshot received, without leaking a newer waiting event", () => {
  openTable();
  events.push([damage(1), start]);
  advance(5000);
  events.push([ask(6), damage(1), start]);
  advance(PACE_DELAY_MS.other - 5000);
  expect(screen.getByText("Brunhild -4 HP")).toBeInTheDocument();
  expect(band()).toBeNull();
});

it.each([
  ["slow", 15_000],
  ["fast", 6000],
] as const)(
  "applies the %s pace chosen while open to the next change",
  (readingPace, ms) => {
    openTable();
    campaigns.push({ ...campaign, readingPace });
    events.push([check(1), start]);
    showsAfter(ms, landed);
  },
);

it("tumbles an app roll over the whole table without its result until the delay ends", () => {
  openTable();
  events.push([check(1), start]);
  const covered = fullScreen()?.closest("section");
  expect(covered).toBeDefined();
  advance(PACE_DELAY_MS.roll - 1);
  expect(rolling()).not.toHaveLength(0);
  expect(document.body.innerHTML).not.toMatch(/19|showing|Needs|You did it|✓/);
  advance(1);
  expect(rolling()).toHaveLength(0);
  expect(landed()).toBe(true);
  expect(screen.queryByText("Needs 15")).not.toBeInTheDocument();
  advance(OUTCOME_DELAY_MS);
  expect(screen.getByText("Needs 15")).toBeInTheDocument();
  advance(OUTCOME_HOLD_MS);
  expect(landed()).toBe(true);
  expect(covered).not.toBeInTheDocument();
});

it("tumbles in the notice column, not full screen, during combat", () => {
  maps.push(fight);
  openTable();
  events.push([check(1), start]);
  expect(fullScreen()).toBeUndefined();
  expect(rolling()).toHaveLength(1);
  expect(document.body.innerHTML).not.toMatch(/· 19|showing|✓/);
  advance(PACE_DELAY_MS.roll);
  expect(landed()).toBe(true);
});

it("tumbles in the roll feed of the player page and keeps the history free of the waiting roll", async () => {
  openPlayer();
  events.push([check(1), start]);
  expect(rolling()).not.toHaveLength(0);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    await vi.advanceTimersByTimeAsync(100);
  });
  const history = within(screen.getByRole("dialog", { hidden: true }));
  expect(history.getAllByRole("listitem", { hidden: true })).toHaveLength(1);
  expect(document.body.innerHTML).not.toMatch(/19|showing|✓/);
  advance(PACE_DELAY_MS.roll);
  expect(history.getAllByRole("listitem", { hidden: true })).toHaveLength(2);
});

it("delays the changes of the player page", () => {
  openPlayer();
  characters.push(sheet(5));
  showsAfter(PACE_DELAY_MS.other, has("HP 5/13"));
});

it("keeps a physical roll hidden until its delay ends and shows it without tumbling", () => {
  openTable();
  events.push([check(1, true), start]);
  advance(PACE_DELAY_MS.roll - 1);
  expect(rolling()).toHaveLength(0);
  expect(landed()).toBe(false);
  advance(1);
  expect(rolling()).toHaveLength(0);
  expect(landed()).toBe(true);
});

it("reveals a released roll that arrives with a newer event in one release", () => {
  openTable();
  events.push([damage(2), check(1), start]);
  expect(rolling()).not.toHaveLength(0);
  advance(PACE_DELAY_MS.other);
  expect(landed()).toBe(true);
});

it("shows errors at once and drops what was waiting", () => {
  openTable();
  characters.push(sheet(5));
  characters.fail();
  expect(screen.getByRole("alert")).toBeInTheDocument();
  advance(PACE_DELAY_MS.other);
  expect(screen.queryByText("HP 5/13")).not.toBeInTheDocument();
});

it("leaves no timer behind when the page closes", () => {
  const view = openTable();
  characters.push(sheet(5));
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it("shows every change at once on the owner page, with the two second tumble", () => {
  open("/campaigns/c1");
  characters.push(sheet(5));
  expect(screen.getByText("HP 5/13")).toBeInTheDocument();
  events.push([check(1), start]);
  expect(rolling()).not.toHaveLength(0);
  showsAfter(ROLL_DURATION_MS, landed);
});

it.each([
  ["scene", caveMap],
  ["combat", fight],
])(
  "takes the band down on the next event or after 2 minutes in the %s screen",
  (_mode, map) => {
    maps.push(map);
    openTable();
    events.push([ask(1), start]);
    advance(PACE_DELAY_MS.decision);
    expect(band()).not.toBeNull();
    expect(screen.getByRole("img", { name: "Map grid" })).toBeInTheDocument();
    advance(DECISION_BAND_MS - 1);
    expect(band()).not.toBeNull();
    advance(1);
    expect(band()).toBeNull();

    events.push([ask(2), ask(1), start]);
    advance(PACE_DELAY_MS.decision);
    expect(band()).not.toBeNull();
    events.push([damage(3), ask(2), ask(1), start]);
    advance(PACE_DELAY_MS.other - 1);
    expect(band()).not.toBeNull();
    advance(1);
    expect(band()).toBeNull();
  },
);

it("keeps the band in the rest screen until a newer decision replaces it", () => {
  openTable();
  events.push([ask(1), start]);
  advance(PACE_DELAY_MS.decision);
  events.push([damage(2), ask(1), start]);
  advance(DECISION_BAND_MS * 2);
  expect(band()).not.toBeNull();
  events.push([ask(3, "Sleep?"), damage(2), ask(1), start]);
  advance(PACE_DELAY_MS.decision);
  expect(screen.getByText("Sleep?")).toBeInTheDocument();
  expect(band()).toBeNull();
});

const paceButton = (name: string) => screen.getByRole("button", { name });

it("saves the reading pace the owner selects and marks the stored one", async () => {
  vi.mocked(data.setReadingPace).mockResolvedValue();
  open("/campaigns/c1");
  expect(paceButton("Normal")).toHaveAttribute("aria-pressed", "true");
  await act(async () => {
    fireEvent.click(paceButton("Slow"));
    await Promise.resolve();
  });
  expect(data.setReadingPace).toHaveBeenCalledWith("c1", "slow");
  campaigns.push({ ...campaign, readingPace: "slow" });
  expect(paceButton("Slow")).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("says when the pace cannot be saved and keeps showing the one in force", async () => {
  vi.mocked(data.setReadingPace).mockRejectedValue(
    new Error("The server answered 500."),
  );
  open("/campaigns/c1");
  await act(async () => {
    fireEvent.click(paceButton("Fast"));
    await Promise.resolve();
  });
  expect(screen.getByRole("alert")).toHaveTextContent(
    "The reading pace could not be saved.",
  );
  expect(paceButton("Normal")).toHaveAttribute("aria-pressed", "true");
  expect(paceButton("Fast")).toHaveAttribute("aria-pressed", "false");
});

const rollOf = (seconds: number, die: number, reason: string): EventRecord => ({
  id: `k${String(seconds)}`,
  type: "check",
  createdAt: stamp(seconds),
  payload: {
    characterId: "k1",
    characterName: "Brunhild",
    label: "Strength (Athletics) check",
    reason,
    breakdown: { ...breakdown, die, rolls: [die], total: die + 5 },
  },
});
const face = (die: number) => () =>
  screen.queryAllByRole("img", { name: `d20 showing ${String(die)}` }).length >
  0;
const overlayOf = () => document.querySelector("section.absolute");

it("shows the history whole when its first snapshot is partial, without holding anything back", async () => {
  const many = Array.from({ length: 30 }, (_, index) => damage(30 - index));
  let complete: () => void = () => undefined;
  vi.mocked(data.watchEvents).mockImplementation(
    (_id, count, onData, onError) => {
      if (count !== 30)
        return events.subscribe((list) => {
          onData(list.slice(0, count));
        }, onError);
      onData(many.slice(0, 5));
      complete = () => {
        act(() => {
          onData(many);
        });
      };
      return () => undefined;
    },
  );
  events.push(many);
  openPlayer();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    await vi.advanceTimersByTimeAsync(100);
  });
  complete();
  const history = within(screen.getByRole("dialog", { hidden: true }));
  expect(history.getAllByRole("listitem", { hidden: true })).toHaveLength(30);
  characters.push(sheet(5));
  advance(PACE_DELAY_MS.other);
  expect(
    screen.getAllByText("HP 5/13", { exact: false }).length,
  ).toBeGreaterThan(0);
});

it("does not show waiting changes to a player who opens the character picker and leaves it", () => {
  openPlayer();
  events.push([check(1), damage(0), start]);
  characters.push(sheet(5));
  fireEvent.click(screen.getByRole("button", { name: "Change character" }));
  expect(screen.queryByText(/HP 5\/13/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByText(/HP 5\/13/)).not.toBeInTheDocument();
  expect(rolling()).not.toHaveLength(0);
  expect(landed()).toBe(false);
});

it.each([
  ["released one by one", [start]],
  ["released together", [damage(0), start]],
])(
  "tumbles the oldest of several waiting rolls and lands it, %s",
  (_case, before) => {
    openTable();
    events.push(before);
    events.push([rollOf(1, 2, "first"), ...before]);
    events.push([rollOf(2, 3, "second"), rollOf(1, 2, "first"), ...before]);
    events.push([
      rollOf(3, 4, "third"),
      rollOf(2, 3, "second"),
      rollOf(1, 2, "first"),
      ...before,
    ]);
    expect(within(fullScreenSection()).getByText(/first/)).toBeInTheDocument();
    const first = overlayOf();
    advance(before.length > 1 ? PACE_DELAY_MS.other : PACE_DELAY_MS.roll);
    expect(face(2)()).toBe(true);
    advance(OUTCOME_DELAY_MS + OUTCOME_HOLD_MS);
    expect(face(4)()).toBe(true);
    expect(overlayOf()).not.toBe(first);
  },
);

const fullScreenSection = () => {
  const section = overlayOf();
  if (!(section instanceof HTMLElement))
    throw new Error("no roll covers the screen");
  return section;
};

it("holds each event of one snapshot for its own delay, oldest first", () => {
  openTable();
  events.push([check(2), damage(1), start]);
  advance(PACE_DELAY_MS.other - 1);
  expect(screen.queryByText("Brunhild -4 HP")).not.toBeInTheDocument();
  expect(landed()).toBe(false);
  advance(1);
  expect(screen.getByText("Brunhild -4 HP")).toBeInTheDocument();
  expect(landed()).toBe(true);
});

it("shows at once a decision that arrives together with the event that answered it", () => {
  openTable();
  events.push([check(2), ask(1), start]);
  expect(band()).not.toBeNull();
  showsAfter(PACE_DELAY_MS.roll, landed);
});

it("never hides a shown event when an older one arrives late", () => {
  openTable();
  const later: EventRecord = { ...ask(5), id: "a5" };
  events.push([later, start]);
  advance(PACE_DELAY_MS.decision);
  events.push([later, damage(3), start]);
  expect(band()).not.toBeNull();
  expect(screen.queryByText("Brunhild -4 HP")).not.toBeInTheDocument();
  advance(PACE_DELAY_MS.other);
  expect(band()).not.toBeNull();
  expect(screen.getByText("Brunhild -4 HP")).toBeInTheDocument();
});

it("stops holding a decision once a newer event answers it", () => {
  openTable();
  events.push([ask(1), start]);
  advance(5000);
  events.push([check(6), ask(1), start]);
  expect(band()).not.toBeNull();
  showsAfter(PACE_DELAY_MS.roll, landed);
});

it.each([
  ["starts", undefined, fight, true],
  ["ends", fight, caveMap, false],
])(
  "lands a roll where it was tumbling when combat %s while it waits",
  (_case, before, after, full) => {
    maps.push(before);
    openTable();
    events.push([check(1), start]);
    expect(overlayOf() !== null).toBe(full);
    maps.push(after);
    events.push([check(1), start]);
    advance(PACE_DELAY_MS.other);
    expect(landed()).toBe(true);
    expect(overlayOf() !== null).toBe(full);
  },
);

it("keeps the next roll off the fight that starts while the previous one lands", () => {
  maps.push(caveMap);
  openTable();
  events.push([damage(1), start]);
  advance(2000);
  events.push([check(3), damage(1), start]);
  advance(2000);
  maps.push(fight);
  advance(3000);
  events.push([check(8), check(3), damage(1), start]);
  advance(PACE_DELAY_MS.other - 7000);
  expect(landed()).toBe(true);
  expect(overlayOf()).not.toBeNull();
  advance(OUTCOME_DELAY_MS + OUTCOME_HOLD_MS);
  expect(landed()).toBe(true);
  expect(overlayOf()).toBeNull();
});

it.each([
  ["scene", caveMap],
  ["combat", fight],
])(
  "shows a stored decision in the %s screen only for the time it has left",
  (_mode, map) => {
    maps.push(map);
    vi.setSystemTime(new Date(stamp(101)));
    events.push([ask(1), start]);
    openTable();
    expect(band()).not.toBeNull();
    advance(DECISION_BAND_MS - 100_000 - 1);
    expect(band()).not.toBeNull();
    advance(1);
    expect(band()).toBeNull();
  },
);

it("does not bring back a stored decision older than two minutes on a map", () => {
  maps.push(caveMap);
  vi.setSystemTime(new Date(stamp(122)));
  events.push([ask(1), start]);
  openTable();
  expect(band()).toBeNull();
});

it("shows a scene that was waiting when the campaign failed and came back", () => {
  openTable();
  campaigns.push({ ...campaign, currentScene: "The cave." });
  campaigns.fail();
  campaigns.push({ ...campaign, currentScene: "The cave." });
  expect(screen.getByText("The cave.")).toBeInTheDocument();
});

it("counts the delays on a clock that the wall clock cannot move", () => {
  openTable();
  characters.push(sheet(5));
  advance(PACE_DELAY_MS.other / 2);
  vi.setSystemTime(new Date(stamp(-3600)));
  showsAfter(PACE_DELAY_MS.other / 2, has("HP 5/13"));
});

it("keeps the order across different sources", () => {
  openTable();
  characters.push(sheet(5));
  advance(2000);
  events.push([check(1), start]);
  advance(PACE_DELAY_MS.other - 2000 - 1);
  expect(screen.queryByText("HP 5/13")).not.toBeInTheDocument();
  expect(landed()).toBe(false);
  advance(1);
  expect(screen.getByText("HP 5/13")).toBeInTheDocument();
  expect(landed()).toBe(true);
});

it.each([
  ["scene", caveMap],
  ["combat", fight],
])(
  "shows the party's Hit Points together with the band in the %s screen",
  (_mode, map) => {
    maps.push(map);
    events.push([ask(59), start]);
    openTable();
    expect(band()).not.toBeNull();
    expect(
      screen.getByRole("progressbar", { name: "Hit points" }),
    ).toBeVisible();
  },
);

it("shows a decision in the band after a full-screen roll on the table view", () => {
  openTable();
  events.push([check(1), start]);
  advance(PACE_DELAY_MS.roll);
  expect(overlayOf()).not.toBeNull();
  advance(OUTCOME_DELAY_MS + OUTCOME_HOLD_MS);
  expect(overlayOf()).toBeNull();
  events.push([ask(2), check(1), start]);
  advance(PACE_DELAY_MS.decision);
  expect(overlayOf()).toBeNull();
  expect(band()).not.toBeNull();
});
