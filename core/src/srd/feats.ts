import { z } from "zod";
import { idSchema } from "./common.js";
import { effectSchema } from "./effects.js";
import { spellListIdSchema } from "./spells.js";

export const featChoiceSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("spell-list"),
    lists: z.array(spellListIdSchema).min(1),
    cantrips: z.int(),
    level1Spells: z.int(),
  }),
  z.object({ kind: z.literal("skill-or-tool-proficiencies"), count: z.int() }),
]);

export const featSchema = z.object({
  id: idSchema,
  name: z.string(),
  category: z.enum(["origin", "fighting-style"]),
  effects: z.array(effectSchema),
  choice: featChoiceSchema.optional(),
});
export type Feat = z.infer<typeof featSchema>;

export const feats: readonly Feat[] = [
  {
    id: "alert",
    name: "Alert",
    category: "origin",
    effects: [{ type: "bonus", to: "initiative", amount: "proficiency-bonus" }],
  },
  {
    id: "magic-initiate",
    name: "Magic Initiate",
    category: "origin",
    effects: [],
    choice: {
      kind: "spell-list",
      lists: ["cleric", "druid", "wizard"],
      cantrips: 2,
      level1Spells: 1,
    },
  },
  { id: "savage-attacker", name: "Savage Attacker", category: "origin", effects: [] },
  {
    id: "skilled",
    name: "Skilled",
    category: "origin",
    effects: [],
    choice: { kind: "skill-or-tool-proficiencies", count: 3 },
  },
  {
    id: "archery",
    name: "Archery",
    category: "fighting-style",
    effects: [{ type: "bonus", to: "ranged-attack-rolls", amount: 2 }],
  },
  {
    id: "defense",
    name: "Defense",
    category: "fighting-style",
    effects: [{ type: "bonus", to: "armor-class-while-armored", amount: 1 }],
  },
  {
    id: "great-weapon-fighting",
    name: "Great Weapon Fighting",
    category: "fighting-style",
    effects: [{ type: "damage-die-floor", floor: 3 }],
  },
  {
    id: "two-weapon-fighting",
    name: "Two-Weapon Fighting",
    category: "fighting-style",
    effects: [],
  },
];
