import { createHash } from "node:crypto";
import { inviteCreatedSchema } from "@taleweaver/core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { MAX_PLAYERS } from "../src/shell/store/store.js";
import {
  anonymousIdToken,
  googleIdToken,
  passwordIdToken,
  startHarness,
  type Harness,
} from "./harness.js";

let harness: Harness;

beforeAll(async () => {
  harness = await startHarness();
});
afterAll(async () => {
  await harness.close();
});
beforeEach(async () => {
  await harness.clearFirestore();
});

const errorSchema = z.object({ error: z.string(), message: z.string() });
const joinedSchema = z.object({ campaignId: z.string() });

interface ApiResult {
  status: number;
  headers: Headers;
  body: unknown;
}

interface ApiOptions {
  token?: string;
  body?: unknown;
  /** `null` sends no Origin header. */
  origin?: string | null;
  rawBody?: string;
}

async function api(method: string, path: string, options: ApiOptions = {}): Promise<ApiResult> {
  const origin = options.origin === undefined ? harness.baseUrl : options.origin;
  const response = await fetch(new URL(path, harness.baseUrl), {
    method,
    headers: {
      ...(options.token === undefined ? {} : { authorization: `Bearer ${options.token}` }),
      ...(origin === null ? {} : { origin }),
      ...(options.body === undefined && options.rawBody === undefined
        ? {}
        : { "content-type": "application/json" }),
    },
    body: options.rawBody ?? (options.body === undefined ? null : JSON.stringify(options.body)),
  });
  const text = await response.text();
  const body: unknown = text === "" ? undefined : JSON.parse(text);
  return { status: response.status, headers: response.headers, body };
}

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

interface Owner {
  token: string;
  uid: string;
}

async function newOwner(sub: string): Promise<Owner> {
  const token = await googleIdToken(sub);
  return { token, uid: (await harness.auth.verifyIdToken(token)).uid };
}

async function newPlayer(): Promise<string> {
  return anonymousIdToken();
}

async function newCampaign(ownerUid: string, characters = ["k1", "k2"]): Promise<string> {
  const ref = await harness.firestore.collection("campaigns").add({
    ownerUid,
    packId: "aethermoor",
    name: "The Lost Crown",
    language: "en",
    createdAt: "2026-12-13T10:00:00.000Z",
    currentScene: "",
    recapCount: 0,
  });
  for (const id of characters) {
    await ref.collection("characters").doc(id).set({ name: id });
  }
  return ref.id;
}

async function invite(
  owner: Owner,
  campaignId: string,
): Promise<z.infer<typeof inviteCreatedSchema>> {
  const result = await api("POST", `/api/campaigns/${campaignId}/invite`, { token: owner.token });
  expect(result.status).toBe(201);
  return inviteCreatedSchema.parse(result.body);
}

const members = async (campaignId: string) =>
  (await harness.firestore.collection(`campaigns/${campaignId}/players`).get()).docs;

/** Creates an owner, a campaign with an invite and returns them with the invite token. */
async function setup() {
  const owner = await newOwner("alice");
  const campaignId = await newCampaign(owner.uid);
  const { token } = await invite(owner, campaignId);
  return { owner, campaignId, token };
}

