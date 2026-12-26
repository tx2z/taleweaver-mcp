import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { User } from "../src/lib/data";
import * as data from "../src/lib/data";

vi.mock("../src/lib/data", () => ({
  watchUser: vi.fn(),
  signInAnonymously: vi.fn(),
  joinCampaign: vi.fn(),
  watchMembership: vi.fn(),
}));

let setUser: (user: User | null) => void;

function signedInAs(user: User | null) {
  vi.mocked(data.watchUser).mockImplementation((onChange) => {
    setUser = onChange;
    onChange(user);
    return () => undefined;
  });
}

const anonymous: User = { uid: "p1", displayName: null, anonymous: true };

beforeEach(() => {
  act(() => {
    window.history.pushState(null, "", "/join#c1.secret");
  });
});

afterEach(() => {
  vi.resetAllMocks();
});

it("signs in anonymously and joins with the token of the link", async () => {
  signedInAs(null);
  vi.mocked(data.signInAnonymously).mockImplementation(() => {
    act(() => {
      setUser(anonymous);
    });
    return Promise.resolve();
  });
  vi.mocked(data.joinCampaign).mockResolvedValue("c1");
  render(<App />);
  await vi.waitFor(() => {
    expect(window.location.pathname).toBe("/play/c1");
  });
  expect(window.location.hash).toBe("");
  expect(data.signInAnonymously).toHaveBeenCalled();
  expect(data.joinCampaign).toHaveBeenCalledWith("c1.secret");
});

it("does not sign in again when the player already has an anonymous session", async () => {
  signedInAs(anonymous);
  vi.mocked(data.joinCampaign).mockResolvedValue("c1");
  render(<App />);
  await vi.waitFor(() => {
    expect(window.location.pathname).toBe("/play/c1");
  });
  expect(data.signInAnonymously).not.toHaveBeenCalled();
});

it("tells the player when the invite is not valid or has expired", async () => {
  signedInAs(anonymous);
  vi.mocked(data.joinCampaign).mockResolvedValue(undefined);
  render(<App />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "not valid or has expired",
  );
  expect(window.location.pathname).toBe("/join");
  expect(window.location.hash).toBe("");
});

it("tells the player when the link has no token", () => {
  act(() => {
    window.history.pushState(null, "", "/join");
  });
  signedInAs(anonymous);
  render(<App />);
  expect(screen.getByRole("alert")).toHaveTextContent(
    "not valid or has expired",
  );
  expect(data.joinCampaign).not.toHaveBeenCalled();
});

it("shows a message when joining fails", async () => {
  signedInAs(anonymous);
  vi.mocked(data.joinCampaign).mockRejectedValue(new Error("500"));
  render(<App />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Joining did not work",
  );
});

it("does not replace the owner's session with an anonymous one", () => {
  signedInAs({ uid: "alice", displayName: "Alice", anonymous: false });
  render(<App />);
  expect(screen.getByText(/signed in as the owner/)).toBeInTheDocument();
  expect(data.signInAnonymously).not.toHaveBeenCalled();
  expect(data.joinCampaign).not.toHaveBeenCalled();
});
