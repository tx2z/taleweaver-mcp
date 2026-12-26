import { z } from "zod";
import { abilityIdSchema } from "../abilities.js";
import {
  armorTrainingSchema,
  diceSchema,
  idSchema,
  startingEquipmentSchema,
  usesSchema,
  weaponTrainingSchema,
} from "./common.js";
import { effectSchema } from "./effects.js";
import { skillIdSchema, type SkillId } from "./skills.js";
import { spellListIdSchema, spellSchoolSchema } from "./spells.js";

export const featureChoiceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("feat"), category: z.literal("fighting-style") }),
  z.object({
    kind: z.literal("options"),
    options: z
      .array(
        z.object({ id: idSchema, name: z.string(), effects: z.array(effectSchema).optional() }),
      )
      .min(2),
  }),
  /** Expertise in `count` skills the character is proficient in, optionally limited to `from`. */
  z.object({
    kind: z.literal("expertise"),
    count: z.int(),
    from: z.array(skillIdSchema).optional(),
  }),
  z.object({
    kind: z.literal("spellbook-spells"),
    school: spellSchoolSchema,
    maxSpellLevel: z.int(),
    count: z.int(),
  }),
]);

export const classFeatureSchema = z.object({
  id: idSchema,
  name: z.string(),
  level: z.int().min(1),
  uses: usesSchema.optional(),
  choice: featureChoiceSchema.optional(),
  effects: z.array(effectSchema).optional(),
});
export type ClassFeature = z.infer<typeof classFeatureSchema>;

export const subclassSchema = z.object({
  id: idSchema,
  name: z.string(),
  features: z.array(classFeatureSchema),
  /** Spells always prepared once the class level is reached. */
  alwaysPreparedSpells: z.array(z.object({ level: z.int(), spells: z.array(idSchema) })).optional(),
});
export type Subclass = z.infer<typeof subclassSchema>;

/** Class progression for one level; optional columns exist only for the classes that have them. */
export const classLevelSchema = z.object({
  level: z.int().min(1).max(3),
  features: z.array(idSchema),
  sneakAttackDice: diceSchema.optional(),
  weaponMasteryCount: z.int().optional(),
  cantripsKnown: z.int().optional(),
  preparedSpells: z.int().optional(),
  /** Spell slots for spell levels 1, 2, ... in order. */
  spellSlots: z.array(z.int()).optional(),
});
export type ClassLevel = z.infer<typeof classLevelSchema>;

export const classSchema = z.object({
  id: idSchema,
  name: z.string(),
  hitDie: z.union([z.literal(6), z.literal(8), z.literal(10), z.literal(12)]),
  hp: z.object({
    /** Hit Points at level 1 before the Constitution modifier (the hit die maximum). */
    level1: z.int(),
    /** Fixed Hit Points per later level before the Constitution modifier. */
    perLevel: z.int(),
  }),
  /** Any one of these abilities is a primary ability. */
  primaryAbility: z.array(abilityIdSchema).min(1),
  savingThrows: z.array(abilityIdSchema).length(2),
  skillChoices: z.object({ count: z.int(), from: z.array(skillIdSchema) }),
  weaponTraining: z.array(weaponTrainingSchema),
  armorTraining: z.array(armorTrainingSchema),
  toolProficiencies: z.array(idSchema),
  startingEquipment: startingEquipmentSchema,
  subclassLevel: z.int(),
  spellcasting: z
    .object({
      ability: abilityIdSchema,
      list: spellListIdSchema,
      /** Wizard spellbook growth: spells at level 1 and spells added per later level. */
      spellbook: z.object({ startingSpells: z.int(), spellsPerLevel: z.int() }).optional(),
    })
    .optional(),
  features: z.array(classFeatureSchema),
  levels: z.array(classLevelSchema).length(3),
  subclasses: z.array(subclassSchema),
});
export type CharacterClass = z.infer<typeof classSchema>;

const expertiseSkills: SkillId[] = [
  "arcana",
  "history",
  "investigation",
  "medicine",
  "nature",
  "religion",
];

