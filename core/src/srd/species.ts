import { z } from "zod";
import { abilityIdSchema } from "../abilities.js";
import { idSchema, usesSchema, type DamageType } from "./common.js";
import { effectSchema, type Effect } from "./effects.js";
import { skillIdSchema } from "./skills.js";
import { spellListIdSchema } from "./spells.js";

export const sizeSchema = z.enum(["small", "medium"]);

export const traitChoiceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("skill"), from: z.array(skillIdSchema).optional() }),
  z.object({ kind: z.literal("origin-feat") }),
]);

export const traitSchema = z.object({
  id: idSchema,
  name: z.string(),
  uses: usesSchema.optional(),
  effects: z.array(effectSchema).optional(),
  choice: traitChoiceSchema.optional(),
  /** Cantrips the trait always grants. */
  cantrips: z.array(idSchema).optional(),
});

/** A spell granted by a lineage option, available from `characterLevel`. */
export const lineageSpellSchema = z.object({
  spell: idSchema,
  characterLevel: z.int().min(1),
  uses: usesSchema.optional(),
});

export const lineageOptionSchema = z.object({
  id: idSchema,
  name: z.string(),
  cantrips: z.array(idSchema).optional(),
  /** The granted cantrip can be swapped for one from this list after a Long Rest. */
  cantripReplaceableFrom: spellListIdSchema.optional(),
  spells: z.array(lineageSpellSchema).optional(),
  effects: z.array(effectSchema).optional(),
  uses: usesSchema.optional(),
});
export type LineageOption = z.infer<typeof lineageOptionSchema>;

export const speciesSchema = z.object({
  id: idSchema,
  name: z.string(),
  /** One size, or two when the player chooses. */
  sizes: z.array(sizeSchema).min(1),
  speed: z.int(),
  darkvision: z.int().optional(),
  traits: z.array(traitSchema),
  /** The trait whose options are the lineage, ancestry or legacy; the character picks one option. */
  lineage: z
    .object({
      traitId: idSchema,
      options: z.array(lineageOptionSchema).min(2),
      /** Spellcasting ability choices for the lineage's spells. */
      spellcastingAbilities: z.array(abilityIdSchema).optional(),
    })
    .optional(),
});
export type Species = z.infer<typeof speciesSchema>;

const casterAbilities = ["int", "wis", "cha"] as const;
const levelThreeSpell = (spell: string) => ({
  spell,
  characterLevel: 3,
  uses: { count: 1, recovery: "long-rest" } as const,
});

const dragons: readonly [string, string, DamageType][] = [
  ["black", "Black", "acid"],
  ["blue", "Blue", "lightning"],
  ["brass", "Brass", "fire"],
  ["bronze", "Bronze", "lightning"],
  ["copper", "Copper", "acid"],
  ["gold", "Gold", "fire"],
  ["green", "Green", "poison"],
  ["red", "Red", "fire"],
  ["silver", "Silver", "cold"],
  ["white", "White", "cold"],
];

const proficiencyBonusUses = { count: "proficiency-bonus", recovery: "long-rest" } as const;

const giantOption = (id: string, name: string, effects?: Effect[]): LineageOption => ({
  id,
  name,
  ...(effects === undefined ? {} : { effects }),
});

