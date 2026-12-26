import type { AbilityId } from "../abilities.js";
import { damageTypeSchema, type ConditionId, type DamageType } from "../srd/index.js";
import { conditionById } from "./lookup.js";
import type { DerivedSheet, RollEffect, TestKind } from "./derived.js";

export interface ConditionRules {
  rollEffects: RollEffect[];
  autoFailSaves: DerivedSheet["autoFailSaves"];
  resistances: DamageType[];
  /** True when a condition sets Speed to 0. */
  speedZero: boolean;
  notes: string[];
}

/** Conditions that leave the character unable to take actions, Bonus Actions or Reactions. */
export const incapacitatingConditions: readonly ConditionId[] = [
  "incapacitated",
  "paralyzed",
  "petrified",
  "stunned",
  "unconscious",
];

const abilityChecks: TestKind[] = ["ability", "skill", "initiative"];
const strDex: AbilityId[] = ["str", "dex"];

const noRules = (): ConditionRules => ({
  rollEffects: [],
  autoFailSaves: [],
  resistances: [],
  speedZero: false,
  notes: [],
});

/** Effects of one condition on the character's own d20 tests, damage taken and Speed (SRD 5.2.1 Conditions). */
function rulesFor(id: ConditionId, source: string): ConditionRules {
  const rules = noRules();
  const effect = (
    mode: RollEffect["mode"],
    tests: TestKind[],
    extra: Partial<RollEffect> = {},
  ): void => {
    rules.rollEffects.push({ source, mode, tests, ...extra });
  };
  const incapacitated = (): void => {
    effect("disadvantage", ["initiative"]);
    rules.notes.push(`${source}: Incapacitated, can't take actions, Bonus Actions or Reactions.`);
  };
  switch (id) {
    case "blinded":
      effect("disadvantage", ["attack"]);
      rules.notes.push(`${source}: automatically fails any ability check that requires sight.`);
      break;
    case "frightened":
      effect("disadvantage", [...abilityChecks, "attack"], {
        source: `${source} (source of fear in sight)`,
      });
      break;
    case "grappled":
      rules.speedZero = true;
      rules.notes.push(
        `${source}: Disadvantage on attack rolls against any target other than the grappler.`,
      );
      break;
    case "incapacitated":
      incapacitated();
      break;
    case "invisible":
      effect("advantage", ["attack", "initiative"]);
      break;
    case "paralyzed":
    case "petrified":
    case "stunned":
    case "unconscious":
      incapacitated();
      rules.autoFailSaves.push({ source, abilities: strDex });
      rules.speedZero = id !== "stunned";
      if (id === "petrified") {
        rules.resistances.push(...damageTypeSchema.options);
      }
      break;
    case "poisoned":
      effect("disadvantage", [...abilityChecks, "attack"]);
      break;
    case "prone":
      effect("disadvantage", ["attack"]);
      break;
    case "restrained":
      effect("disadvantage", ["attack"]);
      effect("disadvantage", ["save"], { abilities: ["dex"] });
      rules.speedZero = true;
      break;
    case "charmed":
    case "deafened":
    case "exhaustion":
      break;
  }
  return rules;
}

export function conditionRules(conditions: readonly ConditionId[]): ConditionRules {
  const combined = noRules();
  for (const id of new Set(conditions)) {
    const rules = rulesFor(id, conditionById.get(id)?.name ?? id);
    combined.rollEffects.push(...rules.rollEffects);
    combined.autoFailSaves.push(...rules.autoFailSaves);
    combined.resistances.push(...rules.resistances);
    combined.speedZero ||= rules.speedZero;
    combined.notes.push(...rules.notes);
  }
  return combined;
}