describe("creating an invite", () => {
  it("returns the token once with a 24 hour expiry and stores only its hash", async () => {
    const owner = await newOwner("alice");
    const campaignId = await newCampaign(owner.uid);
    const result = await api("POST", `/api/campaigns/${campaignId}/invite`, { token: owner.token });
    expect(result.status).toBe(201);
    expect(result.headers.get("cache-control")).toBe("no-store");
    const { id, token, expiresAt } = inviteCreatedSchema.parse(result.body);
    expect(id).toBe(sha256(token));
    expect(token).toMatch(new RegExp(`^${campaignId}\\.[A-Za-z0-9_-]{22}$`));

    const stored = await harness.firestore.collection(`campaigns/${campaignId}/invites`).get();
    expect(stored.docs.map((doc) => doc.id)).toEqual([sha256(token)]);
    const [doc] = stored.docs;
    expect(JSON.stringify(doc?.data())).not.toContain(token.split(".")[1]);
    expect(Date.parse(expiresAt) - Date.parse(String(doc?.get("createdAt")))).toBe(
      24 * 60 * 60 * 1000,
    );
  });

  it("strips the legacy recap fields from the campaign document", async () => {
    const owner = await newOwner("alice");
    const campaignId = await newCampaign(owner.uid);
    const campaignRef = harness.firestore.doc(`campaigns/${campaignId}`);
    await campaignRef.update({ recap: "legacy recap", openThreads: ["legacy thread"] });
    await invite(owner, campaignId);
    const stored = (await campaignRef.get()).data();
    expect(stored).toMatchObject({ ownerUid: owner.uid, currentScene: "", recapCount: 0 });
    expect(stored).not.toHaveProperty("recap");
    expect(stored).not.toHaveProperty("openThreads");
  });

  it("replaces the previous invite: the old link stops working and players who joined keep access", async () => {
    const { owner, campaignId, token: oldToken } = await setup();
    const early = await newPlayer();
    expect(
      (await api("POST", "/api/join", { token: early, body: { token: oldToken } })).status,
    ).toBe(200);

    const { token: newToken } = await invite(owner, campaignId);
    expect(newToken).not.toBe(oldToken);
    expect((await harness.firestore.collection(`campaigns/${campaignId}/invites`).get()).size).toBe(
      1,
    );
    const late = await newPlayer();
    const rejected = await api("POST", "/api/join", { token: late, body: { token: oldToken } });
    expect(rejected.status).toBe(404);
    expect(
      (await api("POST", "/api/join", { token: late, body: { token: newToken } })).status,
    ).toBe(200);
    expect(await members(campaignId)).toHaveLength(2);
  });

  it("is only for the owner of the campaign", async () => {
    const { campaignId } = await setup();
    const path = `/api/campaigns/${campaignId}/invite`;
    const stranger = await newOwner("mallory");
    expect((await api("POST", path, { token: stranger.token })).status).toBe(404);
    expect((await api("POST", path, { token: await newPlayer() })).status).toBe(403);
    expect((await api("POST", path, { token: await passwordIdToken() })).status).toBe(401);
    expect((await api("POST", path, { token: "not-a-token" })).status).toBe(401);
    expect((await api("POST", path)).status).toBe(401);
    expect(
      (await api("POST", "/api/campaigns/missing/invite", { token: stranger.token })).status,
    ).toBe(404);
    expect((await api("POST", "/api/campaigns/a.b/invite", { token: stranger.token })).status).toBe(
      404,
    );
    expect((await harness.firestore.collection(`campaigns/${campaignId}/invites`).get()).size).toBe(
      1,
    );
  });

  it("rejects an ID token that was revoked", async () => {
    const owner = await newOwner("alice");
    const campaignId = await newCampaign(owner.uid);
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await harness.auth.revokeRefreshTokens(owner.uid);
    const result = await api("POST", `/api/campaigns/${campaignId}/invite`, { token: owner.token });
    expect(result.status).toBe(401);
  });
});

