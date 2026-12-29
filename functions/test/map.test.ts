import { eventSchema } from "@taleweaver/core";
import { z } from "zod";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fighter, rogue, wizard } from "./fixtures.js";
import { idFrom, startHarness, type Harness, type McpSession } from "./harness.js";

let harness: Harness;
let session: McpSession;
let campaignId: string;

beforeAll(async () => {
  harness = await startHarness();
});
afterAll(async () => {
  await harness.close();
});
beforeEach(async () => {
  await harness.clearFirestore();
  session = await harness.connect("token-alice");
  campaignId = idFrom(
    (await session.call("create_campaign", { pack_id: "aethermoor", name: "Caves" })).text,
  );
  for (const sheet of [fighter, rogue, wizard]) {
    await session.call("create_character", { campaign_id: campaignId, sheet });
  }
});

async function map(actions?: Record<string, unknown>[]) {
  const result = await session.call("map", {
    campaign_id: campaignId,
    ...(actions === undefined ? {} : { actions }),
  });
  return result;
}

async function mapOk(actions?: Record<string, unknown>[]) {
  const result = await map(actions);
  expect(result.isError, result.text).toBe(false);
  return result;
}

async function mapDoc() {
  const snapshot = await harness.firestore.doc(`campaigns/${campaignId}/map/current`).get();
  return snapshot.data();
}

async function mapEvents(): Promise<string[]> {
  const snapshot = await harness.firestore
    .collection(`campaigns/${campaignId}/events`)
    .orderBy("createdAt")
    .get();
  return snapshot.docs.flatMap((doc) => {
    const event = eventSchema.parse(doc.data());
    return event.type === "map" ? [event.payload.text] : [];
  });
}

async function lastMapPayload() {
  const snapshot = await harness.firestore
    .collection(`campaigns/${campaignId}/events`)
    .orderBy("createdAt")
    .get();
  const events = snapshot.docs.map((doc) => eventSchema.parse(doc.data()));
  return events.flatMap((event) => (event.type === "map" ? [event.payload] : [])).at(-1);
}

describe("list_maps", () => {
  it("lists the maps of the pack with size, zones and creature spawns", async () => {
    const result = await session.call("list_maps", { campaign_id: campaignId });
    expect(result.text).toContain("- crystal-caves: 30x24; zones: Cave Mouth, Echo Chamber");
    expect(result.text).toContain("creature spawns: crystal-spiders x4");
    expect(result.text).toContain("sunken-temple");
    expect(result.text).toContain("- aethermoor-world (world map): 30x24; zones: Floating Gardens");
    expect(result.text).toContain("whispering-woods: 30x24");
  });
});