export const species: readonly Species[] = [
  {
    id: "dragonborn",
    name: "Dragonborn",
    sizes: ["medium"],
    speed: 30,
    darkvision: 60,
    traits: [
      { id: "draconic-ancestry", name: "Draconic Ancestry" },
      {
        id: "breath-weapon",
        name: "Breath Weapon",
        uses: proficiencyBonusUses,
        effects: [{ type: "breath-weapon", dice: "1d10", save: "dex" }],
      },
      { id: "damage-resistance", name: "Damage Resistance" },
    ],
    lineage: {
      traitId: "draconic-ancestry",
      options: dragons.map(([id, name, damageType]) => ({
        id: `${id}-dragon`,
        name: `${name} Dragon`,
        effects: [{ type: "resistance", damageType }],
      })),
    },
  },
  {
    id: "dwarf",
    name: "Dwarf",
    sizes: ["medium"],
    speed: 30,
    darkvision: 120,
    traits: [
      {
        id: "dwarven-resilience",
        name: "Dwarven Resilience",
        effects: [
          { type: "resistance", damageType: "poison" },
          { type: "condition-save-advantage", condition: "poisoned" },
        ],
      },
      {
        id: "dwarven-toughness",
        name: "Dwarven Toughness",
        effects: [{ type: "hit-point-maximum-per-level", amount: 1 }],
      },
      { id: "stonecunning", name: "Stonecunning", uses: proficiencyBonusUses },
    ],
  },
  {
    id: "elf",
    name: "Elf",
    sizes: ["medium"],
    speed: 30,
    darkvision: 60,
    traits: [
      { id: "elven-lineage", name: "Elven Lineage" },
      {
        id: "fey-ancestry",
        name: "Fey Ancestry",
        effects: [{ type: "condition-save-advantage", condition: "charmed" }],
      },
      {
        id: "keen-senses",
        name: "Keen Senses",
        choice: { kind: "skill", from: ["insight", "perception", "survival"] },
      },
      { id: "trance", name: "Trance" },
    ],
    lineage: {
      traitId: "elven-lineage",
      spellcastingAbilities: [...casterAbilities],
      options: [
        {
          id: "drow",
          name: "Drow",
          cantrips: ["dancing-lights"],
          spells: [levelThreeSpell("faerie-fire")],
          effects: [{ type: "darkvision", feet: 120 }],
        },
        {
          id: "high-elf",
          name: "High Elf",
          cantrips: ["prestidigitation"],
          cantripReplaceableFrom: "wizard",
          spells: [levelThreeSpell("detect-magic")],
        },
        {
          id: "wood-elf",
          name: "Wood Elf",
          cantrips: ["druidcraft"],
          spells: [levelThreeSpell("longstrider")],
          effects: [{ type: "speed-bonus", feet: 5 }],
        },
      ],
    },
  },
  {
    id: "gnome",
    name: "Gnome",
    sizes: ["small"],
    speed: 30,
    darkvision: 60,
    traits: [
      {
        id: "gnomish-cunning",
        name: "Gnomish Cunning",
        effects: [{ type: "saving-throw-advantage", abilities: ["int", "wis", "cha"] }],
      },
      { id: "gnomish-lineage", name: "Gnomish Lineage" },
    ],
    lineage: {
      traitId: "gnomish-lineage",
      spellcastingAbilities: [...casterAbilities],
      options: [
        {
          id: "forest-gnome",
          name: "Forest Gnome",
          cantrips: ["minor-illusion"],
          spells: [{ spell: "speak-with-animals", characterLevel: 1, uses: proficiencyBonusUses }],
        },
        { id: "rock-gnome", name: "Rock Gnome", cantrips: ["mending", "prestidigitation"] },
      ],
    },
  },
  {
    id: "goliath",
    name: "Goliath",
    sizes: ["medium"],
    speed: 35,
    traits: [
      { id: "giant-ancestry", name: "Giant Ancestry", uses: proficiencyBonusUses },
      { id: "powerful-build", name: "Powerful Build" },
    ],
    lineage: {
      traitId: "giant-ancestry",
      options: [
        giantOption("clouds-jaunt", "Cloud's Jaunt (Cloud Giant)"),
        giantOption("fires-burn", "Fire's Burn (Fire Giant)", [
          { type: "extra-damage", dice: "1d10", damageType: "fire" },
        ]),
        giantOption("frosts-chill", "Frost's Chill (Frost Giant)", [
          { type: "extra-damage", dice: "1d6", damageType: "cold" },
        ]),
        giantOption("hills-tumble", "Hill's Tumble (Hill Giant)"),
        giantOption("stones-endurance", "Stone's Endurance (Stone Giant)", [
          { type: "damage-reduction", dice: "1d12", plus: "con" },
        ]),
        giantOption("storms-thunder", "Storm's Thunder (Storm Giant)", [
          { type: "extra-damage", dice: "1d8", damageType: "thunder" },
        ]),
      ],
    },
  },
  {
    id: "halfling",
    name: "Halfling",
    sizes: ["small"],
    speed: 30,
    traits: [
      {
        id: "brave",
        name: "Brave",
        effects: [{ type: "condition-save-advantage", condition: "frightened" }],
      },
      { id: "halfling-nimbleness", name: "Halfling Nimbleness" },
      { id: "luck", name: "Luck", effects: [{ type: "reroll-natural-one" }] },
      { id: "naturally-stealthy", name: "Naturally Stealthy" },
    ],
  },
  {
    id: "human",
    name: "Human",
    sizes: ["small", "medium"],
    speed: 30,
    traits: [
      { id: "resourceful", name: "Resourceful" },
      { id: "skillful", name: "Skillful", choice: { kind: "skill" } },
      { id: "versatile", name: "Versatile", choice: { kind: "origin-feat" } },
    ],
  },
  {
    id: "orc",
    name: "Orc",
    sizes: ["medium"],
    speed: 30,
    darkvision: 120,
    traits: [
      {
        id: "adrenaline-rush",
        name: "Adrenaline Rush",
        uses: { count: "proficiency-bonus", recovery: "short-or-long-rest" },
        effects: [{ type: "temporary-hit-points", amount: "proficiency-bonus" }],
      },
      {
        id: "relentless-endurance",
        name: "Relentless Endurance",
        uses: { count: 1, recovery: "long-rest" },
        effects: [{ type: "drop-to-one-hit-point" }],
      },
    ],
  },
  {
    id: "tiefling",
    name: "Tiefling",
    sizes: ["small", "medium"],
    speed: 30,
    darkvision: 60,
    traits: [
      { id: "fiendish-legacy", name: "Fiendish Legacy" },
      { id: "otherworldly-presence", name: "Otherworldly Presence", cantrips: ["thaumaturgy"] },
    ],
    lineage: {
      traitId: "fiendish-legacy",
      spellcastingAbilities: [...casterAbilities],
      options: [
        {
          id: "abyssal",
          name: "Abyssal",
          cantrips: ["poison-spray"],
          spells: [levelThreeSpell("ray-of-sickness")],
          effects: [{ type: "resistance", damageType: "poison" }],
        },
        {
          id: "chthonic",
          name: "Chthonic",
          cantrips: ["chill-touch"],
          spells: [levelThreeSpell("false-life")],
          effects: [{ type: "resistance", damageType: "necrotic" }],
        },
        {
          id: "infernal",
          name: "Infernal",
          cantrips: ["fire-bolt"],
          spells: [levelThreeSpell("hellish-rebuke")],
          effects: [{ type: "resistance", damageType: "fire" }],
        },
      ],
    },
  },
];
