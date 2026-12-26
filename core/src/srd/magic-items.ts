import { z } from "zod";
import { idSchema } from "./common.js";
import { effectSchema } from "./effects.js";

export const magicItemRaritySchema = z.enum([
  "common",
  "uncommon",
  "rare",
  "very-rare",
  "legendary",
  "varies",
]);

export const magicItemSchema = z.object({
  id: idSchema,
  name: z.string(),
  category: z.enum(["wondrous-item", "potion", "wand"]),
  rarity: magicItemRaritySchema,
  requiresAttunement: z.boolean(),
  /** Attunement is open only to characters that meet this requirement. */
  attunementRestriction: z.enum(["spellcaster"]).optional(),
  effects: z.array(effectSchema),
});
export type MagicItem = z.infer<typeof magicItemSchema>;

/** Potion of Healing is one SRD entry with four potency variants, each with its own rarity and dice. */
export const magicItems: readonly MagicItem[] = [
  {
    id: "cloak-of-elvenkind",
    name: "Cloak of Elvenkind",
    category: "wondrous-item",
    rarity: "uncommon",
    requiresAttunement: true,
    effects: [{ type: "skill-advantage", skill: "stealth" }],
  },
  {
    id: "boots-of-striding-and-springing",
    name: "Boots of Striding and Springing",
    category: "wondrous-item",
    rarity: "uncommon",
    requiresAttunement: true,
    effects: [{ type: "speed-minimum", feet: 30 }],
  },
  {
    id: "potion-of-healing",
    name: "Potion of Healing",
    category: "potion",
    rarity: "common",
    requiresAttunement: false,
    effects: [{ type: "healing", dice: "2d4+2" }],
  },
  {
    id: "potion-of-healing-greater",
    name: "Potion of Healing (greater)",
    category: "potion",
    rarity: "uncommon",
    requiresAttunement: false,
    effects: [{ type: "healing", dice: "4d4+4" }],
  },
  {
    id: "potion-of-healing-superior",
    name: "Potion of Healing (superior)",
    category: "potion",
    rarity: "rare",
    requiresAttunement: false,
    effects: [{ type: "healing", dice: "8d4+8" }],
  },
  {
    id: "potion-of-healing-supreme",
    name: "Potion of Healing (supreme)",
    category: "potion",
    rarity: "very-rare",
    requiresAttunement: false,
    effects: [{ type: "healing", dice: "10d4+20" }],
  },
  {
    id: "sending-stones",
    name: "Sending Stones",
    category: "wondrous-item",
    rarity: "uncommon",
    requiresAttunement: false,
    effects: [{ type: "grants-spell", spell: "sending", uses: { count: 1, recovery: "dawn" } }],
  },
  {
    id: "feather-token",
    name: "Feather Token",
    category: "wondrous-item",
    rarity: "varies",
    requiresAttunement: false,
    effects: [],
  },
  {
    id: "stone-of-good-luck",
    name: "Stone of Good Luck (Luckstone)",
    category: "wondrous-item",
    rarity: "uncommon",
    requiresAttunement: true,
    effects: [
      { type: "bonus", to: "ability-checks", amount: 1 },
      { type: "bonus", to: "saving-throws", amount: 1 },
    ],
  },
  {
    id: "rope-of-climbing",
    name: "Rope of Climbing",
    category: "wondrous-item",
    rarity: "uncommon",
    requiresAttunement: false,
    effects: [],
  },
  {
    id: "wand-of-wonder",
    name: "Wand of Wonder",
    category: "wand",
    rarity: "rare",
    requiresAttunement: true,
    attunementRestriction: "spellcaster",
    effects: [{ type: "charges", max: 7, regain: "1d6+1", recovery: "dawn" }],
  },
  {
    id: "lantern-of-revealing",
    name: "Lantern of Revealing",
    category: "wondrous-item",
    rarity: "uncommon",
    requiresAttunement: false,
    effects: [],
  },
  {
    id: "helm-of-comprehending-languages",
    name: "Helm of Comprehending Languages",
    category: "wondrous-item",
    rarity: "uncommon",
    requiresAttunement: false,
    effects: [{ type: "grants-spell", spell: "comprehend-languages" }],
  },
];
