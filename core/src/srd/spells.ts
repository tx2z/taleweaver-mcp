import { z } from "zod";
import { abilityIdSchema } from "../abilities.js";
import { damageTypeSchema, diceSchema, idSchema, type DamageType } from "./common.js";

export const spellSchoolSchema = z.enum([
  "abjuration",
  "conjuration",
  "divination",
  "enchantment",
  "evocation",
  "illusion",
  "necromancy",
  "transmutation",
]);
export type SpellSchool = z.infer<typeof spellSchoolSchema>;

/** Dice a spell rolls. `chosen` is a damage type the caster picks when casting. */
export const spellEffectSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("damage"),
    dice: diceSchema,
    damageType: z.union([damageTypeSchema, z.literal("chosen")]),
    addsSpellcastingModifier: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal("healing"),
    dice: diceSchema,
    addsSpellcastingModifier: z.boolean().optional(),
  }),
  z.object({ kind: z.literal("temporary-hit-points"), dice: diceSchema }),
]);
export type SpellEffect = z.infer<typeof spellEffectSchema>;

export const spellSchema = z.object({
  id: idSchema,
  name: z.string(),
  level: z.int().min(0).max(9),
  school: spellSchoolSchema,
  attack: z.enum(["melee", "ranged"]).optional(),
  save: abilityIdSchema.optional(),
  effects: z.array(spellEffectSchema).optional(),
});
export type Spell = z.infer<typeof spellSchema>;

export const spellListIdSchema = z.enum(["cleric", "druid", "wizard"]);
export type SpellListId = z.infer<typeof spellListIdSchema>;

export const spellLevelKeySchema = z.enum(["0", "1", "2"]);

/** Spell ids per spell level for one class list. */
export const spellListSchema = z.object({
  id: spellListIdSchema,
  spells: z.partialRecord(spellLevelKeySchema, z.array(idSchema)),
});
export type SpellList = z.infer<typeof spellListSchema>;

type Extra = Partial<Pick<Spell, "attack" | "save" | "effects">>;

function spell(
  id: string,
  name: string,
  level: number,
  school: SpellSchool,
  extra: Extra = {},
): Spell {
  return { id, name, level, school, ...extra };
}

const dmg = (
  dice: string,
  damageType: DamageType | "chosen",
  addsSpellcastingModifier?: true,
): SpellEffect =>
  addsSpellcastingModifier
    ? { kind: "damage", dice, damageType, addsSpellcastingModifier }
    : { kind: "damage", dice, damageType };

