import { z } from "zod";

/** Kebab-case id derived from the SRD English name (apostrophes dropped, slashes become hyphens). */
export const idSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "id must be kebab-case");

/** Dice expression such as `1d10`, `2d4+2` or a fixed `1`. */
export const diceSchema = z.string().regex(/^\d+(?:d\d+)?(?:[+-]\d+)?$/, "invalid dice expression");

export const damageTypeSchema = z.enum([
  "acid",
  "bludgeoning",
  "cold",
  "fire",
  "force",
  "lightning",
  "necrotic",
  "piercing",
  "poison",
  "psychic",
  "radiant",
  "slashing",
  "thunder",
]);
export type DamageType = z.infer<typeof damageTypeSchema>;

export const weaponTrainingSchema = z.enum(["simple", "martial", "martial-finesse-or-light"]);
export type WeaponTraining = z.infer<typeof weaponTrainingSchema>;

export const armorTrainingSchema = z.enum(["light", "medium", "heavy", "shield"]);
export type ArmorTraining = z.infer<typeof armorTrainingSchema>;

/**
 * When expended uses come back. `short-rest-one-long-rest-all` regains one use on a Short Rest and all uses on a
 * Long Rest; `short-or-long-rest` regains all uses on either rest.
 */
export const usesRecoverySchema = z.enum([
  "short-rest",
  "long-rest",
  "short-or-long-rest",
  "short-rest-one-long-rest-all",
  "dawn",
]);

/** Limited uses: a fixed count, or the character's Proficiency Bonus. */
export const usesSchema = z.object({
  count: z.union([z.int().min(1), z.literal("proficiency-bonus")]),
  recovery: usesRecoverySchema,
});
export type Uses = z.infer<typeof usesSchema>;

/** An item reference with a quantity; `detail` picks a variant such as `Book (history)`. */
export const itemStackSchema = z.object({
  item: idSchema,
  quantity: z.int().min(1),
  detail: z.string().optional(),
});
export type ItemStack = z.infer<typeof itemStackSchema>;

/** Starting equipment "option A": item stacks plus coins in gold pieces. */
export const startingEquipmentSchema = z.object({
  items: z.array(itemStackSchema),
  gp: z.int().min(0),
});

/** Converts coins to copper pieces, the unit used for every cost in the SRD data. */
export const gp = (amount: number): number => amount * 100;
export const sp = (amount: number): number => amount * 10;
export const cp = (amount: number): number => amount;
