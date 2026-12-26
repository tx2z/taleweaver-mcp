import { z } from "zod";
import { perAbility } from "../abilities.js";
import {
  conditionIdSchema,
  idSchema,
  sizeSchema,
  skillIdSchema,
  spellListIdSchema,
} from "../srd/index.js";
import { portraitSchema } from "./portraits.js";

const MAX_PICKS = 10;
const MAX_SPELLS = 100;

/** Final ability scores, background increase included. */
export const abilityScoresSchema = perAbility(z.int().min(1).max(30), (title) => `${title} score.`);
export type AbilityScores = z.infer<typeof abilityScoresSchema>;

export const spellcastingAbilitySchema = z
  .enum(["int", "wis", "cha"])
  .describe("Spellcasting ability for these spells: int, wis or cha.");

/** The player's picks for a feat: spell list and spells (Magic Initiate), skills and tools (Skilled). */
export const featChoicesSchema = z.object({
  spellList: spellListIdSchema
    .optional()
    .describe("Spell list picked by Magic Initiate: cleric, druid or wizard."),
  spellcastingAbility: spellcastingAbilitySchema.optional(),
  cantrips: z
    .array(idSchema)
    .max(MAX_PICKS)
    .default([])
    .describe("Magic Initiate: two cantrip ids from the spell list."),
  spells: z
    .array(idSchema)
    .max(MAX_PICKS)
    .default([])
    .describe("Magic Initiate: one level 1 spell id from the spell list."),
  skills: z
    .array(skillIdSchema)
    .max(MAX_PICKS)
    .default([])
    .describe("Skilled: skill ids to become proficient in."),
  tools: z
    .array(idSchema)
    .max(MAX_PICKS)
    .default([])
    .describe("Skilled: tool ids to become proficient with."),
});
export type FeatChoices = z.infer<typeof featChoicesSchema>;
export const emptyFeatChoices: FeatChoices = featChoicesSchema.parse({});

export const featSelectionSchema = featChoicesSchema.extend({
  feat: idSchema.describe("Origin feat id."),
});

export const speciesChoicesSchema = z.object({
  id: idSchema.describe("Species id, e.g. dwarf, elf, human."),
  size: sizeSchema.optional().describe("Size, required only for species that offer two sizes."),
  lineage: idSchema
    .optional()
    .describe("Lineage, ancestry or legacy option id, for species that have them."),
  lineageCantrip: idSchema
    .optional()
    .describe("Cantrip id that replaces the lineage cantrip, when the lineage allows swapping it."),
  spellcastingAbility: spellcastingAbilitySchema
    .optional()
    .describe("Spellcasting ability for lineage spells (Elf, Gnome, Tiefling): int, wis or cha."),
  skill: skillIdSchema
    .optional()
    .describe("Skill id picked with Keen Senses (Elf) or Skillful (Human)."),
  feat: featSelectionSchema
    .optional()
    .describe("Origin feat picked with Versatile (Human), with its own choices."),
});

export const backgroundChoicesSchema = z.object({
  id: idSchema.describe("Background id: acolyte, criminal, sage or soldier."),
  tool: idSchema
    .optional()
    .describe("Gaming set id picked by backgrounds that offer a tool choice (e.g. dice-set)."),
  feat: featChoicesSchema
    .prefault({})
    .describe("Choices for the background's origin feat (Magic Initiate, Skilled)."),
});

const spellIdsSchema = z.array(idSchema).max(MAX_SPELLS);

export const characterSpellsSchema = z.object({
  cantrips: spellIdsSchema
    .default([])
    .describe("Class cantrip ids known; ids come from lookup spell-lists."),
  prepared: spellIdsSchema
    .default([])
    .describe(
      "Level 1+ spell ids prepared (ids come from lookup spell-lists); spells the class always prepares are added automatically.",
    ),
  spellbook: spellIdsSchema
    .default([])
    .describe(
      "Wizard spellbook spell ids (ids come from lookup spell-lists), excluding spells added by subclass features. Other classes leave it empty.",
    ),
});
export type CharacterSpells = z.infer<typeof characterSpellsSchema>;

