import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { CampaignRecord, EventRecord } from "../src/lib/data";
import * as data from "../src/lib/data";
import { PACE_DELAY_MS } from "../src/lib/pace";
import { caveMap, woundedFighter } from "./fixtures";

vi.mock("../src/lib/data", () => ({
  watchUser: vi.fn(),
  watchRecap: vi.fn(),
  watchMemberCount: vi.fn(),
  watchInvites: vi.fn(),
  createInvite: vi.fn(),
  revokeInvite: vi.fn(),
  watchOwnerCampaigns: vi.fn(),
  watchCampaign: vi.fn(),
  watchCharacters: vi.fn(),
  watchEvents: vi.fn(),
  watchMap: vi.fn(),
  loadOlderEvents: vi.fn(),
  signInWithGoogle: vi.fn(),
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

const events: EventRecord[] = [
  {
    id: "e2",
    type: "roll",
    createdAt: "2026-12-01T10:05:00.000Z",
    payload: {
      reason: "Damage",
      breakdown: {
        kind: "dice",
        expression: "2d6+3",
        terms: [
          {
            kind: "dice",
            sign: 1,
            count: 2,
            sides: 6,
            subtotal: 9,
            rolls: [
              { value: 4, kept: true },
              { value: 5, kept: true },
            ],
          },
          { kind: "constant", value: 3 },
        ],
        total: 12,
        critical: false,
      },
    },
  },
  {
    id: "e1",
    type: "puzzle",
    createdAt: "2026-12-01T10:01:00.000Z",
    payload: { puzzleId: "star-lock", action: "attempt_correct" },
  },
];

function open(path: string) {
  act(() => {
    window.history.pushState(null, "", path);
  });
}

beforeEach(() => {
  vi.mocked(data.watchUser).mockImplementation((onChange) => {
    onChange({ uid: "alice", displayName: null, anonymous: false });
    return () => undefined;
  });
  vi.mocked(data.watchCampaign).mockImplementation((_id, onData) => {
    onData(campaign);
    return () => undefined;
  });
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
      summary: "The heroes found the crown in the cellar.",
      openThreads: ["Who hid the crown?"],
      currentScene: "The group rests at the mill.",
      createdAt: "2026-12-01T10:00:00.000Z",
    });
    return () => undefined;
  });
  vi.mocked(data.watchCharacters).mockImplementation((_id, onData) => {
    onData([
      {
        id: "k1",
        createdAt: "2026-12-01T10:00:00.000Z",
        sheet: woundedFighter(),
      },
    ]);
    return () => undefined;
  });
  vi.mocked(data.watchEvents).mockImplementation((_id, _count, onData) => {
    onData(events);
    return () => undefined;
  });
  mapIs(undefined);
});

afterEach(() => {
  document.documentElement.className = "";
  vi.resetAllMocks();
});

it("shows the party, the feed, the scene and the owner-only recap on the owner page", () => {
  open("/campaigns/c1");
  render(<App />);
  expect(screen.getByText("Brunhild")).toBeInTheDocument();
  expect(screen.getByText("The group rests at the mill.")).toBeInTheDocument();
  expect(
    screen.getByText("The heroes found the crown in the cellar."),
  ).toBeInTheDocument();
  expect(screen.getByText("Who hid the crown?")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Table view" })).toHaveAttribute(
    "href",
    "/campaigns/c1/table",
  );
  expect(data.watchEvents).toHaveBeenCalledWith(
    "c1",
    20,
    expect.any(Function),
    expect.any(Function),
  );
});

it("shows the latest event in full and the previous ones as summaries", () => {
  open("/campaigns/c1");
  render(<App />);
  expect(
    within(screen.getByRole("region", { name: "Latest event" })).getByText(
      /Damage: 2d6 \(4, 5\) \+ 3 = 12/,
    ),
  ).toBeInTheDocument();
  expect(
    within(screen.getByRole("list", { name: "Previous events" })).getByText(
      "Puzzle star-lock: answered correctly",
    ),
  ).toBeInTheDocument();
});

