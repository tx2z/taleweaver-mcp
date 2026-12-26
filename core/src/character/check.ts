import { z } from "zod";
import { abilityIdSchema, abilityTitles, type AbilityId } from "../abilities.js";
import {
  d20DiceProblem,
  d20TestInputSchema,
  dieValuesSchema,
  resolveRollMode,
  rollModeSchema,
  type D20TestInput,
  type RollMode,
} from "../d20.js";
import { err, ok, zodIssuesMessage, type Result } from "../result.js";
import { conditionIdSchema, idSchema } from "../srd/index.js";
import { testKindSchema, type DerivedSheet, type ModifierPart } from "./derived.js";
import { gearById } from "./lookup.js";
import { proficiencyPart } from "./parts.js";
import { matchingRollEffects, type RollContext } from "./roll-effects.js";

export const checkRequestSchema = z.object({
  kind: testKindSchema.describe(
    "ability: ability check (name = ability); skill: skill check (name = skill); save: saving throw (name = ability); attack: attack roll (name = weapon or spell); initiative: no name needed.",
  ),
  name: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .optional()
    .describe(
      "What is tested. ability and save: an ability (dex or dexterity). skill: a skill id (stealth, sleight-of-hand). attack: a weapon id from the character's inventory, unarmed-strike, or an attack spell id. Not needed for initiative.",
    ),
  dc: z
    .int()
    .optional()
    .describe(
      "Difficulty Class to beat. For an attack, the target's Armor Class. Omit it to just get the total.",
    ),
  advantage: rollModeSchema
    .optional()
    .describe(
      "Advantage or Disadvantage you grant on top of the character's own sources (conditions, armor, features). Advantage and Disadvantage cancel each other out.",
    ),
  dieValues: dieValuesSchema
    .optional()
    .describe(
      "Physical d20 results from the players: one die, or both dice when the roll has Advantage or Disadvantage (the server says so if you send the wrong count). Omit only after the player agreed to an app roll.",
    ),
  against: conditionIdSchema
    .optional()
    .describe(
      "Condition the saving throw is made against, for Advantage such as Dwarven Resilience (poisoned).",
    ),
  tool: idSchema
    .optional()
    .describe(
      "Tool id (e.g. thieves-tools) for an ability check made with a tool; adds the proficiency bonus when the character is proficient with it.",
    ),
});
export type CheckRequest = z.input<typeof checkRequestSchema>;

export const builtD20TestSchema = z.object({
  /** Valid input for `d20Test`. */
  input: d20TestInputSchema,
  /** Readable name of the test, e.g. `Dexterity (Stealth) check`. */
  label: z.string(),
  advantageSources: z.array(z.string()),
  disadvantageSources: z.array(z.string()),
  /** Set when the character automatically fails the test, with the reason; no roll should be made. */
  autoFail: z.string().optional(),
  notes: z.array(z.string()),
});
export type BuiltD20Test = z.infer<typeof builtD20TestSchema>;

type BuildError = "invalid_request" | "unknown_target";

/** Ability ids and full names (`dex`, `dexterity`) that name an ability. */
const abilityNames = new Map<string, AbilityId>();
for (const id of abilityIdSchema.options) {
  abilityNames.set(id, id);
  abilityNames.set(abilityTitles[id].toLowerCase(), id);
}

/** Lowercase kebab form so `Sleight of Hand`, `sleight_of_hand` and `sleight-of-hand` match. */
function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[\s_/]+/g, "-");
}

interface Target {
  context: RollContext;
  d20Kind: D20TestInput["kind"];
  label: string;
  modifier: { parts: ModifierPart[] };
  /** Lowest natural d20 that is a Critical Hit, for weapon attacks. */
  criticalRange?: number;
}

/** An ability check made with a tool: the proficiency bonus is added when the character is proficient with it. */
function toolCheck(
  derived: DerivedSheet,
  ability: AbilityId,
  toolId: string,
): Result<Pick<Target, "label" | "modifier">, "unknown_target"> {
  const tool = gearById.get(toolId);
  if (tool?.category !== "tool") {
    const ids = [...gearById.values()]
      .filter((gear) => gear.category === "tool")
      .map((gear) => gear.id);
    return err("unknown_target", `Unknown tool '${toolId}'. Use one of: ${ids.join(", ")}.`);
  }
  const base = derived.abilityChecks[ability];
  const proficient = derived.proficiencies.tools.includes(tool.id);
  const parts = proficient
    ? [...base.parts, proficiencyPart(derived.proficiencyBonus)]
    : base.parts;
  return ok({
    label: `${abilityTitles[ability]} (${tool.name}) check`,
    modifier: { parts },
  });
}

