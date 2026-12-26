import { z } from "zod";
import { abilityIdSchema, perAbility } from "../abilities.js";
import { modifierSchema } from "../d20.js";
import {
  armorTrainingSchema,
  conditionIdSchema,
  damageTypeSchema,
  diceSchema,
  idSchema,
  sizeSchema,
  skillIdSchema,
  usesRecoverySchema,
  weaponMasterySchema,
  weaponPropertySchema,
  weaponTrainingSchema,
  type Uses,
} from "../srd/index.js";
import { deathSavesSchema } from "./sheet.js";

/** The kinds of d20 test a character can be asked to make. */
export const testKindSchema = z.enum(["ability", "skill", "save", "attack", "initiative"]);
export type TestKind = z.infer<typeof testKindSchema>;

export type ModifierPart = z.infer<typeof modifierSchema>;

/** A total and the labeled parts that add up to it, ready for a d20 test breakdown. */
const breakdownShape = { modifier: z.int(), parts: z.array(modifierSchema) };

const namedRef = z.object({ id: idSchema, name: z.string() });

/** A source of Advantage or Disadvantage and the d20 tests it applies to. */
export const rollEffectSchema = z.object({
  source: z.string(),
  mode: z.enum(["advantage", "disadvantage"]),
  tests: z.array(testKindSchema).min(1),
  /** Applies only when the ability used by the test is one of these. */
  abilities: z.array(abilityIdSchema).optional(),
  /** Applies only to this skill. */
  skill: skillIdSchema.optional(),
  /** Applies only to saving throws made against this condition. */
  against: conditionIdSchema.optional(),
});
export type RollEffect = z.infer<typeof rollEffectSchema>;

export const derivedAttackSchema = z.object({
  /** Inventory entry id, or `unarmed-strike`. */
  id: idSchema,
  name: z.string(),
  ability: abilityIdSchema,
  proficient: z.boolean(),
  ...breakdownShape,
  damage: z.object({ dice: diceSchema, modifier: z.int(), type: damageTypeSchema }),
  /** Damage dice when wielded with two hands (Versatile). */
  versatileDice: diceSchema.optional(),
  properties: z.array(weaponPropertySchema),
  range: z.object({ normal: z.int(), long: z.int() }).optional(),
  mastery: weaponMasterySchema.optional(),
  /** Set when the weapon needs ammunition the character carries none of, e.g. `needs Arrows; none carried`. */
  missingAmmunition: z.string().optional(),
  /** Lowest natural d20 that is a Critical Hit. */
  criticalRange: z.int().min(2).max(20),
  /** Damage dice below this value count as this value (Great Weapon Fighting, two-handed). */
  damageDieFloor: z.int().optional(),
});
export type DerivedAttack = z.infer<typeof derivedAttackSchema>;

export const derivedSpellSchema = z.object({
  id: idSchema,
  name: z.string(),
  level: z.int().min(0),
  /** Where the spell comes from, e.g. `Wizard`, `High Elf`, `Magic Initiate (cleric)`. */
  origin: z.string(),
  ability: abilityIdSchema,
  saveDc: z.int(),
  attack: z.object({ type: z.enum(["melee", "ranged"]), ...breakdownShape }).optional(),
  /** Ability of the saving throw the spell forces. */
  save: abilityIdSchema.optional(),
  alwaysPrepared: z.boolean(),
  /** Feature use that tracks free casts of this spell. */
  usesId: z.string().optional(),
});
export type DerivedSpell = z.infer<typeof derivedSpellSchema>;

export const derivedFeatureUseSchema = z.object({
  id: z.string(),
  name: z.string(),
  source: z.string(),
  max: z.int(),
  used: z.int(),
  remaining: z.int(),
  recovery: usesRecoverySchema,
});
export type DerivedFeatureUse = z.infer<typeof derivedFeatureUseSchema>;

/** What grants limited uses: the feature, spell or item they belong to and how many there are. */
export type UseSource = Pick<DerivedFeatureUse, "id" | "name" | "source"> & { uses: Uses };

export const derivedFeatureSchema = z.object({
  id: z.string(),
  name: z.string(),
  source: z.string(),
  /** Healing the feature restores when used; `bonus` is the class level for features that add it. */
  healing: z.object({ dice: diceSchema, bonus: z.int() }).optional(),
});
export type DerivedFeature = z.infer<typeof derivedFeatureSchema>;

export const derivedSheetSchema = z.object({
  name: z.string(),
  playerName: z.string(),
  level: z.int(),
  xp: z.int(),
  proficiencyBonus: z.int(),
  species: namedRef.extend({ size: sizeSchema }),
  class: namedRef,
  subclass: namedRef.optional(),
  background: namedRef,
  abilities: perAbility(z.object({ score: z.int(), modifier: z.int() })),
  /** Ability checks without a skill. */
  abilityChecks: perAbility(z.object(breakdownShape)),
  savingThrows: perAbility(z.object({ proficient: z.boolean(), ...breakdownShape })),
  skills: z.array(
    z.object({
      id: skillIdSchema,
      name: z.string(),
      ability: abilityIdSchema,
      proficiency: z.enum(["none", "proficient", "expertise"]),
      ...breakdownShape,
    }),
  ),
  passivePerception: z.int(),
  initiative: z.object(breakdownShape),
  hitPoints: z.object({ max: z.int(), current: z.int(), temp: z.int() }),
  hitDice: z.object({ die: z.int(), total: z.int(), remaining: z.int() }),
  armorClass: z.object({ total: z.int(), parts: z.array(modifierSchema) }),
  speed: z.object({ walk: z.int(), climb: z.int().optional() }),
  darkvision: z.int(),
  resistances: z.array(damageTypeSchema),
  proficiencies: z.object({
    weapons: z.array(weaponTrainingSchema),
    armor: z.array(armorTrainingSchema),
    tools: z.array(idSchema),
  }),
  attacks: z.array(derivedAttackSchema),
  spellcasting: z
    .object({
      ability: abilityIdSchema,
      saveDc: z.int(),
      attackModifier: z.int(),
      cantripsKnown: z.int(),
      preparedLimit: z.int(),
      slots: z.array(z.object({ level: z.int(), max: z.int(), used: z.int(), remaining: z.int() })),
      /** Wizard spellbook including spells added by subclass features. */
      spellbook: z.array(idSchema),
    })
    .optional(),
  spells: z.array(derivedSpellSchema),
  features: z.array(derivedFeatureSchema),
  featureUses: z.array(derivedFeatureUseSchema),
  conditions: z.array(conditionIdSchema),
  exhaustion: z.int(),
  /** Counts and state of the death saves, and the modifiers a death saving throw adds to the d20. */
  deathSaves: deathSavesSchema.extend(breakdownShape),
  /** Sources of Advantage and Disadvantage, including conditions and armor. */
  rollEffects: z.array(rollEffectSchema),
  /** A natural 1 on a d20 Test is rolled again and the new roll is used (Halfling Luck). */
  rerollNaturalOne: z.boolean(),
  /** Saving throws the character automatically fails, with the condition that causes it. */
  autoFailSaves: z.array(
    z.object({ source: z.string(), abilities: z.array(abilityIdSchema).min(1) }),
  ),
  /** Rule reminders that need the DM's attention, e.g. armor worn without training. */
  notes: z.array(z.string()),
});
export type DerivedSheet = z.infer<typeof derivedSheetSchema>;