export const spells: readonly Spell[] = [
  // Cantrips
  spell("acid-splash", "Acid Splash", 0, "evocation", {
    save: "dex",
    effects: [dmg("1d6", "acid")],
  }),
  spell("chill-touch", "Chill Touch", 0, "necromancy", {
    attack: "melee",
    effects: [dmg("1d10", "necrotic")],
  }),
  spell("dancing-lights", "Dancing Lights", 0, "illusion"),
  spell("druidcraft", "Druidcraft", 0, "transmutation"),
  spell("elementalism", "Elementalism", 0, "transmutation"),
  spell("fire-bolt", "Fire Bolt", 0, "evocation", {
    attack: "ranged",
    effects: [dmg("1d10", "fire")],
  }),
  spell("guidance", "Guidance", 0, "divination"),
  spell("light", "Light", 0, "evocation"),
  spell("mage-hand", "Mage Hand", 0, "conjuration"),
  spell("mending", "Mending", 0, "transmutation"),
  spell("message", "Message", 0, "transmutation"),
  spell("minor-illusion", "Minor Illusion", 0, "illusion"),
  spell("poison-spray", "Poison Spray", 0, "necromancy", {
    attack: "ranged",
    effects: [dmg("1d12", "poison")],
  }),
  spell("prestidigitation", "Prestidigitation", 0, "transmutation"),
  spell("produce-flame", "Produce Flame", 0, "conjuration", {
    attack: "ranged",
    effects: [dmg("1d8", "fire")],
  }),
  spell("ray-of-frost", "Ray of Frost", 0, "evocation", {
    attack: "ranged",
    effects: [dmg("1d8", "cold")],
  }),
  spell("resistance", "Resistance", 0, "abjuration"),
  spell("sacred-flame", "Sacred Flame", 0, "evocation", {
    save: "dex",
    effects: [dmg("1d8", "radiant")],
  }),
  spell("shillelagh", "Shillelagh", 0, "transmutation"),
  spell("shocking-grasp", "Shocking Grasp", 0, "evocation", {
    attack: "melee",
    effects: [dmg("1d8", "lightning")],
  }),
  spell("spare-the-dying", "Spare the Dying", 0, "necromancy"),
  spell("starry-wisp", "Starry Wisp", 0, "evocation", {
    attack: "ranged",
    effects: [dmg("1d8", "radiant")],
  }),
  spell("thaumaturgy", "Thaumaturgy", 0, "transmutation"),
  spell("true-strike", "True Strike", 0, "divination"),
  // Level 1
  spell("alarm", "Alarm", 1, "abjuration"),
  spell("animal-friendship", "Animal Friendship", 1, "enchantment", { save: "wis" }),
  spell("bane", "Bane", 1, "enchantment", { save: "cha" }),
  spell("bless", "Bless", 1, "enchantment"),
  spell("burning-hands", "Burning Hands", 1, "evocation", {
    save: "dex",
    effects: [dmg("3d6", "fire")],
  }),
  spell("charm-person", "Charm Person", 1, "enchantment", { save: "wis" }),
  spell("chromatic-orb", "Chromatic Orb", 1, "evocation", {
    attack: "ranged",
    effects: [dmg("3d8", "chosen")],
  }),
  spell("color-spray", "Color Spray", 1, "illusion", { save: "con" }),
  spell("command", "Command", 1, "enchantment", { save: "wis" }),
  spell("comprehend-languages", "Comprehend Languages", 1, "divination"),
  spell("create-or-destroy-water", "Create or Destroy Water", 1, "transmutation"),
  spell("cure-wounds", "Cure Wounds", 1, "abjuration", {
    effects: [{ kind: "healing", dice: "2d8", addsSpellcastingModifier: true }],
  }),
  spell("detect-evil-and-good", "Detect Evil and Good", 1, "divination"),
  spell("detect-magic", "Detect Magic", 1, "divination"),
  spell("detect-poison-and-disease", "Detect Poison and Disease", 1, "divination"),
  spell("disguise-self", "Disguise Self", 1, "illusion"),
  spell("entangle", "Entangle", 1, "conjuration", { save: "str" }),
  spell("expeditious-retreat", "Expeditious Retreat", 1, "transmutation"),
  spell("faerie-fire", "Faerie Fire", 1, "evocation", { save: "dex" }),
  spell("false-life", "False Life", 1, "necromancy", {
    effects: [{ kind: "temporary-hit-points", dice: "2d4+4" }],
  }),
  spell("feather-fall", "Feather Fall", 1, "transmutation"),
  spell("find-familiar", "Find Familiar", 1, "conjuration"),
  spell("floating-disk", "Floating Disk", 1, "conjuration"),
  spell("fog-cloud", "Fog Cloud", 1, "conjuration"),
  spell("goodberry", "Goodberry", 1, "conjuration"),
  spell("grease", "Grease", 1, "conjuration", { save: "dex" }),
  spell("guiding-bolt", "Guiding Bolt", 1, "evocation", {
    attack: "ranged",
    effects: [dmg("4d6", "radiant")],
  }),
  spell("healing-word", "Healing Word", 1, "abjuration", {
    effects: [{ kind: "healing", dice: "2d4", addsSpellcastingModifier: true }],
  }),
  spell("hellish-rebuke", "Hellish Rebuke", 1, "evocation", {
    save: "dex",
    effects: [dmg("2d10", "fire")],
  }),
  spell("hideous-laughter", "Hideous Laughter", 1, "enchantment", { save: "wis" }),
  spell("ice-knife", "Ice Knife", 1, "conjuration", {
    attack: "ranged",
    save: "dex",
    effects: [dmg("1d10", "piercing"), dmg("2d6", "cold")],
  }),
  spell("identify", "Identify", 1, "divination"),
  spell("illusory-script", "Illusory Script", 1, "illusion"),
  spell("inflict-wounds", "Inflict Wounds", 1, "necromancy", {
    save: "con",
    effects: [dmg("2d10", "necrotic")],
  }),
  spell("jump", "Jump", 1, "transmutation"),
  spell("longstrider", "Longstrider", 1, "transmutation"),
  spell("mage-armor", "Mage Armor", 1, "abjuration"),
  spell("magic-missile", "Magic Missile", 1, "evocation", { effects: [dmg("1d4+1", "force")] }),
  spell("protection-from-evil-and-good", "Protection from Evil and Good", 1, "abjuration"),
  spell("purify-food-and-drink", "Purify Food and Drink", 1, "transmutation"),
  spell("ray-of-sickness", "Ray of Sickness", 1, "necromancy", {
    attack: "ranged",
    effects: [dmg("2d8", "poison")],
  }),
  spell("sanctuary", "Sanctuary", 1, "abjuration", { save: "wis" }),
  spell("shield", "Shield", 1, "abjuration"),
  spell("shield-of-faith", "Shield of Faith", 1, "abjuration"),
  spell("silent-image", "Silent Image", 1, "illusion"),
  spell("sleep", "Sleep", 1, "enchantment", { save: "wis" }),
  spell("speak-with-animals", "Speak with Animals", 1, "divination"),
  spell("thunderwave", "Thunderwave", 1, "evocation", {
    save: "con",
    effects: [dmg("2d8", "thunder")],
  }),
  spell("unseen-servant", "Unseen Servant", 1, "conjuration"),
  // Level 2
  spell("acid-arrow", "Acid Arrow", 2, "evocation", {
    attack: "ranged",
    effects: [dmg("4d4", "acid")],
  }),
  spell("aid", "Aid", 2, "abjuration"),
  spell("alter-self", "Alter Self", 2, "transmutation"),
  spell("arcane-lock", "Arcane Lock", 2, "abjuration"),
  spell("arcanists-magic-aura", "Arcanist's Magic Aura", 2, "illusion"),
  spell("augury", "Augury", 2, "divination"),
  spell("blindness-deafness", "Blindness/Deafness", 2, "transmutation", { save: "con" }),
  spell("blur", "Blur", 2, "illusion"),
  spell("calm-emotions", "Calm Emotions", 2, "enchantment", { save: "cha" }),
  spell("continual-flame", "Continual Flame", 2, "evocation"),
  spell("darkness", "Darkness", 2, "evocation"),
  spell("darkvision", "Darkvision", 2, "transmutation"),
  spell("detect-thoughts", "Detect Thoughts", 2, "divination", { save: "wis" }),
  spell("dragons-breath", "Dragon's Breath", 2, "transmutation", {
    save: "dex",
    effects: [dmg("3d6", "chosen")],
  }),
  spell("enhance-ability", "Enhance Ability", 2, "transmutation"),
  spell("enlarge-reduce", "Enlarge/Reduce", 2, "transmutation", { save: "con" }),
  spell("find-traps", "Find Traps", 2, "divination"),
  spell("flaming-sphere", "Flaming Sphere", 2, "evocation", {
    save: "dex",
    effects: [dmg("2d6", "fire")],
  }),
  spell("gentle-repose", "Gentle Repose", 2, "necromancy"),
  spell("gust-of-wind", "Gust of Wind", 2, "evocation", { save: "str" }),
  spell("hold-person", "Hold Person", 2, "enchantment", { save: "wis" }),
  spell("invisibility", "Invisibility", 2, "illusion"),
  spell("knock", "Knock", 2, "transmutation"),
  spell("lesser-restoration", "Lesser Restoration", 2, "abjuration"),
  spell("levitate", "Levitate", 2, "transmutation", { save: "con" }),
  spell("locate-object", "Locate Object", 2, "divination"),
  spell("magic-mouth", "Magic Mouth", 2, "illusion"),
  spell("magic-weapon", "Magic Weapon", 2, "transmutation"),
  spell("mind-spike", "Mind Spike", 2, "divination", {
    save: "wis",
    effects: [dmg("3d8", "psychic")],
  }),
  spell("mirror-image", "Mirror Image", 2, "illusion"),
  spell("misty-step", "Misty Step", 2, "conjuration"),
  spell("prayer-of-healing", "Prayer of Healing", 2, "abjuration", {
    effects: [{ kind: "healing", dice: "2d8" }],
  }),
  spell("protection-from-poison", "Protection from Poison", 2, "abjuration"),
  spell("ray-of-enfeeblement", "Ray of Enfeeblement", 2, "necromancy", { save: "con" }),
  spell("rope-trick", "Rope Trick", 2, "transmutation"),
  spell("scorching-ray", "Scorching Ray", 2, "evocation", {
    attack: "ranged",
    effects: [dmg("2d6", "fire")],
  }),
  spell("see-invisibility", "See Invisibility", 2, "divination"),
  spell("shatter", "Shatter", 2, "evocation", { save: "con", effects: [dmg("3d8", "thunder")] }),
  spell("silence", "Silence", 2, "illusion"),
  spell("spider-climb", "Spider Climb", 2, "transmutation"),
  spell("spiritual-weapon", "Spiritual Weapon", 2, "evocation", {
    attack: "melee",
    effects: [dmg("1d8", "force", true)],
  }),
  spell("suggestion", "Suggestion", 2, "enchantment", { save: "wis" }),
  spell("warding-bond", "Warding Bond", 2, "abjuration"),
  spell("web", "Web", 2, "conjuration", { save: "dex" }),
  spell("zone-of-truth", "Zone of Truth", 2, "enchantment", { save: "cha" }),
  // Level 3 spell granted by Sending Stones; not on any in-scope class list.
  spell("sending", "Sending", 3, "divination"),
];

