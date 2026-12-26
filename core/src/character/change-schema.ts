import { z } from "zod";
import { rollInputSchema } from "../dice.js";
import { conditionIdSchema, damageTypeSchema, idSchema } from "../srd/index.js";
import { portraitSchema } from "./portraits.js";
import { spellsPatchSchema } from "./sheet.js";

/** Most changes one `update_character` call may carry. */
export const MAX_CHANGES = 50;

const amount = (meaning: string) => z.int().min(1, "amount must be at least 1").describe(meaning);
/** Hit Points as a fixed `amount` or a rolled `dice` expression, exactly one of them. */
export const amountOrDice = (meaning: string) => ({
  amount: amount(`${meaning} Send either amount or dice.`).optional(),
  dice: rollInputSchema.shape.expression
    .optional()
    .describe(
      "Dice expression the server rolls instead of a fixed amount, e.g. 2d4+2. Send either amount or dice.",
    ),
  dieValues: rollInputSchema.shape.dieValues.describe(
    "Physical dice of the dice expression, every die in order (twice the dice on a critical damage hit). Omit only after the player agreed to an app roll; monster damage is the DM's roll.",
  ),
});
export const exactlyOneAmount = (change: {
  amount?: number | undefined;
  dice?: string | undefined;
}) => (change.amount === undefined) !== (change.dice === undefined);
export const diceForValues = (change: {
  dice?: string | undefined;
  dieValues?: number[] | undefined;
}) => change.dieValues === undefined || change.dice !== undefined;
export const amountMessage =
  "send either amount (a fixed number) or dice (an expression such as 2d4+2), not both and not neither";
const itemId = (meaning: string) => ({ id: idSchema.describe(meaning) });
const coinDelta = (name: string) =>
  z
    .int()
    .optional()
    .describe(`Signed change in ${name}: positive gains, negative spends. Omit when unchanged.`);
const tag = <T extends string>(value: T, meaning: string) => z.literal(value).describe(meaning);
const featureKey = z
  .string()
  .min(1)
  .max(100)
  .describe(
    "Key of the feature use, as listed under Uses in the sheet: a feature id (second-wind), lineage:<spell>, magic-initiate:<list>:<spell> or item:<inventory id>.",
  );

