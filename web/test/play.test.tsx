import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { CampaignRecord, PlayerDoc, User } from "../src/lib/data";
import * as data from "../src/lib/data";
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
  signOut: vi.fn(),
  watchInvites: vi.fn(),
  loadOlderEvents: vi.fn(),
  chooseCharacter: vi.fn(),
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

const player: User = { uid: "p1", displayName: null, anonymous: true };

function membershipIs(membership: PlayerDoc | undefined) {
  vi.mocked(data.watchMembership).mockImplementation((_id, _uid, onData) => {
    onData(membership);
    return () => undefined;
  });
}

const joined = (characterId?: string): PlayerDoc => ({
  joinedAt: "2026-12-01T10:00:00.000Z",
  ...(characterId === undefined ? {} : { characterId }),
});

beforeEach(() => {
  act(() => {
    window.history.pushState(null, "", "/play/c1");
  });
  vi.mocked(data.watchUser).mockImplementation((onChange) => {
    onChange(player);
    return () => undefined;
  });
  vi.mocked(data.watchCampaign).mockImplementation((_id, onData) => {
    onData(campaign);
    return () => undefined;
  });
  vi.mocked(data.watchCharacters).mockImplementation((_id, onData) => {
    onData([
      {
        id: "k1",
        createdAt: "2026-12-01T10:00:00.000Z",
        sheet: woundedFighter(),
      },
      {
        id: "k2",
        createdAt: "2026-12-01T10:01:00.000Z",
        sheet: { ...woundedFighter(), name: "Lyra" },
      },
    ]);
    return () => undefined;
  });
  vi.mocked(data.watchEvents).mockImplementation((_id, _count, onData) => {
    onData([]);
    return () => undefined;
  });
  vi.mocked(data.watchMap).mockImplementation((_id, onData) => {
    onData(undefined);
    return () => undefined;
  });
});

afterEach(() => {
  document.documentElement.className = "";
  vi.resetAllMocks();
});

it("asks a player without a character to pick one and sends the choice", async () => {
  membershipIs(joined());
  vi.mocked(data.chooseCharacter).mockResolvedValue(true);
  render(<App />);
  expect(
    screen.getByRole("region", { name: "Choose your character" }),
  ).toBeInTheDocument();
  expect(screen.getByText("The group rests at the mill.")).not.toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Play Lyra" }));
  expect(data.chooseCharacter).toHaveBeenCalledWith("c1", "k2");
});

it("tells the player when another player already has the character", async () => {
  membershipIs(joined());
  vi.mocked(data.chooseCharacter).mockResolvedValue(false);
  render(<App />);
  await userEvent.click(screen.getByRole("button", { name: "Play Brunhild" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Another player already picked",
  );
});

it("shows the player's character first and the rest of the party collapsed, without the recap or open threads", () => {
  membershipIs(joined("k1"));
  render(<App />);
  expect(screen.getByText("The group rests at the mill.")).toBeInTheDocument();
  expect(screen.getByText("The Lost Crown")).toBeInTheDocument();
  const own = screen.getByRole("region", { name: "Your character" });
  expect(within(own).getByText("Brunhild")).toBeInTheDocument();
  expect(
    own.compareDocumentPosition(
      screen.getByText("The group rests at the mill."),
    ),
  ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  const party = screen.getByRole("region", { name: "Party" });
  expect(within(party).queryByText("Brunhild")).not.toBeInTheDocument();
  const summary = party.querySelector("summary");
  expect(summary).toHaveTextContent("Lyra");
  expect(summary).toHaveTextContent("HP 5/13 (+3 temp)");
  expect(summary?.closest("details")).not.toHaveAttribute("open");
  expect(
    within(party).getByRole("progressbar", { name: "Hit points" }),
  ).toBeInTheDocument();
  expect(screen.queryByText(/Recap/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Open threads/)).not.toBeInTheDocument();
  expect(data.watchRecap).not.toHaveBeenCalled();
  expect(data.watchInvites).not.toHaveBeenCalled();
});

it("lets the player change character", async () => {
  membershipIs(joined("k1"));
  vi.mocked(data.chooseCharacter).mockResolvedValue(true);
  render(<App />);
  await userEvent.click(
    screen.getByRole("button", { name: "Change character" }),
  );
  expect(screen.getByRole("button", { name: "Your character" })).toBeDisabled();
  await userEvent.click(screen.getByRole("button", { name: "Play Lyra" }));
  expect(data.chooseCharacter).toHaveBeenCalledWith("c1", "k2");
  expect(
    await screen.findByRole("button", { name: "Change character" }),
  ).toBeInTheDocument();
});

it("lets the player leave by signing out of the anonymous session", async () => {
  membershipIs(joined("k1"));
  vi.mocked(data.signOut).mockResolvedValue();
  render(<App />);
  await userEvent.click(screen.getByRole("button", { name: "Leave" }));
  expect(data.signOut).toHaveBeenCalledOnce();
});

it("shows no link back to the owner's campaigns when the campaign cannot be read", () => {
  membershipIs(joined("k1"));
  vi.mocked(data.watchCampaign).mockImplementation((_id, _onData, onError) => {
    onError(new Error("permission-denied"));
    return () => undefined;
  });
  render(<App />);
  expect(screen.getByText("Campaign not found.")).toBeInTheDocument();
  expect(screen.queryByText(/Back to your campaigns/)).not.toBeInTheDocument();
});

it("tells a player without a membership that their access ended", () => {
  membershipIs(undefined);
  render(<App />);
  expect(screen.getByRole("alert")).toHaveTextContent("removed your access");
  expect(data.watchCampaign).not.toHaveBeenCalled();
});

it("sends someone without a player session to the invite link", () => {
  vi.mocked(data.watchUser).mockImplementation((onChange) => {
    onChange({ uid: "alice", displayName: "Alice", anonymous: false });
    return () => undefined;
  });
  render(<App />);
  expect(screen.getByText(/Open the invite link/)).toBeInTheDocument();
  expect(data.watchMembership).not.toHaveBeenCalled();
});

it("shows a player the map with the unrevealed zones black", () => {
  membershipIs(joined("k1"));
  vi.mocked(data.watchMap).mockImplementation((_id, onData) => {
    onData(caveMap);
    return () => undefined;
  });
  const { container } = render(<App />);
  expect(screen.getByRole("img", { name: "Map grid" })).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "Brunhild" })).toBeInTheDocument();
  expect(
    screen.queryByRole("img", { name: "Spider 1" }),
  ).not.toBeInTheDocument();
  expect(container.querySelector("[data-fog='dim']")).toBeNull();
});