function resolveTarget(
  derived: DerivedSheet,
  request: z.output<typeof checkRequestSchema>,
): Result<Target, BuildError> {
  const { kind, name } = request;
  if (request.tool !== undefined && kind !== "ability") {
    return err(
      "invalid_request",
      `A tool applies only to ability checks (kind 'ability'), not to kind '${kind}'.`,
    );
  }
  if (kind === "initiative") {
    return ok({
      context: { kind, ability: "dex" },
      d20Kind: "ability_check",
      label: "Initiative",
      modifier: derived.initiative,
    });
  }
  if (name === undefined) {
    return err("invalid_request", `Check kind '${kind}' needs a name.`);
  }
  const key = normalizeName(name);
  const ability = abilityNames.get(key);
  switch (kind) {
    case "ability":
    case "save": {
      if (ability === undefined) {
        return err(
          "unknown_target",
          `Unknown ability '${name}'. Use one of: ${Object.keys(derived.abilities).join(", ")}.`,
        );
      }
      const isSave = kind === "save";
      const context = {
        kind,
        ability,
        ...(request.against === undefined ? {} : { against: request.against }),
      };
      if (request.tool !== undefined) {
        const tool = toolCheck(derived, ability, request.tool);
        return tool.ok ? ok({ context, d20Kind: "ability_check", ...tool.value }) : tool;
      }
      return ok({
        context,
        d20Kind: isSave ? "saving_throw" : "ability_check",
        label: `${abilityTitles[ability]} ${isSave ? "saving throw" : "check"}`,
        modifier: isSave ? derived.savingThrows[ability] : derived.abilityChecks[ability],
      });
    }
    case "skill": {
      const skill = derived.skills.find(
        (candidate) => candidate.id === key || normalizeName(candidate.name) === key,
      );
      if (skill === undefined) {
        return err(
          "unknown_target",
          `Unknown skill '${name}'. Use one of: ${derived.skills.map((s) => s.id).join(", ")}.`,
        );
      }
      return ok({
        context: { kind, ability: skill.ability, skill: skill.id },
        d20Kind: "ability_check",
        label: `${abilityTitles[skill.ability]} (${skill.name}) check`,
        modifier: skill,
      });
    }
    case "attack": {
      const attack = derived.attacks.find(
        (candidate) => candidate.id === key || normalizeName(candidate.name) === key,
      );
      if (attack?.missingAmmunition !== undefined) {
        return err("unknown_target", `${attack.name} ${attack.missingAmmunition}.`);
      }
      if (attack !== undefined) {
        return ok({
          context: { kind, ability: attack.ability },
          d20Kind: "attack_roll",
          label: `${attack.name} attack`,
          modifier: attack,
          criticalRange: attack.criticalRange,
        });
      }
      const spell = derived.spells.find(
        (candidate) => candidate.id === key && candidate.attack !== undefined,
      );
      if (spell?.attack !== undefined) {
        return ok({
          context: { kind, ability: spell.ability },
          d20Kind: "attack_roll",
          label: `${spell.name} spell attack`,
          modifier: spell.attack,
        });
      }
      const available = [
        ...derived.attacks.map((candidate) => candidate.id),
        ...derived.spells
          .filter((candidate) => candidate.attack !== undefined)
          .map((candidate) => candidate.id),
      ];
      return err(
        "unknown_target",
        `'${name}' is not an attack this character can make. Use a weapon the character carries, or one of: ${available.join(", ")}.`,
      );
    }
  }
}

/** Names what produced the roll mode, so the message can tell the DM where Advantage or Disadvantage comes from. */
function modeCause(
  mode: RollMode,
  advantage: readonly string[],
  disadvantage: readonly string[],
): string | undefined {
  if (mode === "none") {
    return advantage.length > 0
      ? `${advantage.join(", ")} cancels ${disadvantage.join(", ")}`
      : undefined;
  }
  return (mode === "advantage" ? advantage : disadvantage).join(", ");
}

/**
 * Builds the `d20Test` input for a character's check: labeled modifiers from the derived sheet and the roll mode
 * that results from the DM's request combined with every Advantage and Disadvantage source on the sheet.
 */
export function buildD20Input(
  derived: DerivedSheet,
  request: unknown,
): Result<BuiltD20Test, BuildError> {
  const parsed = checkRequestSchema.safeParse(request);
  if (!parsed.success) {
    return err(
      "invalid_request",
      `Invalid check: ${zodIssuesMessage(parsed.error)}. Send { kind: ability|skill|save|attack|initiative, name, dc?, advantage?, dieValues?, against?, tool? }.`,
    );
  }
  const target = resolveTarget(derived, parsed.data);
  if (!target.ok) {
    return target;
  }
  const { context, d20Kind, label, modifier, criticalRange } = target.value;
  const sources = matchingRollEffects(derived.rollEffects, context);
  const requested = parsed.data.advantage;
  const advantageSources =
    requested === "advantage" ? [...sources.advantage, "DM"] : sources.advantage;
  const disadvantageSources =
    requested === "disadvantage" ? [...sources.disadvantage, "DM"] : sources.disadvantage;
  const failedSave =
    context.kind === "save"
      ? derived.autoFailSaves.find((fail) => fail.abilities.includes(context.ability))
      : undefined;

  const input = d20TestInputSchema.safeParse({
    kind: d20Kind,
    modifiers: modifier.parts,
    mode: resolveRollMode(advantageSources.length > 0, disadvantageSources.length > 0),
    ...(parsed.data.dc === undefined ? {} : { dc: parsed.data.dc }),
    ...(parsed.data.dieValues === undefined ? {} : { dieValues: parsed.data.dieValues }),
    ...(criticalRange === undefined || criticalRange === 20 ? {} : { criticalRange }),
    ...(derived.rerollNaturalOne ? { rerollNaturalOne: true } : {}),
  });
  if (!input.success) {
    return err("invalid_request", `Invalid check: ${zodIssuesMessage(input.error)}.`);
  }
  const { mode, dieValues } = input.data;
  const diceProblem =
    dieValues === undefined
      ? undefined
      : d20DiceProblem(
          mode,
          dieValues.length,
          modeCause(mode, advantageSources, disadvantageSources),
        );
  if (diceProblem !== undefined) {
    return err("invalid_request", diceProblem);
  }
  return ok({
    input: input.data,
    label,
    advantageSources,
    disadvantageSources,
    ...(failedSave === undefined
      ? {}
      : { autoFail: `${failedSave.source}: automatically fails ${label}.` }),
    notes: derived.notes,
  });
}