describe("revoking an invite", () => {
  it("deletes the invite and the players' access and makes the link useless", async () => {
    const { owner, campaignId, token } = await setup();
    const player = await newPlayer();
    await api("POST", "/api/join", { token: player, body: { token } });
    await api("POST", `/api/campaigns/${campaignId}/character`, {
      token: player,
      body: { characterId: "k1" },
    });
    expect(await members(campaignId)).toHaveLength(1);

    const result = await api("DELETE", `/api/campaigns/${campaignId}/invite`, {
      token: owner.token,
    });
    expect(result.status).toBe(204);
    expect((await harness.firestore.collection(`campaigns/${campaignId}/invites`).get()).size).toBe(
      0,
    );
    expect(await members(campaignId)).toHaveLength(0);
    expect(
      (await harness.firestore.collection(`campaigns/${campaignId}/characterClaims`).get()).size,
    ).toBe(0);
    expect(
      (await api("POST", "/api/join", { token: await newPlayer(), body: { token } })).status,
    ).toBe(404);
  });

  it("is only for the owner and leaves other campaigns alone", async () => {
    const { campaignId } = await setup();
    const other = await newOwner("bob");
    const otherCampaign = await newCampaign(other.uid);
    const otherToken = (await invite(other, otherCampaign)).token;
    await api("POST", "/api/join", { token: await newPlayer(), body: { token: otherToken } });

    const path = `/api/campaigns/${campaignId}/invite`;
    expect((await api("DELETE", path, { token: other.token })).status).toBe(404);
    expect((await api("DELETE", path, { token: await newPlayer() })).status).toBe(403);
    expect((await api("DELETE", path)).status).toBe(401);
    expect((await harness.firestore.collection(`campaigns/${campaignId}/invites`).get()).size).toBe(
      1,
    );

    await api("DELETE", path, { token: (await newOwner("alice")).token });
    expect(await members(otherCampaign)).toHaveLength(1);
    expect(
      (await harness.firestore.collection(`campaigns/${otherCampaign}/invites`).get()).size,
    ).toBe(1);
  });
});

describe("joining with an invite", () => {
  it("creates the membership of the anonymous caller and returns the campaign id", async () => {
    const { campaignId, token } = await setup();
    const player = await newPlayer();
    const uid = (await harness.auth.verifyIdToken(player)).uid;
    const result = await api("POST", "/api/join", { token: player, body: { token } });
    expect(result.status).toBe(200);
    expect(joinedSchema.parse(result.body).campaignId).toBe(campaignId);
    const membership = await harness.firestore.doc(`campaigns/${campaignId}/players/${uid}`).get();
    const anyString: unknown = expect.any(String);
    expect(membership.data()).toEqual({ joinedAt: anyString });
  });

  it("refuses new players beyond the cap but lets members join again", async () => {
    const { campaignId, token } = await setup();
    const first = await newPlayer();
    for (const player of [
      first,
      ...(await Promise.all(Array.from({ length: MAX_PLAYERS - 1 }, newPlayer))),
    ]) {
      expect((await api("POST", "/api/join", { token: player, body: { token } })).status).toBe(200);
    }
    const late = await api("POST", "/api/join", { token: await newPlayer(), body: { token } });
    expect(late.status).toBe(409);
    expect(errorSchema.parse(late.body).error).toBe("campaign_full");
    expect((await api("POST", "/api/join", { token: first, body: { token } })).status).toBe(200);
    expect(await members(campaignId)).toHaveLength(MAX_PLAYERS);
  });

  it("keeps the character when the player joins again", async () => {
    const { campaignId, token } = await setup();
    const player = await newPlayer();
    await api("POST", "/api/join", { token: player, body: { token } });
    await api("POST", `/api/campaigns/${campaignId}/character`, {
      token: player,
      body: { characterId: "k1" },
    });
    expect((await api("POST", "/api/join", { token: player, body: { token } })).status).toBe(200);
    const [membership] = await members(campaignId);
    expect(membership?.get("characterId")).toBe("k1");
  });

  it("refuses an expired invite", async () => {
    const { campaignId, token } = await setup();
    await harness.firestore
      .doc(`campaigns/${campaignId}/invites/${sha256(token)}`)
      .update({ expiresAt: "2026-12-12T10:00:00.000Z" });
    const result = await api("POST", "/api/join", { token: await newPlayer(), body: { token } });
    expect(result.status).toBe(404);
    expect(errorSchema.parse(result.body).error).toBe("invalid_invite");
    expect(await members(campaignId)).toHaveLength(0);
  });

  it("answers the same for unknown, malformed and forged tokens", async () => {
    const { campaignId, token } = await setup();
    const [, secret = ""] = token.split(".");
    const other = await newCampaign((await newOwner("bob")).uid);
    for (const bad of [
      "nope",
      `${campaignId}.nope`,
      `${other}.${secret}`,
      `a/b.${secret}`,
      `.${secret}`,
      `${campaignId}.`,
    ]) {
      const result = await api("POST", "/api/join", {
        token: await newPlayer(),
        body: { token: bad },
      });
      expect(result.status).toBe(404);
      expect(errorSchema.parse(result.body).error).toBe("invalid_invite");
    }
    expect(await members(campaignId)).toHaveLength(0);
  });

  it("is only for anonymous players with a token in the body", async () => {
    const { owner, token } = await setup();
    expect((await api("POST", "/api/join", { token: owner.token, body: { token } })).status).toBe(
      403,
    );
    expect(
      (await api("POST", "/api/join", { token: await passwordIdToken(), body: { token } })).status,
    ).toBe(401);
    expect((await api("POST", "/api/join", { body: { token } })).status).toBe(401);
    const player = await newPlayer();
    expect((await api("POST", "/api/join", { token: player })).status).toBe(400);
    expect((await api("POST", "/api/join", { token: player, body: { token: 5 } })).status).toBe(
      400,
    );
    expect((await api("POST", "/api/join", { token: player, rawBody: "{nope" })).status).toBe(400);
  });
});

