import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { CampaignRecord, User } from "../src/lib/data";
import * as data from "../src/lib/data";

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
  language: "es",
  tutorial: true,
  createdAt: "2026-12-01T10:00:00.000Z",
  currentScene: "",
  recapCount: 0,
  readingPace: "normal",
};

function signedInAs(user: User | null) {
  vi.mocked(data.watchUser).mockImplementation((onChange) => {
    onChange(user);
    return () => undefined;
  });
}

function campaignsAre(campaigns: CampaignRecord[]) {
  vi.mocked(data.watchOwnerCampaigns).mockImplementation((_uid, onData) => {
    onData(campaigns);
    return () => undefined;
  });
}

function goTo(path: string) {
  act(() => {
    window.history.pushState(null, "", path);
  });
}

beforeEach(() => {
  vi.mocked(data.watchInvites).mockImplementation((_id, onData) => {
    onData([]);
    return () => undefined;
  });
  vi.mocked(data.watchMemberCount).mockImplementation((_id, onData) => {
    onData(0);
    return () => undefined;
  });
  vi.mocked(data.watchCharacters).mockImplementation((_id, onData) => {
    onData([]);
    return () => undefined;
  });
  vi.mocked(data.watchEvents).mockImplementation((_id, _count, onData) => {
    onData([]);
    return () => undefined;
  });
  goTo("/");
});

afterEach(() => {
  vi.resetAllMocks();
});

it("offers Google sign-in when signed out", async () => {
  signedInAs(null);
  vi.mocked(data.signInWithGoogle).mockResolvedValue();
  render(<App />);
  await userEvent.click(
    screen.getByRole("button", { name: "Sign in with Google" }),
  );
  expect(data.signInWithGoogle).toHaveBeenCalledOnce();
});

it("shows a message when the sign-in popup fails", async () => {
  signedInAs(null);
  vi.mocked(data.signInWithGoogle).mockRejectedValue(new Error("closed"));
  render(<App />);
  await userEvent.click(
    screen.getByRole("button", { name: "Sign in with Google" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Sign-in did not complete",
  );
});

it("lists the owner's campaigns with links to them", () => {
  signedInAs({ uid: "alice", displayName: "Alice", anonymous: false });
  campaignsAre([campaign]);
  render(<App />);
  expect(data.watchOwnerCampaigns).toHaveBeenCalledWith(
    "alice",
    expect.any(Function),
    expect.any(Function),
  );
  expect(screen.getByText("The Lost Crown")).toBeInTheDocument();
  expect(screen.getByText(/aethermoor/)).toBeInTheDocument();
  expect(screen.getByText(/Language es/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /The Lost Crown/ })).toHaveAttribute(
    "href",
    "/campaigns/c1",
  );
});

it("explains that campaigns are created from the chat when there are none", () => {
  signedInAs({ uid: "alice", displayName: null, anonymous: false });
  campaignsAre([]);
  render(<App />);
  expect(screen.getByText("No campaigns yet")).toBeInTheDocument();
  expect(screen.getByText(/created from the chat/)).toBeInTheDocument();
});

it("signs out", async () => {
  signedInAs({ uid: "alice", displayName: null, anonymous: false });
  campaignsAre([]);
  vi.mocked(data.signOut).mockResolvedValue();
  render(<App />);
  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
  expect(data.signOut).toHaveBeenCalledOnce();
});

it("shows the campaign name and pack on the campaign page", () => {
  goTo("/campaigns/c1");
  signedInAs({ uid: "alice", displayName: null, anonymous: false });
  vi.mocked(data.watchCampaign).mockImplementation((_id, onData) => {
    onData(campaign);
    return () => undefined;
  });
  render(<App />);
  expect(screen.getByText("The Lost Crown")).toBeInTheDocument();
  expect(screen.getByText("Pack aethermoor")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "← Campaigns" })).toHaveAttribute(
    "href",
    "/",
  );
  expect(screen.getByRole("link", { name: "TaleWeaver" })).toHaveAttribute(
    "href",
    "/",
  );
});

it("shows not found when the campaign cannot be read", () => {
  goTo("/campaigns/other");
  signedInAs({ uid: "alice", displayName: null, anonymous: false });
  vi.mocked(data.watchCampaign).mockImplementation((_id, _onData, onError) => {
    onError(new Error("permission-denied"));
    return () => undefined;
  });
  render(<App />);
  expect(screen.getByText(/Campaign not found/)).toBeInTheDocument();
});

it("shows an error when the sign-in state cannot be read", () => {
  vi.mocked(data.watchUser).mockImplementation((_onChange, onError) => {
    onError(new Error("auth/network-request-failed"));
    return () => undefined;
  });
  render(<App />);
  expect(screen.getByRole("alert")).toHaveTextContent("Sign-in is unavailable");
});

it("shows not found for a malformed campaign path", () => {
  goTo("/campaigns/%E0%A4%A");
  signedInAs({ uid: "alice", displayName: null, anonymous: false });
  render(<App />);
  expect(screen.getByText(/Page not found/)).toBeInTheDocument();
});

it("shows not found for an unknown path", () => {
  goTo("/nowhere");
  signedInAs({ uid: "alice", displayName: null, anonymous: false });
  render(<App />);
  expect(screen.getByText(/Page not found/)).toBeInTheDocument();
});
