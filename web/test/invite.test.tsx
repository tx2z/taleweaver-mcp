import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { InviteCard } from "../src/components/InviteCard";
import type { InviteRecord } from "../src/lib/data";
import * as data from "../src/lib/data";

vi.mock("../src/lib/data", () => ({
  watchInvites: vi.fn(),
  watchMemberCount: vi.fn(),
  createInvite: vi.fn(),
  revokeInvite: vi.fn(),
}));

const HOUR = 60 * 60 * 1000;
const invite = (expiresInMs: number): InviteRecord => ({
  id: "hash",
  createdAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + expiresInMs).toISOString(),
});

/** The invites the mocked Firestore currently holds; the card shows what `setInvites` pushes. */
let setInvites: (invites: InviteRecord[]) => void;

function holdInvites(initial: InviteRecord[]) {
  vi.mocked(data.watchInvites).mockImplementation((_id, onData) => {
    setInvites = onData;
    onData(initial);
    return () => undefined;
  });
}

function holdMembers(count: number) {
  vi.mocked(data.watchMemberCount).mockImplementation((_id, onData) => {
    onData(count);
    return () => undefined;
  });
}

beforeEach(() => {
  holdMembers(2);
  vi.mocked(data.createInvite).mockImplementation(() => {
    const expiresAt = new Date(Date.now() + 24 * HOUR).toISOString();
    act(() => {
      setInvites([
        { id: "new", createdAt: new Date().toISOString(), expiresAt },
      ]);
    });
    return Promise.resolve({ id: "new", token: "c1.secret", expiresAt });
  });
  vi.mocked(data.revokeInvite).mockImplementation(() => {
    act(() => {
      setInvites([]);
    });
    return Promise.resolve();
  });
});

afterEach(() => {
  vi.resetAllMocks();
});

it("offers to create the first invite", () => {
  holdInvites([]);
  holdMembers(0);
  render(<InviteCard campaignId="c1" />);
  expect(screen.getByText("No invite yet.")).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Create invite" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Close for everyone" }),
  ).not.toBeInTheDocument();
});

it("offers to close the game for everyone while players are in, even with no invite left", () => {
  holdInvites([]);
  render(<InviteCard campaignId="c1" />);
  expect(
    screen.getByRole("button", { name: "Close for everyone" }),
  ).toBeInTheDocument();
});

it("shows the link, the QR code and a copy button after creating the invite", async () => {
  holdInvites([]);
  const user = userEvent.setup();
  render(<InviteCard campaignId="c1" />);
  await user.click(screen.getByRole("button", { name: "Create invite" }));
  expect(data.createInvite).toHaveBeenCalledWith("c1");
  expect(await screen.findByLabelText("Invite link")).toHaveValue(
    `${window.location.origin}/join#c1.secret`,
  );
  expect(
    screen.getByRole("img", { name: "QR code of the invite link" }),
  ).toBeInTheDocument();
  expect(screen.getByText(/Expires on/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Copy link" }));
  expect(await navigator.clipboard.readText()).toBe(
    `${window.location.origin}/join#c1.secret`,
  );
});

it("does not show the link of an invite created earlier, only its expiry", () => {
  holdInvites([invite(2 * HOUR)]);
  render(<InviteCard campaignId="c1" />);
  expect(screen.getByText(/Expires on/)).toBeInTheDocument();
  expect(screen.queryByLabelText("Invite link")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("img", { name: "QR code of the invite link" }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "New link" })).toBeInTheDocument();
});

it("shows how many players joined and what a new link or closing does", () => {
  holdInvites([invite(2 * HOUR)]);
  render(<InviteCard campaignId="c1" />);
  expect(screen.getByText(/2 players have joined/)).toBeInTheDocument();
  expect(
    screen.getByText(
      /A new link keeps everyone; Close for everyone signs every phone out/,
    ),
  ).toBeInTheDocument();
});

it("hides the link once another invite replaced the one created here", async () => {
  holdInvites([]);
  const user = userEvent.setup();
  render(<InviteCard campaignId="c1" />);
  await user.click(screen.getByRole("button", { name: "Create invite" }));
  expect(await screen.findByLabelText("Invite link")).toBeInTheDocument();
  act(() => {
    setInvites([{ ...invite(HOUR), id: "other" }]);
  });
  expect(screen.queryByLabelText("Invite link")).not.toBeInTheDocument();
});

it("closes the game for everyone and hides the link", async () => {
  holdInvites([]);
  const user = userEvent.setup();
  render(<InviteCard campaignId="c1" />);
  await user.click(screen.getByRole("button", { name: "Create invite" }));
  await user.click(
    await screen.findByRole("button", { name: "Close for everyone" }),
  );
  expect(data.revokeInvite).toHaveBeenCalledWith("c1");
  expect(await screen.findByText("No invite yet.")).toBeInTheDocument();
  expect(screen.queryByLabelText("Invite link")).not.toBeInTheDocument();
});

it("shows a message when the server refuses", async () => {
  holdInvites([]);
  vi.mocked(data.createInvite).mockRejectedValue(new Error("403"));
  render(<InviteCard campaignId="c1" />);
  await userEvent.click(screen.getByRole("button", { name: "Create invite" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "That did not work",
  );
});