describe("picking a character", () => {
  async function joined() {
    const { campaignId, token } = await setup();
    const join = async () => {
      const player = await newPlayer();
      await api("POST", "/api/join", { token: player, body: { token } });
      return { token: player, uid: (await harness.auth.verifyIdToken(player)).uid };
    };
    const pick = (player: { token: string }, characterId: string) =>
      api("POST", `/api/campaigns/${campaignId}/character`, {
        token: player.token,
        body: { characterId },
      });
    const chosen = async (uid: string): Promise<unknown> =>
      (await harness.firestore.doc(`campaigns/${campaignId}/players/${uid}`).get()).get(
        "characterId",
      );
    return { campaignId, join, pick, chosen };
  }

  it("gives the player the character", async () => {
    const { join, pick, chosen } = await joined();
    const player = await join();
    expect((await pick(player, "k1")).status).toBe(204);
    expect(await chosen(player.uid)).toBe("k1");
    expect((await pick(player, "k1")).status).toBe(204);
  });

  it("gives each character to one player only", async () => {
    const { join, pick, chosen } = await joined();
    const [first, second] = [await join(), await join()];
    expect((await pick(first, "k1")).status).toBe(204);
    const taken = await pick(second, "k1");
    expect(taken.status).toBe(409);
    expect(errorSchema.parse(taken.body).error).toBe("character_taken");
    expect(await chosen(second.uid)).toBeUndefined();
    expect(await chosen(first.uid)).toBe("k1");
  });

  it("lets the player change to an unclaimed character and frees the previous one", async () => {
    const { campaignId, join, pick, chosen } = await joined();
    const [first, second] = [await join(), await join()];
    await pick(first, "k1");
    await pick(second, "k2");
    expect((await pick(first, "k2")).status).toBe(409);
    expect(await chosen(first.uid)).toBe("k1");
    expect((await pick(second, "k1")).status).toBe(409);
    expect((await pick(first, "k3")).status).toBe(404);
    await harness.firestore.doc(`campaigns/${campaignId}/characters/k3`).set({ name: "k3" });
    expect((await pick(first, "k3")).status).toBe(204);
    expect((await pick(second, "k1")).status).toBe(204);
    expect(await chosen(second.uid)).toBe("k1");
    const claims = await harness.firestore
      .collection(`campaigns/${campaignId}/characterClaims`)
      .get();
    expect(Object.fromEntries(claims.docs.map((doc) => [doc.id, doc.get("uid")]))).toEqual({
      k1: second.uid,
      k3: first.uid,
    });
  });

  it("lets exactly one of two simultaneous claims win", async () => {
    const { join, pick, campaignId } = await joined();
    const [first, second] = [await join(), await join()];
    const results = await Promise.all([pick(first, "k1"), pick(second, "k1")]);
    expect(results.map((result) => result.status).sort()).toEqual([204, 409]);
    const owners = (await members(campaignId)).filter((doc) => doc.get("characterId") === "k1");
    expect(owners).toHaveLength(1);
  });

  it("refuses unknown characters, non-members and the wrong kind of user", async () => {
    const { campaignId, join, pick } = await joined();
    const player = await join();
    expect((await pick(player, "missing")).status).toBe(404);
    expect((await pick(player, "a/b")).status).toBe(400);
    const stranger = { token: await newPlayer() };
    expect((await pick(stranger, "k1")).status).toBe(403);
    const owner = { token: (await newOwner("alice")).token };
    expect((await pick(owner, "k1")).status).toBe(403);
    const path = `/api/campaigns/${campaignId}/character`;
    expect((await api("POST", path, { token: player.token, body: {} })).status).toBe(400);
    expect((await api("POST", path, { body: { characterId: "k1" } })).status).toBe(401);
    expect(
      (
        await api("POST", "/api/campaigns/a.b/character", {
          token: player.token,
          body: { characterId: "k1" },
        })
      ).status,
    ).toBe(404);
  });

  it("refuses a player whose access was revoked", async () => {
    const { campaignId, join, pick } = await joined();
    const player = await join();
    const owner = await newOwner("alice");
    expect(
      (await api("DELETE", `/api/campaigns/${campaignId}/invite`, { token: owner.token })).status,
    ).toBe(204);
    expect((await pick(player, "k1")).status).toBe(403);
  });
});