/** New spell lists that replace the stored ones; a list that is left out stays as it is. */
export const spellsPatchSchema = z.object({
  cantrips: spellIdsSchema.optional().describe("Full cantrip list; omit to keep the current one."),
  prepared: spellIdsSchema
    .optional()
    .describe("Full prepared spell list; omit to keep the current one."),
  spellbook: spellIdsSchema
    .optional()
    .describe("Full Wizard spellbook; omit to keep the current one."),
});

export function mergeSpells(
  current: CharacterSpells,
  patch: z.output<typeof spellsPatchSchema>,
): CharacterSpells {
  return {
    cantrips: patch.cantrips ?? current.cantrips,
    prepared: patch.prepared ?? current.prepared,
    spellbook: patch.spellbook ?? current.spellbook,
  };
}

export const inventoryEntrySchema = z.object({
  /** SRD equipment id or a pack item id. */
  id: idSchema,
  name: z.string().trim().min(1),
  /** SRD item whose mechanics apply; when omitted, `id` is used if it is an SRD item. */
  srd: idSchema.optional(),
  quantity: z.int().min(1).default(1),
  equipped: z.boolean().default(false),
  attuned: z.boolean().default(false),
});
export type InventoryEntry = z.infer<typeof inventoryEntrySchema>;

export const coinsSchema = z.object({
  cp: z.int().min(0).default(0),
  sp: z.int().min(0).default(0),
  ep: z.int().min(0).default(0),
  gp: z.int().min(0).default(0),
  pp: z.int().min(0).default(0),
});

/** Death saving throws needed for the third success (Stable) or the third failure (dead). */
export const deathSaveTarget = 3;

/** Stable: 0 Hit Points, Unconscious, no death saves until damaged; the counts are reset. */
export const deathSavesSchema = z.object({
  successes: z
    .int()
    .min(0)
    .max(deathSaveTarget - 1)
    .default(0),
  failures: z.int().min(0).max(deathSaveTarget).default(0),
  stable: z.boolean().default(false),
});
export type DeathSaves = z.infer<typeof deathSavesSchema>;
export const emptyDeathSaves: DeathSaves = deathSavesSchema.parse({});

/** Key of the `featureUses` entry that tracks the charges or free casts of an inventory item. */
export const itemUseId = (inventoryId: string): string => `item:${inventoryId}`;

/**
 * The stored character: player choices and mutable play state only. Everything computable from the SRD
 * (modifiers, AC, proficiencies, Hit Point maximum, slot maxima, use maxima) is derived by `deriveSheet`.
 */
export const characterSheetSchema = z.object({
  name: z.string().trim().min(1),
  playerName: z.string().trim().min(1),
  species: speciesChoicesSchema,
  class: idSchema,
  subclass: idSchema.optional(),
  /** Look chosen by the player, a number of the portrait gallery; without it the web shows the species and class look. */
  portrait: portraitSchema.optional(),
  level: z.int().min(1).max(3),
  xp: z.int().min(0).default(0),
  background: backgroundChoicesSchema,
  abilities: abilityScoresSchema,
  /** Skills picked from the class list. */
  skills: z.array(skillIdSchema).default([]),
  /** Picks for class and subclass feature choices, by feature id: fighting style feat, divine order, expertise skills, extra spellbook spells. */
  featureChoices: z.record(idSchema, z.array(idSchema)).default({}),
  weaponMasteries: z.array(idSchema).default([]),
  spells: characterSpellsSchema.prefault({}),
  hp: z.object({ current: z.int().min(0), temp: z.int().min(0).default(0) }),
  deathSaves: deathSavesSchema.prefault({}),
  hitDiceSpent: z.int().min(0).default(0),
  /** Active conditions other than Exhaustion, which has its own level. */
  conditions: z.array(conditionIdSchema.exclude(["exhaustion"])).default([]),
  exhaustion: z.int().min(0).max(6).default(0),
  inventory: z.array(inventoryEntrySchema).default([]),
  coins: coinsSchema.prefault({}),
  /** Expended uses by feature id, `lineage:<spell>`, `magic-initiate:<list>:<spell>` or `item:<inventory id>`. */
  featureUses: z.record(z.string(), z.int().min(0)).default({}),
  /** Expended spell slots; index 0 is spell level 1. */
  spellSlotsUsed: z.array(z.int().min(0)).default([]),
});
export type CharacterSheet = z.infer<typeof characterSheetSchema>;
export type CharacterSheetInput = z.input<typeof characterSheetSchema>;