export const fighter: CharacterClass = {
  id: "fighter",
  name: "Fighter",
  hitDie: 10,
  hp: { level1: 10, perLevel: 6 },
  primaryAbility: ["str", "dex"],
  savingThrows: ["str", "con"],
  skillChoices: {
    count: 2,
    from: [
      "acrobatics",
      "animal-handling",
      "athletics",
      "history",
      "insight",
      "intimidation",
      "persuasion",
      "perception",
      "survival",
    ],
  },
  weaponTraining: ["simple", "martial"],
  armorTraining: ["light", "medium", "heavy", "shield"],
  toolProficiencies: [],
  startingEquipment: {
    items: [
      { item: "chain-mail", quantity: 1 },
      { item: "greatsword", quantity: 1 },
      { item: "flail", quantity: 1 },
      { item: "javelin", quantity: 8 },
      { item: "dungeoneers-pack", quantity: 1 },
    ],
    gp: 4,
  },
  subclassLevel: 3,
  features: [
    {
      id: "fighting-style",
      name: "Fighting Style",
      level: 1,
      choice: { kind: "feat", category: "fighting-style" },
    },
    {
      id: "second-wind",
      name: "Second Wind",
      level: 1,
      uses: { count: 2, recovery: "short-rest-one-long-rest-all" },
      effects: [{ type: "healing", dice: "1d10", addsClassLevel: true }],
    },
    { id: "weapon-mastery", name: "Weapon Mastery", level: 1 },
    {
      id: "action-surge",
      name: "Action Surge",
      level: 2,
      uses: { count: 1, recovery: "short-or-long-rest" },
    },
    { id: "tactical-mind", name: "Tactical Mind", level: 2 },
  ],
  levels: [
    {
      level: 1,
      features: ["fighting-style", "second-wind", "weapon-mastery"],
      weaponMasteryCount: 3,
    },
    { level: 2, features: ["action-surge", "tactical-mind"], weaponMasteryCount: 3 },
    { level: 3, features: [], weaponMasteryCount: 3 },
  ],
  subclasses: [
    {
      id: "champion",
      name: "Champion",
      features: [
        {
          id: "improved-critical",
          name: "Improved Critical",
          level: 3,
          effects: [{ type: "critical-range", min: 19 }],
        },
        {
          id: "remarkable-athlete",
          name: "Remarkable Athlete",
          level: 3,
          effects: [
            { type: "initiative-advantage" },
            { type: "skill-advantage", skill: "athletics" },
          ],
        },
      ],
    },
  ],
};

export const rogue: CharacterClass = {
  id: "rogue",
  name: "Rogue",
  hitDie: 8,
  hp: { level1: 8, perLevel: 5 },
  primaryAbility: ["dex"],
  savingThrows: ["dex", "int"],
  skillChoices: {
    count: 4,
    from: [
      "acrobatics",
      "athletics",
      "deception",
      "insight",
      "intimidation",
      "investigation",
      "perception",
      "persuasion",
      "sleight-of-hand",
      "stealth",
    ],
  },
  weaponTraining: ["simple", "martial-finesse-or-light"],
  armorTraining: ["light"],
  toolProficiencies: ["thieves-tools"],
  startingEquipment: {
    items: [
      { item: "leather-armor", quantity: 1 },
      { item: "dagger", quantity: 2 },
      { item: "shortsword", quantity: 1 },
      { item: "shortbow", quantity: 1 },
      { item: "arrows", quantity: 20 },
      { item: "quiver", quantity: 1 },
      { item: "thieves-tools", quantity: 1 },
      { item: "burglars-pack", quantity: 1 },
    ],
    gp: 8,
  },
  subclassLevel: 3,
  features: [
    { id: "expertise", name: "Expertise", level: 1, choice: { kind: "expertise", count: 2 } },
    { id: "sneak-attack", name: "Sneak Attack", level: 1 },
    { id: "thieves-cant", name: "Thieves' Cant", level: 1 },
    { id: "weapon-mastery", name: "Weapon Mastery", level: 1 },
    { id: "cunning-action", name: "Cunning Action", level: 2 },
    { id: "steady-aim", name: "Steady Aim", level: 3 },
  ],
  levels: [
    {
      level: 1,
      features: ["expertise", "sneak-attack", "thieves-cant", "weapon-mastery"],
      sneakAttackDice: "1d6",
      weaponMasteryCount: 2,
    },
    { level: 2, features: ["cunning-action"], sneakAttackDice: "1d6", weaponMasteryCount: 2 },
    { level: 3, features: ["steady-aim"], sneakAttackDice: "2d6", weaponMasteryCount: 2 },
  ],
  subclasses: [
    {
      id: "thief",
      name: "Thief",
      features: [
        { id: "fast-hands", name: "Fast Hands", level: 3 },
        {
          id: "second-story-work",
          name: "Second-Story Work",
          level: 3,
          effects: [{ type: "climb-speed-equals-speed" }],
        },
      ],
    },
  ],
};

