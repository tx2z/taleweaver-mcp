import { z } from "zod";
import { abilityIdSchema } from "../abilities.js";
import { idSchema, startingEquipmentSchema } from "./common.js";
import { skillIdSchema } from "./skills.js";
import { spellListIdSchema } from "./spells.js";

export const backgroundSchema = z.object({
  id: idSchema,
  name: z.string(),
  /** The three abilities the background's ability score increase can be spread over. */
  abilities: z.array(abilityIdSchema).length(3),
  originFeat: z.object({ feat: idSchema, spellList: spellListIdSchema.optional() }),
  skills: z.array(skillIdSchema).length(2),
  tool: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("fixed"), tool: idSchema }),
    z.object({ kind: z.literal("choice"), group: z.literal("gaming-set") }),
  ]),
  startingEquipment: startingEquipmentSchema,
});
export type Background = z.infer<typeof backgroundSchema>;

export const backgrounds: readonly Background[] = [
  {
    id: "acolyte",
    name: "Acolyte",
    abilities: ["int", "wis", "cha"],
    originFeat: { feat: "magic-initiate", spellList: "cleric" },
    skills: ["insight", "religion"],
    tool: { kind: "fixed", tool: "calligraphers-supplies" },
    startingEquipment: {
      items: [
        { item: "calligraphers-supplies", quantity: 1 },
        { item: "book", quantity: 1, detail: "prayers" },
        { item: "holy-symbol", quantity: 1 },
        { item: "parchment", quantity: 10 },
        { item: "robe", quantity: 1 },
      ],
      gp: 8,
    },
  },
  {
    id: "criminal",
    name: "Criminal",
    abilities: ["dex", "con", "int"],
    originFeat: { feat: "alert" },
    skills: ["sleight-of-hand", "stealth"],
    tool: { kind: "fixed", tool: "thieves-tools" },
    startingEquipment: {
      items: [
        { item: "dagger", quantity: 2 },
        { item: "thieves-tools", quantity: 1 },
        { item: "crowbar", quantity: 1 },
        { item: "pouch", quantity: 2 },
        { item: "travelers-clothes", quantity: 1 },
      ],
      gp: 16,
    },
  },
  {
    id: "sage",
    name: "Sage",
    abilities: ["con", "int", "wis"],
    originFeat: { feat: "magic-initiate", spellList: "wizard" },
    skills: ["arcana", "history"],
    tool: { kind: "fixed", tool: "calligraphers-supplies" },
    startingEquipment: {
      items: [
        { item: "quarterstaff", quantity: 1 },
        { item: "calligraphers-supplies", quantity: 1 },
        { item: "book", quantity: 1, detail: "history" },
        { item: "parchment", quantity: 8 },
        { item: "robe", quantity: 1 },
      ],
      gp: 8,
    },
  },
  {
    id: "soldier",
    name: "Soldier",
    abilities: ["str", "dex", "con"],
    originFeat: { feat: "savage-attacker" },
    skills: ["athletics", "intimidation"],
    tool: { kind: "choice", group: "gaming-set" },
    startingEquipment: {
      items: [
        { item: "spear", quantity: 1 },
        { item: "shortbow", quantity: 1 },
        { item: "arrows", quantity: 20 },
        { item: "gaming-set", quantity: 1 },
        { item: "healers-kit", quantity: 1 },
        { item: "quiver", quantity: 1 },
        { item: "travelers-clothes", quantity: 1 },
      ],
      gp: 14,
    },
  },
];