describe("map", () => {
  it("says when no map is loaded", async () => {
    expect((await mapOk()).text).toContain("No map is loaded");
    const move = await map([{ type: "move", token: "Lyra", x: 1, y: 1 }]);
    expect(move.isError).toBe(true);
    expect(move.text).toContain("Action 1 (move) failed: No map is loaded");
  });

  it("loads a map, puts the party on the start cells and shows the revealed area", async () => {
    const result = await mapOk([{ type: "load", map_id: "crystal-caves" }]);
    expect(result.text).toContain("Map crystal-caves loaded, party placed; revealed: Cave Mouth");
    expect(result.text).toContain("1 = Brunhild (t1, character, 3,14, in Cave Mouth)");
    expect(result.text).toContain(
      "Zones: Cave Mouth (x 1-8, y 12-20, revealed), Echo Chamber (x 1-11, y 5-12, not revealed), Spider Nest (x 1-11, y 0-5, not revealed)",
    );
    const doc = await mapDoc();
    expect(doc?.["mapId"]).toBe("crystal-caves");
    expect(doc?.["revealedZones"]).toEqual(["Cave Mouth"]);
    expect(doc?.["tokens"]).toHaveLength(3);
    expect(await mapEvents()).toEqual([
      "Map crystal-caves loaded, party placed; revealed: Cave Mouth",
    ]);
    expect(await lastMapPayload()).toMatchObject({
      revealed: ["Cave Mouth"],
      mapId: "crystal-caves",
      loaded: true,
    });
    expect((await mapOk()).text).toContain("1 = Brunhild");
  });

  it("refuses an unknown map and lists the ones available", async () => {
    const result = await map([{ type: "load", map_id: "nowhere" }]);
    expect(result.isError).toBe(true);
    expect(result.text).toContain("Maps in this pack: aethermoor-world, crystal-caves");
  });

  it("moves a token within its speed, reveals the zone it enters and logs it", async () => {
    await mapOk([{ type: "load", map_id: "crystal-caves" }]);
    const near = await mapOk([{ type: "move", token: "Lyra", x: 5, y: 16, dash: true }]);
    expect(near.text).toContain("- Lyra moved to 5,16");
    expect((await map([{ type: "move", token: "Lyra", x: 5, y: 8 }])).text).toMatch(
      /needs \d+ squares \(\d+ ft\) .* can move \d+ squares \(\d+ ft\)/,
    );
    const arrived = await mapOk([{ type: "move", token: "Lyra", x: 5, y: 11, dash: true }]);
    expect(arrived.text).toContain("reveals Echo Chamber");
    expect((await mapDoc())?.["revealedZones"]).toEqual(["Cave Mouth", "Echo Chamber"]);
    expect((await mapEvents()).at(-1)).toContain("Lyra moved to 5,11");
    expect(await lastMapPayload()).toMatchObject({
      revealed: ["Echo Chamber"],
      mapId: "crystal-caves",
    });
    expect((await lastMapPayload())?.loaded).toBeUndefined();
  });

  it("is all-or-nothing: a failing action changes nothing and logs nothing", async () => {
    await mapOk([{ type: "load", map_id: "crystal-caves" }]);
    const before = await mapDoc();
    const failed = await map([
      { type: "move", token: "Lyra", x: 5, y: 17 },
      { type: "move", token: "Pip", x: 0, y: 0 },
    ]);
    expect(failed.isError).toBe(true);
    expect(failed.text).toContain("Action 2 (move) failed: 0,0 is a wall or empty");
    expect(failed.text).toContain("Nothing was changed.");
    expect(await mapDoc()).toEqual(before);
    expect(await mapEvents()).toHaveLength(1);
  });

  it("keeps hidden creatures out of the feed until their zone is revealed", async () => {
    await mapOk([{ type: "load", map_id: "crystal-caves" }]);
    const placed = await mapOk([
      { type: "place_creature", creature: "crystal-spiders", label: "Spider 1" },
    ]);
    expect(placed.text).toContain("Spider 1 (t4) placed at 4,2");
    expect(placed.text).toContain("in Spider Nest, not revealed");
    expect(await mapEvents()).toHaveLength(1);
    const revealed = await mapOk([{ type: "reveal", zone: "spider nest" }]);
    expect(revealed.text).toContain("Spider 1 (t4, creature, 4,2, in Spider Nest)");
    expect((await mapEvents()).at(-1)).toBe("Spider Nest revealed");
    expect((await lastMapPayload())?.revealed).toEqual(["Spider Nest"]);
    const tokens = z
      .array(z.object({ label: z.string(), sprite: z.string().optional() }))
      .parse((await mapDoc())?.["tokens"]);
    expect(tokens.find((token) => token.label === "Spider 1")?.sprite).toBe("crystal-spiders");
    const removed = await mapOk([{ type: "remove", token: "spider 1" }]);
    expect(removed.text).toContain("- Spider 1 removed");
    expect((await mapEvents()).at(-1)).toBe("Spider 1 removed");
  });

  it("places a character that is not on the map and validates the arguments", async () => {
    await mapOk([
      { type: "load", map_id: "crystal-caves" },
      { type: "remove", token: "Pip" },
    ]);
    const placed = await mapOk([{ type: "place_character", character: "pip", x: 6, y: 19 }]);
    expect(placed.text).toContain("Pip (t3) placed at 6,19");
    const again = await map([{ type: "place_character", character: "Pip" }]);
    expect(again.text).toContain(
      "Pip is already on the map: give x and y to relocate, or use move.",
    );
    const relocated = await mapOk([{ type: "place_character", character: "Pip", x: 5, y: 19 }]);
    expect(relocated.text).toContain("Pip (t3) placed at 5,19");
    const before = await mapDoc();
    const wall = await map([{ type: "place_character", character: "Pip", x: 0, y: 0 }]);
    expect(wall.isError).toBe(true);
    expect(wall.text).toContain("0,0 is a wall or empty");
    expect(await mapDoc()).toEqual(before);
    expect((await map([{ type: "place_creature", creature: "crystal-spiders" }])).isError).toBe(
      true,
    );
    expect(
      (await map([{ type: "place_creature", creature: "pip", label: "X", x: 1, y: 1 }])).text,
    ).toContain("not a creature");
    expect((await map([{ type: "place_creature", label: "Rock", x: 6 }])).text).toContain(
      "both x and y",
    );
    expect((await map([{ type: "place_creature", label: "Rock" }])).text).toContain("Give x and y");
    expect((await map([{ type: "place_character", character: "Nobody" }])).text).toContain(
      "No character",
    );
    expect((await map([{ type: "reveal", zone: "Attic" }])).text).toContain("Zones: Cave Mouth");
    expect((await map([{ type: "move", token: "Ogre", x: 1, y: 1 }])).text).toContain(
      'No token "Ogre"',
    );
    expect(
      (await session.call("map", { campaign_id: campaignId, actions: [{ type: "dance" }] }))
        .isError,
    ).toBe(true);
  });

  it("uses the stat block speed of a creature and 30 ft without one", async () => {
    await mapOk([
      { type: "load", map_id: "crystal-caves" },
      { type: "place_creature", creature: "dire-wolves", label: "Wolf", x: 7, y: 18 },
      { type: "place_creature", label: "Rat", x: 7, y: 19 },
    ]);
    expect((await mapOk([{ type: "move", token: "Wolf", x: 15, y: 19 }])).text).toContain(
      "Wolf moved to 15,19 (10 squares)",
    );
    const rat = await map([{ type: "move", token: "Rat", x: 15, y: 20 }]);
    expect(rat.text).toContain(
      "Rat needs 11 squares (55 ft) to reach 15,20 but can move 6 squares (30 ft)",
    );
  });

  it("answers a plain move with the steps and the legend, and the full grid when a zone is revealed", async () => {
    await mapOk([{ type: "load", map_id: "crystal-caves" }]);
    const plain = await mapOk([{ type: "move", token: "Lyra", x: 5, y: 16 }]);
    expect(plain.text).toContain("- Lyra moved to 5,16");
    expect(plain.text).toContain("2 = Lyra (t2, character, 5,16, in Cave Mouth)");
    expect(plain.text).not.toContain("Zones:");
    expect(plain.text).not.toContain("Next:");
    const opened = await mapOk([{ type: "reveal", zone: "Echo Chamber" }]);
    expect(opened.text).toContain(
      "Zones: Cave Mouth (x 1-8, y 12-20, revealed), Echo Chamber (x 1-11, y 5-12, revealed)",
    );
  });

  it("writes one event per call and adds up the feet a token moves within it", async () => {
    await mapOk([{ type: "load", map_id: "crystal-caves" }]);
    const events = (await mapEvents()).length;
    const twice = await map([
      { type: "move", token: "t2", x: 4, y: 17 },
      { type: "move", token: "t2", x: 4, y: 19 },
      { type: "move", token: "Lyra", x: 7, y: 19 },
    ]);
    expect(twice.isError).toBe(true);
    expect(twice.text).toContain("Action 3 (move) failed");
    expect(twice.text).toContain("already used in this call");
    const both = await mapOk([
      { type: "move", token: "t2", x: 4, y: 17 },
      { type: "move", token: "Pip", x: 3, y: 17 },
    ]);
    expect(both.isError).toBe(false);
    const after = await mapEvents();
    expect(after).toHaveLength(events + 1);
    expect(after.at(-1)).toBe("Lyra moved to 4,17 (3 squares); Pip moved to 3,17 (2 squares)");
  });

  it("refuses creature labels that look like an id or equal a character's name", async () => {
    await mapOk([{ type: "load", map_id: "crystal-caves" }]);
    expect((await map([{ type: "place_creature", label: "T9", x: 7, y: 19 }])).text).toContain(
      "looks like a token id",
    );
    expect((await map([{ type: "place_creature", label: "lyra", x: 7, y: 19 }])).text).toContain(
      "party character's name",
    );
  });
});