it("applies the pack theme on the campaign pages only", () => {
  open("/campaigns/c1");
  const view = render(<App />);
  expect(document.documentElement).toHaveClass("theme-ancient-runes");
  view.unmount();
  expect(document.documentElement).not.toHaveClass("theme-ancient-runes");
  open("/");
  vi.mocked(data.watchOwnerCampaigns).mockImplementation((_uid, onData) => {
    onData([campaign]);
    return () => undefined;
  });
  render(<App />);
  expect(document.documentElement).not.toHaveClass("theme-ancient-runes");
});

it("keeps the readable font for descriptions, the scene and the feed on the campaign page", () => {
  open("/campaigns/c1");
  render(<App />);
  for (const text of [
    screen.getByText("Pack aethermoor"),
    screen.getByText("The group rests at the mill."),
    screen.getByText(/Damage: 2d6/),
    screen.getByText("The heroes found the crown in the cellar."),
  ]) {
    expect(text.closest(".retro, .font-pixel")).toBeNull();
  }
  expect(screen.getByText("The Lost Crown").closest(".retro")).not.toBeNull();
});

function mapIs(state: typeof caveMap | undefined) {
  vi.mocked(data.watchMap).mockImplementation((_id, onData) => {
    onData(state);
    return () => undefined;
  });
}

it("shows nothing for the map until one is loaded", () => {
  mapIs(undefined);
  open("/campaigns/c1");
  render(<App />);
  expect(screen.getByText("Brunhild")).toBeInTheDocument();
  expect(
    screen.queryByRole("img", { name: "Map grid" }),
  ).not.toBeInTheDocument();
});

it("shows the map with the unrevealed zones dimmed on the owner page and black on the table view", () => {
  mapIs(caveMap);
  open("/campaigns/c1");
  const owner = render(<App />);
  expect(screen.getByRole("img", { name: "Map grid" })).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "Spider 1" })).toBeInTheDocument();
  expect(owner.container.querySelector("[data-fog='dim']")).not.toBeNull();
  owner.unmount();

  open("/campaigns/c1/table");
  const table = render(<App />);
  expect(screen.getByRole("img", { name: "Map grid" })).toBeInTheDocument();
  expect(
    screen.queryByRole("img", { name: "Spider 1" }),
  ).not.toBeInTheDocument();
  expect(table.container.querySelector("[data-fog='dim']")).toBeNull();
  expect(table.container.querySelector("[data-fog='hidden']")).not.toBeNull();
});

it("shows the table view without the recap summary or the open threads", () => {
  open("/campaigns/c1/table");
  render(<App />);
  expect(screen.getByText("The group rests at the mill.")).toBeInTheDocument();
  expect(screen.getByText("Brunhild")).toBeInTheDocument();
  expect(screen.getByText("Damage · 12")).toBeInTheDocument();
  expect(screen.queryByText(/found the crown/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Who hid the crown/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Open threads/)).not.toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "Table view" }),
  ).not.toBeInTheDocument();
  expect(screen.queryAllByRole("link")).toHaveLength(0);
  expect(document.documentElement).toHaveClass("theme-ancient-runes");
});