export const wizard: CharacterClass = {
  id: "wizard",
  name: "Wizard",
  hitDie: 6,
  hp: { level1: 6, perLevel: 4 },
  primaryAbility: ["int"],
  savingThrows: ["int", "wis"],
  skillChoices: {
    count: 2,
    from: ["arcana", "history", "insight", "investigation", "medicine", "nature", "religion"],
  },
  weaponTraining: ["simple"],
  armorTraining: [],
  toolProficiencies: [],
  startingEquipment: {
    items: [
      { item: "dagger", quantity: 2 },
      { item: "arcane-focus", quantity: 1, detail: "quarterstaff" },
      { item: "robe", quantity: 1 },
      { item: "spellbook", quantity: 1 },
      { item: "scholars-pack", quantity: 1 },
    ],
    gp: 5,
  },
  subclassLevel: 3,
  spellcasting: {
    ability: "int",
    list: "wizard",
    spellbook: { startingSpells: 6, spellsPerLevel: 2 },
  },
  features: [
    { id: "spellcasting", name: "Spellcasting", level: 1 },
    { id: "ritual-adept", name: "Ritual Adept", level: 1 },
    {
      id: "arcane-recovery",
      name: "Arcane Recovery",
      level: 1,
      uses: { count: 1, recovery: "long-rest" },
      effects: [{ type: "slot-recovery", maxSlotLevel: 5 }],
    },
    {
      id: "scholar",
      name: "Scholar",
      level: 2,
      choice: { kind: "expertise", count: 1, from: expertiseSkills },
    },
  ],
  levels: [
    {
      level: 1,
      features: ["spellcasting", "ritual-adept", "arcane-recovery"],
      cantripsKnown: 3,
      preparedSpells: 4,
      spellSlots: [2],
    },
    { level: 2, features: ["scholar"], cantripsKnown: 3, preparedSpells: 5, spellSlots: [3] },
    { level: 3, features: [], cantripsKnown: 3, preparedSpells: 6, spellSlots: [4, 2] },
  ],
  subclasses: [
    {
      id: "evoker",
      name: "Evoker",
      features: [
        {
          id: "evocation-savant",
          name: "Evocation Savant",
          level: 3,
          choice: { kind: "spellbook-spells", school: "evocation", maxSpellLevel: 2, count: 2 },
        },
        { id: "potent-cantrip", name: "Potent Cantrip", level: 3 },
      ],
    },
  ],
};

export const cleric: CharacterClass = {
  id: "cleric",
  name: "Cleric",
  hitDie: 8,
  hp: { level1: 8, perLevel: 5 },
  primaryAbility: ["wis"],
  savingThrows: ["wis", "cha"],
  skillChoices: { count: 2, from: ["history", "insight", "medicine", "persuasion", "religion"] },
  weaponTraining: ["simple"],
  armorTraining: ["light", "medium", "shield"],
  toolProficiencies: [],
  startingEquipment: {
    items: [
      { item: "chain-shirt", quantity: 1 },
      { item: "shield", quantity: 1 },
      { item: "mace", quantity: 1 },
      { item: "holy-symbol", quantity: 1 },
      { item: "priests-pack", quantity: 1 },
    ],
    gp: 7,
  },
  subclassLevel: 3,
  spellcasting: { ability: "wis", list: "cleric" },
  features: [
    { id: "spellcasting", name: "Spellcasting", level: 1 },
    {
      id: "divine-order",
      name: "Divine Order",
      level: 1,
      choice: {
        kind: "options",
        options: [
          {
            id: "protector",
            name: "Protector",
            effects: [
              { type: "weapon-training", training: "martial" },
              { type: "armor-training", training: "heavy" },
            ],
          },
          {
            id: "thaumaturge",
            name: "Thaumaturge",
            effects: [
              { type: "cantrips-known", amount: 1 },
              {
                type: "skill-ability-bonus",
                skills: ["arcana", "religion"],
                ability: "wis",
                minimum: 1,
              },
            ],
          },
        ],
      },
    },
    {
      id: "channel-divinity",
      name: "Channel Divinity",
      level: 2,
      uses: { count: 2, recovery: "short-rest-one-long-rest-all" },
    },
    { id: "divine-spark", name: "Divine Spark", level: 2 },
    { id: "turn-undead", name: "Turn Undead", level: 2 },
  ],
  levels: [
    {
      level: 1,
      features: ["spellcasting", "divine-order"],
      cantripsKnown: 3,
      preparedSpells: 4,
      spellSlots: [2],
    },
    {
      level: 2,
      features: ["channel-divinity", "divine-spark", "turn-undead"],
      cantripsKnown: 3,
      preparedSpells: 5,
      spellSlots: [3],
    },
    { level: 3, features: [], cantripsKnown: 3, preparedSpells: 6, spellSlots: [4, 2] },
  ],
  subclasses: [
    {
      id: "life-domain",
      name: "Life Domain",
      features: [
        { id: "disciple-of-life", name: "Disciple of Life", level: 3 },
        { id: "preserve-life", name: "Preserve Life", level: 3 },
      ],
      alwaysPreparedSpells: [
        { level: 3, spells: ["aid", "bless", "cure-wounds", "lesser-restoration"] },
      ],
    },
  ],
};

export const classes: readonly CharacterClass[] = [fighter, rogue, wizard, cleric];