const tokenListSchema = z.array(
  z.looseObject({
    label: z.string(),
    side: z.string().optional(),
    hp: z.object({ current: z.number(), max: z.number() }).optional(),
    ac: z.number().optional(),
  }),
);

describe("map combat", () => {
  const spider = {
    type: "place_creature",
    creature: "crystal-spiders",
    label: "Spider",
    x: 5,
    y: 17,
  };

  async function tokens() {
    return tokenListSchema.parse((await mapDoc())?.["tokens"]);
  }

  beforeEach(async () => {
    await mapOk([{ type: "load", map_id: "crystal-caves" }]);
  });

  it("fills the hit points and armor class from the stat block, with a side and an hp override", async () => {
    await mapOk([
      spider,
      { ...spider, label: "Ally", x: 6, y: 17, side: "ally", hp: 5 },
      { type: "place_creature", label: "Rock", x: 7, y: 17 },
    ]);
    const [, , , first, second, third] = await tokens();
    expect(first).toMatchObject({ side: "foe", hp: { current: 26, max: 26 }, ac: 14 });
    expect(second).toMatchObject({ side: "ally", hp: { current: 5, max: 5 }, ac: 14 });
    expect(third?.hp).toBeUndefined();
    expect(third?.ac).toBeUndefined();
    expect((await mapOk()).text).toContain(
      "(t4, creature, 5,17, in Cave Mouth): foe, HP 26/26, AC 14",
    );
  });

  it("damages with dice or a fixed amount, reports the hits and defeats at 0 HP", async () => {
    await mapOk([spider]);
    const hit = await mapOk([{ type: "damage", token: "Spider", dice: "2d6", dieValues: [3, 4] }]);
    expect(hit.text).toContain("Spider takes 7 damage (HP 19/26)");
    expect((await lastMapPayload())?.hits).toMatchObject([
      { label: "Spider", amount: 7, current: 19, max: 26 },
    ]);
    expect((await lastMapPayload())?.hits?.[0]?.breakdown?.total).toBe(7);
    expect((await mapEvents()).at(-1)).toBe("Spider takes 7 damage");
    const kill = await mapOk([{ type: "damage", token: "t4", amount: 40 }]);
    expect(kill.text).toContain("Spider defeated");
    expect((await mapEvents()).at(-1)).toBe("Spider defeated");
    expect((await tokens())[3]?.hp).toEqual({ current: 0, max: 26 });
    expect(kill.text).toContain("defeated");
  });

  it("rejects damage on a character token or on a token without hit points", async () => {
    await mapOk([{ type: "place_creature", label: "Rock", x: 7, y: 17 }]);
    const character = await map([{ type: "damage", token: "Lyra", amount: 3 }]);
    expect(character.isError).toBe(true);
    expect(character.text).toContain("use update_character");
    expect((await map([{ type: "damage", token: "Rock", amount: 3 }])).text).toContain(
      "no Hit Points tracked",
    );
    expect((await map([{ type: "damage", token: "Rock", amount: 3, dice: "1d4" }])).isError).toBe(
      true,
    );
  });

  it("takes the hit points of a token stored without them from its stat block", async () => {
    await mapOk([spider]);
    const stored = (await tokens()).map((token) => {
      const rest: Record<string, unknown> = { ...token };
      delete rest["hp"];
      delete rest["ac"];
      return rest;
    });
    await harness.firestore.doc(`campaigns/${campaignId}/map/current`).update({ tokens: stored });
    expect((await mapOk([{ type: "damage", token: "Spider", amount: 6 }])).text).toContain(
      "(HP 20/26)",
    );
    expect((await tokens())[3]).toMatchObject({ hp: { current: 20, max: 26 }, ac: 14 });
    await harness.firestore.doc(`campaigns/${campaignId}/map/current`).update({ tokens: stored });
    expect((await mapOk([{ type: "heal", token: "Spider", amount: 3 }])).text).toContain(
      "(HP 26/26)",
    );
  });

  it("heals up to the maximum", async () => {
    await mapOk([spider, { type: "damage", token: "Spider", amount: 5 }]);
    const healed = await mapOk([{ type: "heal", token: "Spider", amount: 20 }]);
    expect(healed.text).toContain("Spider regains 5 HP (HP 26/26)");
  });

  it("runs a combat: order, turns skipping defeated creatures, rounds, removal and end", async () => {
    await mapOk([spider, { ...spider, label: "Spider 2", x: 6, y: 17 }]);
    const started = await mapOk([{ type: "start_combat", order: ["Spider", "Lyra", "Spider 2"] }]);
    expect(started.text).toContain("Combat: Spider, Lyra, Spider 2");
    expect(started.text).toContain(
      "Combat: round 1, Spider's turn. Order: Spider, Lyra, Spider 2.",
    );
    expect((await mapEvents()).at(-1)).toBe("Combat: Spider, Lyra, Spider 2");
    const eventsBefore = (await mapEvents()).length;
    expect((await mapOk([{ type: "next_turn" }])).text).toContain("Round 1: Lyra's turn");
    await mapOk([{ type: "damage", token: "Spider 2", amount: 99 }]);
    const wrapped = await mapOk([{ type: "next_turn" }]);
    expect(wrapped.text).toContain("Round 2: Spider's turn");
    expect((await mapDoc())?.["combat"]).toMatchObject({
      round: 2,
      order: ["t4", "t2", "t5"],
      turn: 0,
    });
    expect((await mapEvents()).length).toBe(eventsBefore + 1);
    await mapOk([{ type: "remove", token: "Spider" }]);
    expect((await mapDoc())?.["combat"]).toMatchObject({ order: ["t2", "t5"], turn: 0 });
    await mapOk([{ type: "end_combat" }]);
    expect((await mapDoc())?.["combat"]).toBeUndefined();
    expect((await map([{ type: "next_turn" }])).text).toContain("No combat is running");
  });

  it("refuses to start a combat while one runs", async () => {
    await mapOk([{ type: "start_combat", order: ["Lyra"] }]);
    const again = await map([{ type: "start_combat", order: ["Lyra"] }]);
    expect(again.text).toContain("A combat is running: call end_combat first.");
  });

  it("rejects an order with an unknown token and clears the combat on load", async () => {
    expect((await map([{ type: "start_combat", order: ["Lyra", "Ogre"] }])).text).toContain(
      'No token "Ogre"',
    );
    await mapOk([{ type: "start_combat", order: ["Lyra"] }]);
    await mapOk([{ type: "load", map_id: "crystal-caves" }]);
    expect((await mapDoc())?.["combat"]).toBeUndefined();
  });
});
