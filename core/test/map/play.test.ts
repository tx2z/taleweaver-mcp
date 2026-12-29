import { describe, expect, it } from "vitest";
import {
  DEFAULT_CREATURE_SPEED,
  MAX_TOKENS,
  creatureSpawnCell,
  findToken,
  monsterStats,
  monsterWalkSpeed,
  moveToken,
  nextTurn,
  partySpawnCell,
  placeToken,
  relocateCharacter,
  removeToken,
  renderMapText,
  renderTokenLegend,
  revealZone,
  startCombat,
  startMap,
  tokenSymbol,
  type MapActionResult,
  type MapState,
  type MapStep,
  type MapToken,
} from "../../src/index.js";
import { corridor, gameMap, mapState, rooms, token } from "./fixtures.js";

const roomsMap = gameMap(rooms);
const corridorMap = gameMap(corridor);

function step(result: MapActionResult): MapStep {
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

function failure(result: MapActionResult): string {
  if (result.ok) throw new Error("expected a failure");
  return result.error.message;
}

const lyra = token("t1", "character", "Lyra", 1, 1);
const spider = token("t2", "creature", "Spider", 6, 1);

describe("startMap", () => {
  const party = [
    { id: "c1", name: "Lyra" },
    { id: "c2", name: "Brunhild" },
  ];

  it("puts the party on the party spawns and reveals their zone", () => {
    const started = startMap(roomsMap, "test-pack", "rooms", party);
    if (!started.ok) throw new Error(started.error.message);
    expect(started.value.revealedZones).toEqual(["West"]);
    expect(started.value.tokens).toEqual([
      { id: "t1", kind: "character", label: "Lyra", characterId: "c1", x: 1, y: 1 },
      { id: "t2", kind: "character", label: "Brunhild", characterId: "c2", x: 2, y: 1 },
    ]);
  });

  it("puts members beyond the spawns on the nearest free cells", () => {
    const crowd = Array.from({ length: 4 }, (_, index) => ({
      id: `c${String(index)}`,
      name: `Hero ${String(index)}`,
    }));
    const started = startMap(roomsMap, "test-pack", "rooms", crowd);
    if (!started.ok) throw new Error(started.error.message);
    expect(started.value.tokens.map((entry) => `${String(entry.x)},${String(entry.y)}`)).toEqual([
      "1,1",
      "2,1",
      "1,2",
      "2,2",
    ]);
  });

  it("fails when the party does not fit on the map", () => {
    const crowd = Array.from({ length: 13 }, (_, index) => ({
      id: `c${String(index)}`,
      name: `Hero ${String(index)}`,
    }));
    const started = startMap(corridorMap, "test-pack", "corridor", crowd);
    expect(!started.ok && started.error.message).toBe("The party does not fit on the map.");
  });
});

describe("placeToken", () => {
  it("adds a token with the lowest free id and reveals the zone of a character only", () => {
    const state = mapState([token("t2", "creature", "Spider", 6, 1)]);
    const placed = step(
      placeToken(roomsMap, state, {
        kind: "character",
        label: "Lyra",
        characterId: "c1",
        x: 1,
        y: 1,
      }),
    );
    expect(placed.state.tokens.at(-1)).toEqual({
      id: "t1",
      kind: "character",
      label: "Lyra",
      characterId: "c1",
      x: 1,
      y: 1,
    });
    expect(placed.state.revealedZones).toEqual(["West"]);
    expect(placed.text).toBe("Lyra (t1) placed at 1,1; reveals West");
    expect(placed.feed).toBe(placed.text);

    const hidden = step(
      placeToken(roomsMap, mapState(), {
        kind: "creature",
        label: "Goblin",
        sprite: "goblin-scouts",
        x: 6,
        y: 1,
      }),
    );
    expect(hidden.state.revealedZones).toEqual([]);
    expect(hidden.state.tokens[0]).toMatchObject({ sprite: "goblin-scouts" });
    expect(hidden.feed).toBeUndefined();
    const shown = step(
      placeToken(roomsMap, mapState([], ["East"]), {
        kind: "creature",
        label: "Goblin",
        x: 6,
        y: 1,
      }),
    );
    expect(shown.feed).toBe("Goblin (t1) placed at 6,1");
  });

  it("refuses a repeated label, an id-like label, a full map, the outside, walls and occupied cells", () => {
    const state = mapState([lyra]);
    const place = (label: string, x: number, y: number) =>
      failure(placeToken(roomsMap, state, { kind: "creature", label, x, y }));
    expect(place("LYRA", 6, 1)).toContain("already on the map");
    expect(place("T12", 6, 1)).toBe('The label "T12" looks like a token id: use another label.');
    expect(place("Bat", 20, 1)).toBe("20,1 is outside the map (9x5).");
    expect(place("Bat", 0, 0)).toBe("0,0 is a wall or empty: choose a floor cell.");
    expect(place("Bat", 1, 1)).toBe("1,1 is occupied by Lyra.");
    const wide = gameMap({
      rows: ["....................................."],
      zones: [["All", 0, 0, 37, 1]],
      party: [[0, 0]],
    });
    const full = mapState(
      Array.from({ length: MAX_TOKENS }, (_, index) =>
        token(`t${String(index + 1)}`, "creature", `T${String(index)}x`, index, 0),
      ),
    );
    expect(
      failure(placeToken(wide, full, { kind: "creature", label: "One more", x: 36, y: 0 })),
    ).toContain(`at most ${String(MAX_TOKENS)} tokens`);
  });
});

describe("relocateCharacter", () => {
  it("keeps the token id, ignores distance and walls, and reveals the zone of the cell", () => {
    const relocated = step(
      relocateCharacter(roomsMap, mapState([lyra], ["West"]), lyra, { x: 6, y: 1 }),
    );
    expect(relocated.state.tokens).toEqual([{ ...lyra, x: 6, y: 1 }]);
    expect(relocated.revealed).toEqual(["East"]);
    expect(relocated.text).toBe("Lyra (t1) placed at 6,1; reveals East");
    expect(relocated.feed).toBe(relocated.text);
  });

  it("keeps the combat and its turn order", () => {
    const combat = { round: 2, order: [spider.id, lyra.id], turn: 1 };
    const state = { ...mapState([lyra, spider], ["West"]), combat };
    expect(step(relocateCharacter(roomsMap, state, lyra, { x: 2, y: 3 })).state.combat).toEqual(
      combat,
    );
  });

  it("refuses cells outside the map, walls, the cell it is on and occupied cells", () => {
    const state = mapState([lyra, spider], ["West"]);
    const refused = (x: number, y: number) =>
      failure(relocateCharacter(roomsMap, state, lyra, { x, y }));
    expect(refused(9, 9)).toBe("9,9 is outside the map (9x5).");
    expect(refused(4, 1)).toBe("4,1 is a wall or empty: choose a floor cell.");
    expect(refused(1, 1)).toBe("Lyra is already at 1,1.");
    expect(refused(6, 1)).toBe("6,1 is occupied by Spider.");
  });
});

describe("spawn cells", () => {
  it("returns the first free creature spawn, and none when all are taken or unknown", () => {
    expect(creatureSpawnCell(roomsMap, mapState(), "goblin-scouts")).toMatchObject({ x: 6, y: 1 });
    expect(creatureSpawnCell(roomsMap, mapState([spider]), "goblin-scouts")).toBeUndefined();
    expect(creatureSpawnCell(roomsMap, mapState(), "dragon")).toBeUndefined();
  });

  it("returns a free party spawn or the free cell nearest to the first one", () => {
    expect(partySpawnCell(roomsMap, mapState())).toEqual({ x: 1, y: 1 });
    expect(partySpawnCell(roomsMap, mapState([lyra]))).toEqual({ x: 2, y: 1 });
    const both = mapState([lyra, token("t2", "character", "Ana", 2, 1)]);
    expect(partySpawnCell(roomsMap, both)).toEqual({ x: 1, y: 2 });
  });

  it("only offers cells that can be walked to", () => {
    const sealed = gameMap({
      rows: ["#####", "#.#.#", "#####"],
      zones: [["Cells", 0, 0, 5, 3]],
      party: [[1, 1]],
    });
    expect(
      partySpawnCell(sealed, mapState([token("t1", "character", "Ana", 1, 1)])),
    ).toBeUndefined();
  });

  it("finds nothing when no cell is free", () => {
    const tiny = gameMap({ rows: ["#.#"], zones: [["Cell", 0, 0, 3, 1]], party: [[1, 0]] });
    expect(partySpawnCell(tiny, mapState([token("t1", "character", "Ana", 1, 0)]))).toBeUndefined();
  });
});

describe("moveToken", () => {
  const options = { speed: 30, dash: false, prone: false, spent: 0 };
  const move = (
    state: MapState,
    who: MapToken,
    x: number,
    y: number,
    extra: Partial<typeof options> = {},
  ) => moveToken(roomsMap, state, who, { x, y }, { ...options, ...extra });

  it("moves along a straight path and counts squares", () => {
    const moved = step(
      moveToken(corridorMap, mapState([lyra], ["Hall"]), lyra, { x: 7, y: 1 }, options),
    );
    expect(moved.state.tokens[0]).toMatchObject({ x: 7, y: 1 });
    expect(moved.text).toBe("Lyra moved to 7,1 (6 squares)");
    expect(moved.feed).toBe(moved.text);
  });

  it("says 1 square in the singular", () => {
    const next = mapState([lyra], ["West"]);
    expect(step(move(next, lyra, 2, 1)).text).toContain("(1 square)");
  });

  it("charges diagonals 5 ft", () => {
    expect(step(move(mapState([lyra], ["West"]), lyra, 3, 3)).text).toContain("(2 squares)");
  });

  it("does not cut the corner of a wall on a diagonal", () => {
    const start = token("t1", "character", "Lyra", 3, 2);
    expect(step(move(mapState([start], ["West"]), start, 4, 3)).text).toContain("(2 squares)");
    const around = token("t1", "character", "Lyra", 3, 1);
    expect(step(move(mapState([around], ["West"]), around, 3, 2)).text).toContain("(1 square)");
  });

  it("refuses cells outside the map, walls, the cell it is on and occupied cells", () => {
    const state = mapState([lyra, spider], ["West"]);
    expect(failure(move(state, lyra, 9, 9))).toBe("9,9 is outside the map (9x5).");
    expect(failure(move(state, lyra, 4, 1))).toBe("4,1 is a wall or empty: choose a floor cell.");
    expect(failure(move(state, lyra, 1, 1))).toBe("Lyra is already at 1,1.");
    expect(failure(move(state, lyra, 6, 1))).toBe("6,1 is occupied by Spider.");
  });

  it("is blocked by enemy tokens but passes allies", () => {
    const west = token("t1", "character", "Lyra", 2, 3);
    const blocker = token("t2", "creature", "Goblin", 4, 3);
    expect(failure(move(mapState([west, blocker], ["West"]), west, 6, 3))).toBe(
      "Lyra has no path to 6,3: walls or enemies block the way.",
    );
    const ally = token("t2", "character", "Ana", 4, 3);
    expect(step(move(mapState([west, ally], ["West"]), west, 6, 3)).text).toContain("(4 squares)");
    const goblin = token("t3", "creature", "Goblin", 2, 3);
    expect(
      step(move(mapState([goblin, token("t4", "creature", "Wolf", 4, 3)]), goblin, 6, 3)).text,
    ).toContain("(4 squares)");
  });

  it("is blocked by foes for the party and by the party for foes, but not by neutral tokens", () => {
    const side = (id: string, label: string, x: number, who: MapToken["side"]): MapToken => ({
      ...token(id, "creature", label, x, 3),
      side: who,
    });
    const west = token("t1", "character", "Lyra", 2, 3);
    const toEast = (blocker: MapToken, mover: MapToken = west) =>
      move(mapState([mover, blocker], ["West"]), mover, 6, 3);
    expect(toEast(side("t2", "Goblin", 4, "foe")).ok).toBe(false);
    expect(toEast(side("t2", "Goblin", 4, undefined)).ok).toBe(false);
    expect(toEast(side("t2", "Ox", 4, "ally")).ok).toBe(true);
    expect(toEast(side("t2", "Cat", 4, "neutral")).ok).toBe(true);
    const foe = side("t3", "Goblin", 2, "foe");
    expect(toEast(side("t2", "Ox", 4, "ally"), foe).ok).toBe(false);
    expect(toEast(token("t2", "character", "Ana", 4, 3), foe).ok).toBe(false);
    expect(toEast(side("t2", "Wolf", 4, "foe"), foe).ok).toBe(true);
    expect(toEast(side("t2", "Cat", 4, "neutral"), foe).ok).toBe(true);
  });

  it("refuses a destination that is too far and suggests a dash when it would help", () => {
    const state = mapState([lyra], ["Hall"]);
    const far = (x: number, extra: Partial<typeof options> = {}) =>
      moveToken(corridorMap, state, lyra, { x, y: 1 }, { ...options, ...extra });
    expect(failure(far(8))).toBe(
      "Lyra needs 7 squares (35 ft) to reach 8,1 but can move 6 squares (30 ft). A dash doubles it: send dash true.",
    );
    expect(failure(far(12, { speed: 25 }))).toBe(
      "Lyra needs 11 squares (55 ft) to reach 12,1 but can move 5 squares (25 ft).",
    );
    expect(step(far(12, { dash: true })).text).toBe("Lyra moved to 12,1 (11 squares, dash)");
    expect(failure(far(12, { speed: 20, dash: true }))).toBe(
      "Lyra needs 11 squares (55 ft) to reach 12,1 but can move 8 squares (40 ft) with a dash.",
    );
    expect(failure(far(2, { speed: 0 }))).toBe(
      "Lyra needs 1 square (5 ft) to reach 2,1 but can move 0 squares (0 ft).",
    );
  });

  it("counts the feet already moved in the same call", () => {
    const state = mapState([lyra], ["Hall"]);
    const second = moveToken(corridorMap, state, lyra, { x: 5, y: 1 }, { ...options, spent: 20 });
    expect(failure(second)).toBe(
      "Lyra needs 4 squares (20 ft) to reach 5,1 but can move 2 squares (10 ft) (4 squares (20 ft) already used in this call). A dash doubles it: send dash true.",
    );
    expect(
      step(moveToken(corridorMap, state, lyra, { x: 3, y: 1 }, { ...options, spent: 20 })).text,
    ).toContain("2 squares");
  });

  it("makes a prone token crawl at double cost and says how to stand up", () => {
    const state = mapState([lyra], ["Hall"]);
    const crawl = (x: number) =>
      moveToken(corridorMap, state, lyra, { x, y: 1 }, { ...options, prone: true });
    expect(step(crawl(4)).text).toBe("Lyra moved to 4,1 (3 squares, crawling)");
    expect(failure(crawl(5))).toBe(
      "Lyra needs 8 squares (40 ft) to reach 5,1 but can move 6 squares (30 ft). It is prone and crawling costs double: to stand up (half its speed) remove the prone condition, then move.",
    );
  });

  it("reveals every zone the path enters", () => {
    const moved = step(move(mapState([lyra], ["West"]), lyra, 6, 3, { speed: 60 }));
    expect(moved.state.revealedZones).toEqual(["West", "East"]);
    expect(moved.text).toBe("Lyra moved to 6,3 (5 squares); reveals East");
  });

  it("does not reveal zones when a creature moves", () => {
    const wolf = token("t1", "creature", "Wolf", 3, 3);
    expect(step(move(mapState([wolf], []), wolf, 6, 3)).state.revealedZones).toEqual([]);
  });

  it("tells the players only what they can see of a creature", () => {
    const hiddenSpider = token("t2", "creature", "Spider", 6, 1);
    expect(step(move(mapState([hiddenSpider], []), hiddenSpider, 6, 2)).feed).toBeUndefined();
    const arriving = step(
      move(mapState([hiddenSpider], ["West"]), hiddenSpider, 3, 3, { speed: 60 }),
    );
    expect(arriving.feed).toBe("Spider moved to 3,3 (4 squares)");
    const leaving = token("t2", "creature", "Spider", 3, 3);
    const out = step(move(mapState([leaving], ["West"]), leaving, 6, 3));
    expect(out.text).toBe("Spider moved to 6,3 (3 squares)");
    expect(out.feed).toBe("Spider moved out of sight");
  });
});

describe("findToken and removeToken", () => {
  const state = mapState([lyra, spider]);

  it("finds a token by id first, then by label in any case", () => {
    const byId = findToken(state, "t2");
    const byLabel = findToken(state, " lyra ");
    expect(byId.ok && byId.value.label).toBe("Spider");
    expect(byLabel.ok && byLabel.value.id).toBe("t1");
    const tricky = findToken(
      mapState([token("t1", "creature", "t2", 1, 1), token("t2", "creature", "Real", 2, 1)]),
      "t2",
    );
    expect(tricky.ok && tricky.value.label).toBe("Real");
  });

  it("lists the tokens when there is none like it", () => {
    const missing = findToken(state, "ogre");
    expect(!missing.ok && missing.error.message).toBe(
      'No token "ogre" on the map. Tokens: Lyra (t1), Spider (t2).',
    );
    const empty = findToken(mapState(), "ogre");
    expect(!empty.ok && empty.error.message).toBe('No token "ogre" on the map. Tokens: none.');
  });

  it("removes a token and tells the players only when it was in a revealed zone", () => {
    const hidden = removeToken(roomsMap, state, spider);
    expect(hidden.state.tokens).toEqual([lyra]);
    expect(hidden.text).toBe("Spider removed");
    expect(hidden.feed).toBeUndefined();
    expect(removeToken(roomsMap, mapState([lyra, spider], ["East"]), spider).feed).toBe(
      "Spider removed",
    );
  });
});

describe("combat turns", () => {
  const defeated = (id: string, label: string, x: number): MapToken => ({
    ...token(id, "creature", label, x, 1),
    hp: { current: 0, max: 5 },
  });
  const alive = (id: string, label: string, x: number): MapToken => ({
    ...token(id, "creature", label, x, 1),
    hp: { current: 5, max: 5 },
  });
  const turnOf = (state: MapState): number | undefined => state.combat?.turn;

  it("starts on the first combatant that is not defeated and names only visible tokens in the feed", () => {
    const state = mapState(
      [defeated("t1", "Rat", 1), alive("t2", "Bat", 2), alive("t3", "Owl", 6)],
      ["West"],
    );
    const started = step(startCombat(roomsMap, state, ["t1", "t2", "t3"]));
    expect(started.state.combat).toEqual({ round: 1, order: ["t1", "t2", "t3"], turn: 1 });
    expect(started.text).toBe("Combat: Rat, Bat, Owl");
    expect(started.feed).toBe("Combat: Rat, Bat");
    expect(
      step(startCombat(roomsMap, mapState([alive("t3", "Owl", 6)], ["West"]), ["t3"])).feed,
    ).toBeUndefined();
  });

  it("refuses to start while a combat runs and when everyone is defeated", () => {
    const state = mapState([alive("t1", "Bat", 1)], ["West"]);
    const running = step(startCombat(roomsMap, state, ["t1"])).state;
    expect(failure(startCombat(roomsMap, running, ["t1"]))).toBe(
      "A combat is running: call end_combat first.",
    );
    expect(failure(startCombat(roomsMap, mapState([defeated("t1", "Rat", 1)]), ["t1"]))).toContain(
      "defeated",
    );
  });

  it("skips a defeated combatant when the removed one leaves it on the current turn", () => {
    const tokens = [
      alive("t1", "Bat", 1),
      alive("t2", "Owl", 2),
      defeated("t3", "Rat", 3),
      alive("t4", "Cat", 4),
    ];
    const running = step(startCombat(roomsMap, mapState(tokens), ["t1", "t2", "t3", "t4"])).state;
    const second = step(nextTurn(running)).state;
    expect(turnOf(second)).toBe(1);
    expect(turnOf(removeToken(roomsMap, second, alive("t2", "Owl", 2)).state)).toBe(2);
  });

  it("skips a defeated combatant when removing the last one wraps the turn", () => {
    const tokens = [
      defeated("t1", "Rat", 1),
      alive("t2", "Bat", 2),
      alive("t3", "Owl", 3),
      alive("t4", "Cat", 4),
    ];
    const state: MapState = {
      ...mapState(tokens),
      combat: { round: 1, order: ["t1", "t2", "t3", "t4"], turn: 3 },
    };
    const removed = removeToken(roomsMap, state, alive("t4", "Cat", 4)).state;
    expect(removed.combat).toEqual({ round: 2, order: ["t1", "t2", "t3"], turn: 1 });
  });
});

describe("revealZone", () => {
  it("reveals a zone by name in any case", () => {
    const revealed = step(revealZone(roomsMap, mapState(), " east "));
    expect(revealed.state.revealedZones).toEqual(["East"]);
    expect(revealed.text).toBe("East revealed");
    expect(revealed.feed).toBe("East revealed");
  });

  it("says so when it was already revealed", () => {
    const again = step(revealZone(roomsMap, mapState([], ["East"]), "East"));
    expect(again.text).toBe("East was already revealed");
    expect(again.feed).toBeUndefined();
  });

  it("lists the zones for an unknown name", () => {
    expect(failure(revealZone(roomsMap, mapState(), "Attic"))).toBe(
      'No zone "Attic" on this map. Zones: West, East.',
    );
  });
});

describe("monsterWalkSpeed", () => {
  it("reads the walking speed from a stat block", () => {
    expect(monsterWalkSpeed("- **AC** 15\n- **Speed** 30 ft., Climb 30 ft.\n")).toBe(30);
    expect(monsterWalkSpeed("- **Speed** 20 ft., Fly 40 ft.")).toBe(20);
    expect(monsterWalkSpeed("no speed here")).toBeUndefined();
    expect(DEFAULT_CREATURE_SPEED).toBe(30);
  });
});

describe("monsterStats", () => {
  it("reads the armor class and the hit points from a stat block", () => {
    expect(monsterStats("- **AC** 15\n- **HP** 10 (3d6)\n- **Speed** 30 ft.")).toEqual({
      ac: 15,
      hp: 10,
    });
    expect(monsterStats("- **HP** 75 (10d8 + 30)")).toEqual({ hp: 75 });
    expect(monsterStats("no stats here")).toEqual({});
  });
});

describe("renderMapText", () => {
  it("draws the whole map with revealed and unrevealed floor, tokens, a legend and the zones", () => {
    const state = mapState([lyra, token("t10", "creature", "Wolf", 6, 3)], ["West"]);
    expect(renderMapText(roomsMap, state)).toBe(
      [
        "Map test-map (9x5 cells of 5 ft; x runs right, y runs down).",
        "   0        ",
        "   012345678",
        " 0 #########",
        " 1 #1..#,,,#",
        " 2 #...#,,,#",
        " 3 #....,A,#",
        " 4 #########",
        "1 = Lyra (t1, character, 1,1, in West)",
        "A = Wolf (t10, creature, 6,3, in East, not revealed)",
        "Zones: West (x 0-4, y 0-4, revealed), East (x 4-8, y 0-4, not revealed).",
      ].join("\n"),
    );
  });

  it("leaves empty cells blank and shows the ten digits of wide maps", () => {
    const wide = gameMap({
      rows: ["#." + ".".repeat(21) + "#", "# " + ".".repeat(21) + "#"],
      zones: [["All", 0, 0, 24, 2]],
      party: [[1, 0]],
    });
    const lines = renderMapText(wide, mapState([], ["All"])).split("\n");
    expect(lines[1]).toBe("   0         1         2   ");
    expect(lines[4]).toBe(` 1 # ${".".repeat(21)}#`);
  });

  it("lists the tokens alone as a legend", () => {
    expect(renderTokenLegend(roomsMap, mapState([lyra], ["West"]))).toEqual([
      "1 = Lyra (t1, character, 1,1, in West)",
    ]);
  });

  it("gives a token a symbol from its id", () => {
    expect(
      [1, 9, 10, 35].map((n) => tokenSymbol(token(`t${String(n)}`, "creature", "x", 0, 0))),
    ).toEqual(["1", "9", "A", "Z"]);
    expect(tokenSymbol(token("t99", "creature", "x", 0, 0))).toBe("?");
  });
});
