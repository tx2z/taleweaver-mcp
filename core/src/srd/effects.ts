import { z } from "zod";
import { abilityIdSchema } from "../abilities.js";
import { conditionIdSchema } from "./conditions.js";
import {
  armorTrainingSchema,
  damageTypeSchema,
  diceSchema,
  idSchema,
  usesSchema,
  weaponTrainingSchema,
} from "./common.js";
import { skillIdSchema } from "./skills.js";

const bonusAmountSchema = z.union([z.int(), z.literal("proficiency-bonus")]);

/**
 * Mechanical effects the rules engine applies. Anything without a number, id or flag the engine needs
 * is left to the rules prose.
 */
export const effectSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("bonus"),
    to: z.enum([
      "ability-checks",
      "saving-throws",
      "initiative",
      "ranged-attack-rolls",
      "armor-class-while-armored",
    ]),
    amount: bonusAmountSchema,
  }),
  z.object({ type: z.literal("hit-point-maximum-per-level"), amount: z.int() }),
  z.object({ type: z.literal("initiative-advantage") }),
  z.object({ type: z.literal("skill-advantage"), skill: skillIdSchema }),
  z.object({ type: z.literal("condition-save-advantage"), condition: conditionIdSchema }),
  z.object({
    type: z.literal("saving-throw-advantage"),
    abilities: z.array(abilityIdSchema).min(1),
  }),
  z.object({ type: z.literal("resistance"), damageType: damageTypeSchema }),
  z.object({ type: z.literal("speed-bonus"), feet: z.int() }),
  z.object({ type: z.literal("speed-minimum"), feet: z.int() }),
  z.object({ type: z.literal("climb-speed-equals-speed") }),
  z.object({ type: z.literal("darkvision"), feet: z.int() }),
  z.object({ type: z.literal("critical-range"), min: z.int().min(2).max(20) }),
  z.object({ type: z.literal("damage-die-floor"), floor: z.int() }),
  z.object({ type: z.literal("reroll-natural-one") }),
  z.object({ type: z.literal("drop-to-one-hit-point") }),
  z.object({ type: z.literal("temporary-hit-points"), amount: bonusAmountSchema }),
  z.object({
    type: z.literal("healing"),
    dice: diceSchema,
    /** Adds the character's level in the class that grants the feature (Second Wind). */
    addsClassLevel: z.boolean().optional(),
  }),
  z.object({ type: z.literal("extra-damage"), dice: diceSchema, damageType: damageTypeSchema }),
  z.object({ type: z.literal("damage-reduction"), dice: diceSchema, plus: abilityIdSchema }),
  z.object({ type: z.literal("breath-weapon"), dice: diceSchema, save: abilityIdSchema }),
  z.object({ type: z.literal("weapon-training"), training: weaponTrainingSchema }),
  z.object({ type: z.literal("armor-training"), training: armorTrainingSchema }),
  z.object({ type: z.literal("cantrips-known"), amount: z.int() }),
  /** Adds the ability modifier (at least `minimum`) to the ability checks made with these skills. */
  z.object({
    type: z.literal("skill-ability-bonus"),
    skills: z.array(skillIdSchema).min(1),
    ability: abilityIdSchema,
    minimum: z.int(),
  }),
  /** Recovers expended spell slots of up to this level, with a combined level of half the class level rounded up. */
  z.object({ type: z.literal("slot-recovery"), maxSlotLevel: z.int().min(1) }),
  z.object({ type: z.literal("grants-spell"), spell: idSchema, uses: usesSchema.optional() }),
  z.object({
    type: z.literal("charges"),
    max: z.int().min(1),
    regain: diceSchema,
    recovery: z.literal("dawn"),
  }),
]);
export type Effect = z.infer<typeof effectSchema>;
