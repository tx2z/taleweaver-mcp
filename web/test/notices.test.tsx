import type { D20Breakdown, EventRecord } from "@taleweaver/core";
import { expect, it } from "vitest";
import { rollTone } from "../src/lib/feed";
import { stringsFor } from "../src/lib/i18n";
import { noticeFor, noticesFor } from "../src/lib/notices";

const es = stringsFor("es");
const en = stringsFor("en");

const d20 = (patch: Partial<D20Breakdown>): D20Breakdown => ({
  kind: "ability_check",
  mode: "none",
  rolls: [10],
  die: 10,
  modifiers: [],
  total: 10,
  ...patch,
});

it("tones a roll: none without a difficulty, gold on a critical hit, red on a failure, orange on an exact hit, green otherwise", () => {
  expect(rollTone(d20({ total: 19 }))).toBeUndefined();
  expect(
    rollTone(
      d20({ dc: 15, total: 25, die: 20, critical: "hit", outcome: "success" }),
    ),
  ).toBe("critical");
  expect(rollTone(d20({ dc: 15, total: 9, outcome: "failure" }))).toBe(
    "failure",
  );
  expect(rollTone(d20({ dc: 15, total: 15, outcome: "success" }))).toBe(
    "close",
  );
  expect(rollTone(d20({ dc: 15, total: 19, outcome: "success" }))).toBe(
    "success",
  );
});

it("tones a natural 1 that equals the difficulty as a failure, not as a close call", () => {
  expect(
    rollTone(
      d20({ dc: 15, total: 15, die: 1, critical: "miss", outcome: "failure" }),
    ),
  ).toBe("failure");
});

let n = 0;
const stamp = (seconds: number) =>
  new Date(Date.UTC(2026, 11, 1, 10, 0, seconds)).toISOString();
const change = (
  seconds: number,
  characterName: string,
  changes: {
    type: string;
    text: string;
    amount?: number;
    ref?: string;
    name?: string;
  }[],
): EventRecord => {
  n += 1;
  return {
    id: `c${String(n)}`,
    type: "character_change",
    createdAt: stamp(seconds),
    payload: {
      characterId: characterName.toLowerCase(),
      characterName,
      changes,
    },
  } as EventRecord;
};

const check = (breakdown: D20Breakdown): EventRecord => ({
  id: "k1",
  type: "check",
  createdAt: stamp(0),
  payload: {
    characterId: "b",
    characterName: "Borrelium",
    label: "Strength (Athletics) check",
    breakdown,
  },
});

it("writes checks, rolls, changes, puzzles, map reveals and saves in the campaign language", () => {
  expect(
    noticeFor(check(d20({ total: 19, dc: 15, outcome: "success" })), es),
  ).toEqual({
    text: "Borrelium · Atletismo (Fuerza) · 19 ✓",
    tone: "success",
  });
  expect(
    noticeFor(
      check(
        d20({
          total: 20,
          die: 20,
          dc: 15,
          critical: "hit",
          outcome: "success",
        }),
      ),
      es,
    )?.text,
  ).toBe("Borrelium · Atletismo (Fuerza) · 20 ✓ · ¡20 natural!");
  const roll = {
    id: "r1",
    type: "roll",
    createdAt: stamp(1),
    payload: {
      reason: "Dado de la Sombra",
      breakdown: {
        kind: "dice",
        expression: "1d8",
        terms: [],
        total: 7,
        critical: false,
      },
    },
  } as EventRecord;
  expect(noticeFor(roll, es)).toEqual({
    text: "Dado de la Sombra · 7",
    tone: undefined,
  });
  expect(
    noticeFor(
      change(2, "Ponpello", [{ type: "damage", text: "x", amount: -4 }]),
      es,
    )?.text,
  ).toBe("Ponpello -4 PG");
  expect(
    noticeFor(
      change(2, "Ponpello", [{ type: "heal", text: "x", amount: 6 }]),
      es,
    )?.text,
  ).toBe("Ponpello +6 PG");
  const legacy = (type: "damage" | "heal" | "temp_hp", text: string) =>
    noticeFor(change(2, "Ponpello", [{ type, text: `Ponpello: ${text}` }]), es)
      ?.text;
  expect(legacy("damage", "1d6 (5) + 2 = 7 necrotic damage: HP 2/9")).toBe(
    "Ponpello -7 PG",
  );
  expect(
    legacy("damage", "4 slashing damage, 2 absorbed by temporary HP: HP 5/9"),
  ).toBe("Ponpello -4 PG");
  expect(
    legacy("damage", "8 fire damage halved to 4 by resistance: HP 5/9"),
  ).toBe("Ponpello -4 PG");
  expect(legacy("heal", "1d8 (3) + 2 = 5: healed 5 (HP 9/9)")).toBe(
    "Ponpello +5 PG",
  );
  expect(legacy("temp_hp", "6 temporary HP")).toBe("Ponpello +6 PG temporales");
  expect(
    noticeFor(
      change(2, "Marcurio", [
        { type: "item_add", text: "x", ref: "longsword" },
      ]),
      es,
    )?.text,
  ).toBe("Marcurio recibe Espada larga");
  expect(
    noticeFor(
      change(2, "Borrelium", [{ type: "coins", text: "x", amount: 10 }]),
      es,
    )?.text,
  ).toBe("Borrelium gana 10 monedas de oro");
  expect(
    noticeFor(
      change(2, "Ponpello", [
        { type: "condition_add", text: "x", ref: "poisoned" },
      ]),
      es,
    )?.text,
  ).toBe("Ponpello sufre envenenado");
  expect(
    noticeFor(
      change(2, "Borrelium", [{ type: "level_up", text: "x", amount: 2 }]),
      es,
    ),
  ).toEqual({
    text: "¡Borrelium sube a nivel 2!",
    tone: "critical",
  });
  expect(
    noticeFor(
      change(2, "Marcurio", [
        {
          type: "xp",
          text: "Marcurio: +100 XP (total 150); level 2 needs 300 XP (150 more)",
        },
        {
          type: "level_up",
          text: "Marcurio: level 2 Fighter: Hit Point maximum +7 (now 19)",
        },
      ]),
      es,
    )?.text,
  ).toBe("Marcurio gana +100 XP; ¡Marcurio sube a nivel 2!");
  expect(
    noticeFor(
      change(2, "Ponpello", [{ type: "heal", text: "x", amount: 6 }]),
      en,
    )?.text,
  ).toBe("Ponpello +6 HP");
  const puzzle = {
    id: "p",
    type: "puzzle",
    createdAt: stamp(3),
    payload: { puzzleId: "a", action: "attempt_correct" },
  };
  expect(noticeFor(puzzle as EventRecord, es)).toEqual({
    text: "Acertijo a: respuesta correcta",
    tone: "success",
  });
  const reveal = {
    id: "m",
    type: "map",
    createdAt: stamp(4),
    payload: { text: "moved", revealed: ["Jardín"] },
  };
  expect(noticeFor(reveal as EventRecord, es)?.text).toBe("Nueva zona: Jardín");
  expect(
    noticeFor(
      { ...reveal, payload: { text: "Lyra moved to 3,4" } } as EventRecord,
      es,
    ),
  ).toBeUndefined();
  expect(
    noticeFor({ type: "recap", createdAt: stamp(5), payload: { n: 1 } }, es)
      ?.text,
  ).toBe("Partida guardada");
});