describe("setting the reading pace", () => {
  async function pacedCampaign() {
    const owner = await newOwner("alice");
    const campaignId = await newCampaign(owner.uid);
    const put = (body: unknown, token: string = owner.token) =>
      api("PUT", `/api/campaigns/${campaignId}/reading-pace`, { token, body });
    const stored = async (): Promise<unknown> =>
      (await harness.firestore.doc(`campaigns/${campaignId}`).get()).get("readingPace");
    return { put, stored };
  }

  it("stores each value and accepts the same one again", async () => {
    const { put, stored } = await pacedCampaign();
    for (const pace of ["slow", "normal", "fast", "fast"]) {
      expect((await put({ pace })).status).toBe(204);
      expect(await stored()).toBe(pace);
    }
  });

  it("is only for the owner of the campaign", async () => {
    const { put, stored } = await pacedCampaign();
    expect((await put({ pace: "slow" }, await newPlayer())).status).toBe(403);
    expect((await put({ pace: "slow" }, (await newOwner("mallory")).token)).status).toBe(404);
    expect((await put({ pace: "slow" }, "not-a-token")).status).toBe(401);
    expect(await stored()).toBeUndefined();
  });

  it("rejects an unknown value or body and keeps the pace", async () => {
    const { put, stored } = await pacedCampaign();
    await put({ pace: "slow" });
    for (const body of [{ pace: "turbo" }, {}, { pace: "fast", extra: true }]) {
      const result = await put(body);
      expect(result.status).toBe(400);
      expect(errorSchema.parse(result.body).error).toBe("invalid_request");
    }
    expect(await stored()).toBe("slow");
  });
});

describe("origin", () => {
  it("requires the web's own origin on every API request", async () => {
    const { owner, campaignId, token } = await setup();
    const player = await newPlayer();
    const requests: [string, string, unknown][] = [
      ["POST", `/api/campaigns/${campaignId}/invite`, undefined],
      ["DELETE", `/api/campaigns/${campaignId}/invite`, undefined],
      ["POST", "/api/join", { token }],
      ["POST", `/api/campaigns/${campaignId}/character`, { characterId: "k1" }],
    ];
    for (const [method, path, body] of requests) {
      for (const origin of [null, "https://evil.example", `${harness.baseUrl}.evil.example`]) {
        const result = await api(method, path, {
          token: path.includes("invite") ? owner.token : player,
          body,
          origin,
        });
        expect(result.status).toBe(403);
      }
    }
    expect((await harness.firestore.collection(`campaigns/${campaignId}/invites`).get()).size).toBe(
      1,
    );
    expect(await members(campaignId)).toHaveLength(0);
  });

  it("answers 404 for an unknown API route from the right origin", async () => {
    const result = await api("GET", "/api/nothing");
    expect(result.status).toBe(404);
  });
});