it("needs the owner session for the table view", () => {
  open("/campaigns/c1/table");
  vi.mocked(data.watchUser).mockImplementation((onChange) => {
    onChange(null);
    return () => undefined;
  });
  render(<App />);
  expect(
    screen.getByRole("button", { name: "Sign in with Google" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByText("The group rests at the mill."),
  ).not.toBeInTheDocument();
});

it("shows the pack cover as a banner on the owner page", () => {
  mapIs(undefined);
  for (const path of ["/campaigns/c1"]) {
    open(path);
    const view = render(<App />);
    const cover = view.container.querySelector<HTMLImageElement>(
      '[data-slot="pack-cover"]',
    );
    expect(cover?.getAttribute("src")).toMatch(/cover.*\.svg|^data:image\/svg/);
    view.unmount();
  }
});

it("shows no banner for a pack without a cover", () => {
  vi.mocked(data.watchCampaign).mockImplementation((_id, onData) => {
    onData({ ...campaign, packId: "no-such-pack" });
    return () => undefined;
  });
  open("/campaigns/c1");
  const view = render(<App />);
  expect(view.container.querySelector('[data-slot="pack-cover"]')).toBeNull();
});

it("shows the table view in scene mode: map, compact party cards and the notice column", () => {
  mapIs(caveMap);
  open("/campaigns/c1/table");
  const view = render(<App />);
  expect(screen.getByRole("img", { name: "Map grid" })).toBeInTheDocument();
  expect(view.container.querySelector('[data-slot="pack-cover"]')).toBeNull();
  expect(screen.getByText("Brunhild")).toBeInTheDocument();
  expect(
    screen.getByRole("progressbar", { name: "Hit points" }),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText(/modifier/)).not.toBeInTheDocument();
  expect(
    screen.queryByRole("list", { name: "Attacks" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Show all" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("region", { name: "CARRIES" }),
  ).not.toBeInTheDocument();
  const notices = within(
    screen.getByRole("complementary", { name: "Notices" }),
  );
  expect(notices.getAllByRole("listitem")).toHaveLength(2);
  expect(notices.getByText("Damage · 12")).toBeInTheDocument();
  expect(
    notices.getByText("Puzzle star-lock: answered correctly"),
  ).toBeInTheDocument();
});

it("shows at most seven notices on the table view", () => {
  vi.mocked(data.watchEvents).mockImplementation((_id, count, onData) => {
    const puzzle = {
      type: "puzzle",
      payload: { puzzleId: "star-lock", action: "attempt_correct" },
    } as const;
    const many = Array.from({ length: 10 }, (_, index) => ({
      ...puzzle,
      id: `e${String(10 - index)}`,
      createdAt: `2026-12-01T10:${String(10 - index).padStart(2, "0")}:00.000Z`,
    }));
    onData(many.slice(0, count));
    return () => undefined;
  });
  open("/campaigns/c1/table");
  render(<App />);
  expect(
    within(screen.getByRole("complementary", { name: "Notices" })).getAllByRole(
      "listitem",
    ),
  ).toHaveLength(7);
});

it("shows the party's full cards in rest mode, with no cover, when there is no map", () => {
  mapIs(undefined);
  open("/campaigns/c1/table");
  const view = render(<App />);
  expect(view.container.querySelector('[data-slot="pack-cover"]')).toBeNull();
  expect(
    screen.queryByRole("img", { name: "Map grid" }),
  ).not.toBeInTheDocument();
  expect(screen.getByText("Brunhild")).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "CAN USE" })).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "CARRIES" })).toBeInTheDocument();
  expect(screen.getByText(/ gold$/)).toBeInTheDocument();
  expect(screen.queryByText(/found the crown/)).not.toBeInTheDocument();
});

it("shows the numbered portrait gallery in rest mode only before the story starts, marking the taken numbers", () => {
  const withRecaps = (recapCount: number) =>
    vi.mocked(data.watchCampaign).mockImplementation((_id, onData) => {
      onData({ ...campaign, currentScene: "", recapCount });
      return () => undefined;
    });
  vi.mocked(data.watchCharacters).mockImplementation((_id, onData) => {
    onData([
      {
        id: "k1",
        createdAt: "2026-12-01T10:00:00.000Z",
        sheet: { ...woundedFighter(), portrait: 5 },
      },
    ]);
    return () => undefined;
  });
  mapIs(undefined);
  withRecaps(0);
  open("/campaigns/c1/table");
  const view = render(<App />);
  const gallery = within(
    screen.getByRole("region", {
      name: "Pick your look: tell the DM your number",
    }),
  );
  expect(gallery.getAllByRole("listitem")).toHaveLength(40);
  expect(
    within(gallery.getByRole("listitem", { name: "Portrait 5" })).getByText(
      "Brunhild",
    ),
  ).toBeInTheDocument();
  expect(
    within(gallery.getByRole("listitem", { name: "Portrait 6" })).queryByText(
      "Brunhild",
    ),
  ).toBeNull();
  view.unmount();
  withRecaps(1);
  render(<App />);
  expect(
    screen.queryByRole("region", {
      name: "Pick your look: tell the DM your number",
    }),
  ).not.toBeInTheDocument();
});