it("keeps the stored text for a change without structured fields", () => {
  const old = change(2, "Ponpello", [
    {
      type: "damage",
      text: "Ponpello: massive damage, Ponpello dies instantly",
    },
  ]);
  expect(noticeFor(old, es)?.text).toBe(
    "Ponpello: massive damage, Ponpello dies instantly",
  );
});

it("groups equal XP gains of different characters within 3 seconds into one party notice", () => {
  const xp = (seconds: number, name: string, amount = 50) =>
    change(seconds, name, [{ type: "xp", text: "x", amount }]);
  const events = [
    xp(12, "Marcurio"),
    xp(11, "Ponpello"),
    xp(10, "Borrelium"),
    xp(2, "Borrelium"),
    xp(1, "Ponpello", 20),
  ];
  const notices = noticesFor(events, es);
  expect(notices.map((notice) => notice.text)).toEqual([
    "El grupo gana +50 XP",
    "Borrelium gana +50 XP",
    "Ponpello gana +20 XP",
  ]);
  expect(notices[0]?.id).toBe(events[0]?.id);
});

it("writes the remaining changes in the campaign language from their structured fields", () => {
  const text = (changes: Parameters<typeof change>[2], t = es) =>
    noticeFor(change(2, "Lyra", changes), t);
  expect(
    text([{ type: "use_feature", text: "x", ref: "second-wind" }])?.text,
  ).toBe("Lyra usa Tomar aliento");
  expect(
    text([{ type: "restore_feature", text: "x", ref: "lineage:faerie-fire" }])
      ?.text,
  ).toBe("Lyra recupera Fuego feérico");
  expect(
    text([{ type: "use_feature", text: "x", ref: "second-wind" }], en)?.text,
  ).toBe("Lyra uses Second Wind");
  expect(text([{ type: "spend_slot", text: "x", amount: 2 }])?.text).toBe(
    "Lyra gasta un espacio de conjuro de nivel 2",
  );
  expect(text([{ type: "arcane_recovery", text: "x" }])?.text).toBe(
    "Lyra recupera espacios de conjuro",
  );
  expect(text([{ type: "set_spells", text: "x" }])?.text).toBe(
    "Lyra cambia sus conjuros",
  );
  expect(text([{ type: "set_portrait", text: "x" }])?.text).toBe(
    "Lyra cambia de aspecto",
  );
  expect(text([{ type: "stabilize", text: "x" }])).toEqual({
    text: "Lyra está estable",
    tone: "success",
  });
  expect(text([{ type: "death_save", text: "x", ref: "failure" }])).toEqual({
    text: "Lyra falla una salvación contra la muerte",
    tone: "failure",
  });
  expect(text([{ type: "death_save", text: "x", ref: "revived" }])?.tone).toBe(
    "success",
  );
  expect(text([{ type: "short_rest", text: "x" }])?.text).toBe(
    "Descanso corto",
  );
  expect(
    text([{ type: "create", text: "Lyra created: Elf Wizard 1" }])?.text,
  ).toBe("Lyra se une al grupo");
  expect(
    text([{ type: "attune", text: "x", ref: "cloak-of-elvenkind" }])?.text,
  ).toBe("Lyra se sintoniza con Capa élfica");
  expect(text([{ type: "exhaustion", text: "x", amount: 2 }])?.text).toBe(
    "Lyra: agotamiento 2",
  );
});