export const changeSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: tag("damage", "Hit Points lost."),
      ...amountOrDice(
        "Damage before resistance (the server halves it for a resisted damage type).",
      ),
      damageType: damageTypeSchema
        .optional()
        .describe("Damage type, so the character's resistances apply."),
      critical: z
        .boolean()
        .optional()
        .describe(
          "True for a Critical Hit: doubles the dice of a dice expression, and damage to a character already at 0 HP counts as two death save failures.",
        ),
    })
    .refine(exactlyOneAmount, amountMessage)
    .refine(diceForValues, "dieValues needs dice"),
  z
    .object({
      type: tag("heal", "Hit Points regained, up to the maximum."),
      ...amountOrDice("Hit Points regained."),
    })
    .refine(exactlyOneAmount, amountMessage)
    .refine(diceForValues, "dieValues needs dice"),
  z.object({
    type: tag("temp_hp", "Temporary Hit Points; they do not stack, the larger value is kept."),
    amount: amount("Temporary Hit Points granted."),
  }),
  z.object({
    type: tag(
      "death_save",
      "A death saving throw for a character at 0 HP; the server rolls unless a die or result is sent; ask the player first.",
    ),
    dieValues: z
      .array(z.int().min(1).max(20))
      .max(1)
      .optional()
      .describe(
        "Physical d20 of the player as a one-element list. Omit it (and result) only after the player agreed to an app roll.",
      ),
    result: z
      .enum(["success", "failure"])
      .optional()
      .describe("Outcome decided without a roll. Do not send together with dieValues."),
  }),
  z.object({
    type: tag(
      "stabilize",
      "Makes a character at 0 HP Stable: a successful DC 10 Wisdom (Medicine) check or Spare the Dying, as the DM decides.",
    ),
  }),
  z.object({
    type: tag(
      "condition_add",
      "The character gains a condition (not exhaustion, which has its own change).",
    ),
    id: conditionIdSchema.describe("Condition id, e.g. poisoned."),
  }),
  z.object({
    type: tag("condition_remove", "The character loses a condition."),
    id: conditionIdSchema.describe("Condition id, e.g. poisoned."),
  }),
  z.object({
    type: tag("exhaustion", "Changes the Exhaustion level (0 to 6; 6 is death)."),
    delta: z
      .int()
      .refine((delta) => delta !== 0, "delta must not be 0")
      .describe("Levels of Exhaustion to add (positive) or remove (negative); not 0."),
  }),
  z.object({
    type: tag("item_add", "Adds items to the inventory."),
    ...itemId(
      "Item id. An SRD equipment id (rope, longsword) or a pack item id; for a pack item send its pack id here and the SRD item id from the pack file in srd.",
    ),
    name: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .optional()
      .describe("Display name; required when id is not an SRD item id (pack items)."),
    srd: idSchema
      .optional()
      .describe(
        "SRD item id whose rules apply, taken from the pack item's srd field; omit when id is already an SRD id.",
      ),
    quantity: z.int().min(1).default(1).describe("How many to add. Default 1."),
  }),
  z.object({
    type: tag("item_remove", "Removes items from the inventory."),
    ...itemId("Inventory item id, as listed in the sheet."),
    quantity: z.int().min(1).default(1).describe("How many to remove. Default 1."),
  }),
  z.object({
    type: tag("equip", "Equips a weapon, armor or shield."),
    ...itemId("Inventory item id."),
  }),
  z.object({
    type: tag("unequip", "Stops using an equipped item."),
    ...itemId("Inventory item id."),
  }),
  z.object({
    type: tag("attune", "Attunes to a magic item that requires it."),
    ...itemId("Inventory item id."),
  }),
  z.object({
    type: tag("unattune", "Ends attunement with an item."),
    ...itemId("Inventory item id."),
  }),
  z.object({
    type: tag("coins", "Adds or spends coins; the values are signed deltas, never new totals."),
    cp: coinDelta("copper pieces"),
    sp: coinDelta("silver pieces"),
    ep: coinDelta("electrum pieces"),
    gp: coinDelta("gold pieces"),
    pp: coinDelta("platinum pieces"),
  }),
  z.object({
    type: tag(
      "xp",
      "Awards experience points; when a level is reached the reply says to send level_up.",
    ),
    amount: amount("Experience points to add."),
  }),
  z.object({
    type: tag(
      "use_feature",
      "Spends uses of a limited feature, spell cast or item charge. A feature that heals also rolls and applies its healing: send only this change, never a separate heal.",
    ),
    key: featureKey,
    count: z.int().min(1).default(1).describe("Uses to spend. Default 1."),
    heal: z
      .boolean()
      .default(true)
      .describe(
        "False spends the use without the healing the feature normally gives. Default true.",
      ),
    dieValues: z
      .array(z.int().min(1))
      .max(20)
      .optional()
      .describe(
        "Physical dice of the healing roll, every die in order. Omit only after the player agreed to an app roll. Ignored when heal is false.",
      ),
  }),
  z.object({
    type: tag("restore_feature", "Gives back uses of a limited feature outside a rest."),
    key: featureKey,
    count: z.int().min(1).optional().describe("Uses to give back; omit to restore all of them."),
  }),
  z.object({
    type: tag("spend_slot", "Spends one spell slot."),
    level: z.int().min(1).max(9).describe("Spell slot level to spend."),
  }),
  z.object({
    type: tag(
      "arcane_recovery",
      "Wizard Arcane Recovery: regains spent spell slots (once per Long Rest).",
    ),
    slots: z
      .array(z.int().min(1).max(9))
      .min(1)
      .max(9)
      .describe(
        "Levels of the slots to regain, one entry per slot, e.g. [1, 1]; combined level at most half the Wizard level rounded up.",
      ),
  }),
  z.object({
    type: tag(
      "set_portrait",
      "Changes the look of the character to another portrait number that no other character has.",
    ),
    portrait: portraitSchema.describe(
      "Portrait number, 1 to 40: the one the player chose from the gallery.",
    ),
  }),
  spellsPatchSchema.extend({
    type: tag(
      "set_spells",
      "Replaces the cantrip, prepared or spellbook lists (only the lists you send change).",
    ),
  }),
  z.object({
    type: tag(
      "short_rest",
      "A Short Rest: spend Hit Dice to heal and recover short rest features.",
    ),
    hitDice: z
      .int()
      .min(0)
      .max(20)
      .describe("Number of Hit Dice to spend; 0 to rest without healing."),
    dieValues: z
      .array(z.int().min(1))
      .max(20)
      .optional()
      .describe(
        "Physical results of the Hit Dice, one per Hit Die spent, each between 1 and the class die size. Omit only after the player agreed to an app roll.",
      ),
  }),
  z.object({
    type: tag(
      "long_rest",
      "A Long Rest: full Hit Points, Hit Dice, spell slots and daily features; one Exhaustion level less.",
    ),
  }),
  z.object({
    type: tag("level_up", "Moves the character up one level once the XP threshold is reached."),
    subclass: idSchema
      .optional()
      .describe("Subclass id, required when the new level grants the subclass."),
    featureChoices: z
      .record(idSchema, z.array(idSchema).max(10))
      .refine((choices) => Object.keys(choices).length <= 20, "at most 20 feature choices")
      .default({})
      .describe(
        "Picks for the class and subclass features gained at the new level: { <feature id>: [choice ids] }.",
      ),
    spells: spellsPatchSchema
      .optional()
      .describe("Full spell lists for the new level; a list that is left out stays as it is."),
  }),
]);
export type Change = z.input<typeof changeSchema>;
export type ParsedChange = z.output<typeof changeSchema>;
/** A parsed change of one type, as its handler receives it. */
export type ChangeOf<T extends ParsedChange["type"]> = Extract<ParsedChange, { type: T }>;

export const changeTypes = changeSchema.options.map((option) => option.shape.type.value);

/** The `changes` list of an `update_character` call. */
export const changesSchema = z
  .array(changeSchema)
  .min(1)
  .max(MAX_CHANGES, `send at most ${String(MAX_CHANGES)} changes per call`)
  .describe("Changes applied in order and atomically: if one fails, none is applied.");