export const spellLists: readonly SpellList[] = [
  {
    id: "wizard",
    spells: {
      "0": [
        "acid-splash",
        "chill-touch",
        "dancing-lights",
        "elementalism",
        "fire-bolt",
        "light",
        "mage-hand",
        "mending",
        "message",
        "minor-illusion",
        "poison-spray",
        "prestidigitation",
        "ray-of-frost",
        "shocking-grasp",
        "true-strike",
      ],
      "1": [
        "alarm",
        "burning-hands",
        "charm-person",
        "chromatic-orb",
        "color-spray",
        "comprehend-languages",
        "detect-magic",
        "disguise-self",
        "expeditious-retreat",
        "false-life",
        "feather-fall",
        "find-familiar",
        "floating-disk",
        "fog-cloud",
        "grease",
        "hideous-laughter",
        "ice-knife",
        "identify",
        "illusory-script",
        "jump",
        "longstrider",
        "mage-armor",
        "magic-missile",
        "protection-from-evil-and-good",
        "ray-of-sickness",
        "shield",
        "silent-image",
        "sleep",
        "thunderwave",
        "unseen-servant",
      ],
      "2": [
        "acid-arrow",
        "alter-self",
        "arcane-lock",
        "arcanists-magic-aura",
        "augury",
        "blindness-deafness",
        "blur",
        "continual-flame",
        "darkness",
        "darkvision",
        "detect-thoughts",
        "dragons-breath",
        "enhance-ability",
        "enlarge-reduce",
        "flaming-sphere",
        "gentle-repose",
        "gust-of-wind",
        "hold-person",
        "invisibility",
        "knock",
        "levitate",
        "locate-object",
        "magic-mouth",
        "magic-weapon",
        "mind-spike",
        "mirror-image",
        "misty-step",
        "ray-of-enfeeblement",
        "rope-trick",
        "scorching-ray",
        "see-invisibility",
        "shatter",
        "spider-climb",
        "suggestion",
        "web",
      ],
    },
  },
  {
    id: "cleric",
    spells: {
      "0": [
        "guidance",
        "light",
        "mending",
        "resistance",
        "sacred-flame",
        "spare-the-dying",
        "thaumaturgy",
      ],
      "1": [
        "bane",
        "bless",
        "command",
        "create-or-destroy-water",
        "cure-wounds",
        "detect-evil-and-good",
        "detect-magic",
        "detect-poison-and-disease",
        "guiding-bolt",
        "healing-word",
        "inflict-wounds",
        "protection-from-evil-and-good",
        "purify-food-and-drink",
        "sanctuary",
        "shield-of-faith",
      ],
      "2": [
        "aid",
        "augury",
        "blindness-deafness",
        "calm-emotions",
        "continual-flame",
        "enhance-ability",
        "find-traps",
        "gentle-repose",
        "hold-person",
        "lesser-restoration",
        "locate-object",
        "prayer-of-healing",
        "protection-from-poison",
        "silence",
        "spiritual-weapon",
        "warding-bond",
        "zone-of-truth",
      ],
    },
  },
  {
    id: "druid",
    spells: {
      "0": [
        "druidcraft",
        "elementalism",
        "guidance",
        "mending",
        "message",
        "poison-spray",
        "produce-flame",
        "resistance",
        "shillelagh",
        "spare-the-dying",
        "starry-wisp",
      ],
      "1": [
        "animal-friendship",
        "charm-person",
        "create-or-destroy-water",
        "cure-wounds",
        "detect-magic",
        "detect-poison-and-disease",
        "entangle",
        "faerie-fire",
        "fog-cloud",
        "goodberry",
        "healing-word",
        "ice-knife",
        "jump",
        "longstrider",
        "protection-from-evil-and-good",
        "purify-food-and-drink",
        "speak-with-animals",
        "thunderwave",
      ],
    },
  },
];