it("keeps the stored text of a change that names something outside the rules", () => {
  const custom = change(2, "Lyra", [
    { type: "item_add", text: "Lyra: got Daga del abuelo", ref: "gift" },
  ]);
  expect(noticeFor(custom, es)?.text).toBe("Lyra: got Daga del abuelo");
  const feature = change(2, "Lyra", [
    { type: "use_feature", text: "Lyra: used Moon Dance", ref: "moon-dance" },
  ]);
  expect(noticeFor(feature, es)?.text).toBe("Lyra: used Moon Dance");
});

it("names the zones of a map event with the labels of the event's own map", () => {
  const labels = {
    zone: (zone: string, mapId: string | undefined) =>
      mapId === "old" ? `${zone} (old)` : `${zone} (current)`,
    map: (mapId: string) => `Map ${mapId}`,
  };
  const reveal = (payload: object) => ({
    id: "m",
    type: "map",
    createdAt: stamp(4),
    payload: { text: "m", ...payload },
  });
  expect(
    noticeFor(
      reveal({ revealed: ["Garden", "Well"], mapId: "old" }) as EventRecord,
      es,
      labels,
    )?.text,
  ).toBe("Nueva zona: Garden (old), Well (old)");
  expect(
    noticeFor(reveal({ revealed: ["Garden"] }) as EventRecord, es, labels)
      ?.text,
  ).toBe("Nueva zona: Garden (current)");
});

it("shows one notice naming the map for a load instead of the list of its zones", () => {
  const labels = {
    zone: (zone: string) => zone,
    map: (mapId: string) => `Map ${mapId}`,
  };
  const load = {
    id: "m",
    type: "map",
    createdAt: stamp(4),
    payload: {
      text: "m",
      revealed: ["Garden", "Well"],
      mapId: "world",
      loaded: true,
    },
  };
  expect(noticeFor(load as EventRecord, es, labels)?.text).toBe(
    "Nuevo mapa: Map world",
  );
  expect(noticeFor(load as EventRecord, en, labels)?.text).toBe(
    "New map: Map world",
  );
});

it("names an item change by its stored name, translating SRD names and variants and keeping the others", () => {
  const text = (changes: Parameters<typeof change>[2]) =>
    noticeFor(change(2, "Borrelium", changes), es)?.text;
  expect(text([{ type: "item_add", text: "x", name: "Cuerda" }])).toBe(
    "Borrelium recibe Cuerda",
  );
  expect(
    text([
      {
        type: "item_add",
        text: "x",
        ref: "arcane-focus",
        name: "Arcane Focus (quarterstaff)",
      },
    ]),
  ).toBe("Borrelium recibe Foco arcano (bastón)");
  expect(
    text([{ type: "equip", text: "x", ref: "longsword", name: "Longsword" }]),
  ).toBe("Borrelium se equipa Espada larga");
});

it("reads the English text of old item and condition changes that carry no structured fields", () => {
  const old = (type: string, body: string) =>
    noticeFor(
      change(2, "Borrelium", [{ type, text: `Borrelium: ${body}` }]),
      es,
    )?.text;
  expect(old("item_add", "added 1 Trozo de sello roto")).toBe(
    "Borrelium recibe Trozo de sello roto",
  );
  expect(old("item_add", "added 2 Longsword (now 3)")).toBe(
    "Borrelium recibe Espada larga",
  );
  expect(old("item_remove", "removed 1 Rope (2 left)")).toBe(
    "Borrelium pierde Cuerda",
  );
  expect(old("equip", "equipped Shield")).toBe("Borrelium se equipa Escudo");
  expect(old("unequip", "unequipped Shield")).toBe("Borrelium guarda Escudo");
  expect(old("attune", "attuned to Cloak of Elvenkind")).toBe(
    "Borrelium se sintoniza con Capa élfica",
  );
  expect(old("unattune", "ended attunement with Cloak of Elvenkind")).toBe(
    "Borrelium deja de estar sintonizado con Capa élfica",
  );
  expect(old("condition_add", "gained poisoned")).toBe(
    "Borrelium sufre envenenado",
  );
  expect(old("condition_remove", "lost poisoned")).toBe(
    "Borrelium deja de sufrir envenenado",
  );
  expect(old("condition_add", "already has poisoned")).toBe(
    "Borrelium: already has poisoned",
  );
});
