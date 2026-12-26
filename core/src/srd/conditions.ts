import { z } from "zod";

export const conditionIdSchema = z.enum([
  "blinded",
  "charmed",
  "deafened",
  "exhaustion",
  "frightened",
  "grappled",
  "incapacitated",
  "invisible",
  "paralyzed",
  "petrified",
  "poisoned",
  "prone",
  "restrained",
  "stunned",
  "unconscious",
]);
export type ConditionId = z.infer<typeof conditionIdSchema>;

export const conditionSchema = z.object({ id: conditionIdSchema, name: z.string() });
export type Condition = z.infer<typeof conditionSchema>;

export const conditions: readonly Condition[] = [
  { id: "blinded", name: "Blinded" },
  { id: "charmed", name: "Charmed" },
  { id: "deafened", name: "Deafened" },
  { id: "exhaustion", name: "Exhaustion" },
  { id: "frightened", name: "Frightened" },
  { id: "grappled", name: "Grappled" },
  { id: "incapacitated", name: "Incapacitated" },
  { id: "invisible", name: "Invisible" },
  { id: "paralyzed", name: "Paralyzed" },
  { id: "petrified", name: "Petrified" },
  { id: "poisoned", name: "Poisoned" },
  { id: "prone", name: "Prone" },
  { id: "restrained", name: "Restrained" },
  { id: "stunned", name: "Stunned" },
  { id: "unconscious", name: "Unconscious" },
];