it("shows the spotlight on the player who has to decide in rest mode, from the newest event", () => {
  mapIs(undefined);
  const asked: EventRecord = {
    id: "e9",
    type: "ask",
    createdAt: "2026-12-01T10:09:00.000Z",
    payload: {
      characterId: "k1",
      characterName: "Brunhild",
      question: "Open the door?",
      options: ["Yes", "No"],
    },
  };
  vi.mocked(data.watchEvents).mockImplementation((_id, count, onData) => {
    onData([asked, ...events].slice(0, count));
    return () => undefined;
  });
  open("/campaigns/c1/table");
  render(<App />);
  expect(screen.getByText("Brunhild's turn")).toBeInTheDocument();
  expect(screen.getByText("Open the door?")).toBeInTheDocument();
  expect(
    screen.getByText("Something else: whatever you think of!"),
  ).toBeInTheDocument();
});

it("shows the table view in the language of the campaign", () => {
  vi.mocked(data.watchCampaign).mockImplementation((_id, onData) => {
    onData({ ...campaign, language: "es" });
    return () => undefined;
  });
  mapIs(caveMap);
  open("/campaigns/c1/table");
  render(<App />);
  expect(
    screen.getByRole("progressbar", { name: "Puntos de golpe" }),
  ).toBeInTheDocument();
  expect(screen.getByText("PG 5/13 (+3 temp.)")).toBeInTheDocument();
  expect(screen.getByText("CA 17")).toBeInTheDocument();
  expect(screen.getByText("Envenenado")).toBeInTheDocument();
  const notices = within(screen.getByRole("complementary", { name: "Avisos" }));
  expect(
    notices.getByText("Acertijo star-lock: respuesta correcta"),
  ).toBeInTheDocument();
});

it("shows nothing for the map while it loads and an alert when it cannot be read, on the table view", () => {
  vi.mocked(data.watchMap).mockImplementation(() => () => undefined);
  open("/campaigns/c1/table");
  const view = render(<App />);
  expect(view.container.querySelector('[data-slot="pack-cover"]')).toBeNull();
  view.unmount();
  vi.mocked(data.watchMap).mockImplementation((_id, _onData, onError) => {
    onError(new Error("denied"));
    return () => undefined;
  });
  render(<App />);
  expect(screen.getByRole("alert")).toHaveTextContent(
    "The map could not be loaded.",
  );
});

it("highlights only an event that arrives live, not an older one shown after the latest is removed", () => {
  let push: (next: EventRecord[]) => void = () => undefined;
  vi.mocked(data.watchEvents).mockImplementation((_id, _count, onData) => {
    push = (next) => {
      act(() => {
        onData(next);
        vi.advanceTimersByTime(PACE_DELAY_MS.other);
      });
    };
    onData(events);
    return () => undefined;
  });
  vi.useFakeTimers();
  open("/campaigns/c1/table");
  render(<App />);
  const latest = () =>
    within(screen.getByRole("complementary", { name: "Notices" })).getAllByRole(
      "listitem",
    )[0];
  expect(latest()).not.toHaveClass("motion-safe:animate-event-flash");
  const live: EventRecord = {
    id: "e3",
    type: "puzzle",
    createdAt: "2026-12-01T10:09:00.000Z",
    payload: { puzzleId: "star-lock", action: "attempt_correct" },
  };
  push([live, ...events]);
  expect(latest()).toHaveClass("motion-safe:animate-event-flash");
  push(events);
  expect(latest()).not.toHaveClass("motion-safe:animate-event-flash");
  vi.useRealTimers();
});
