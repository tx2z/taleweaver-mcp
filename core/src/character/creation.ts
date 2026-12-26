import { z } from "zod";
import { abilityIdSchema, mapAbilities } from "../abilities.js";
import { err, ok, zodIssuesMessage, type Result } from "../result.js";
import {
  abilityScoreGeneration,
  backgroundAbilityIncrease,
  idSchema,
  skillIdSchema,
  type Background,
  type CharacterClass,
  type ItemStack,
} from "../srd/index.js";
import { deriveSheetCollecting } from "./derive.js";
import {
  armorById,
  backgroundById,
  classById,
  gearById,
  speciesById,
  srdItemName,
  unknownId,
} from "./lookup.js";
import { list, noDuplicates, validateSpellPicks } from "./picks.js";
import { portraitSchema } from "./portraits.js";
import {
  abilityScoresSchema,
  backgroundChoicesSchema,
  characterSheetSchema,
  characterSpellsSchema,
  speciesChoicesSchema,
  type AbilityScores,
  type CharacterSheet,
  type InventoryEntry,
} from "./sheet.js";

const abilityIds = abilityIdSchema.options;
const MAX_LIST = 20;

const MAX_NAME_LENGTH = 60;

/** A single-line name without `#`, so it cannot pose as a heading or a second line in text the model reads. */
const nameSchema = (what: string) =>
  z
    .string()
    .trim()
    .min(1)
    .max(MAX_NAME_LENGTH, `must be at most ${String(MAX_NAME_LENGTH)} characters`)
    .regex(/^[^\n\r#]+$/, "must be one line without '#'")
    .describe(`${what}, one line of at most ${String(MAX_NAME_LENGTH)} characters without '#'.`);

/** Input for a new level 1 character; the stored sheet is built from it. */
export const createCharacterInputSchema = z.object({
  name: nameSchema("The character's name; unique within the campaign"),
  playerName: nameSchema("The name of the player who plays this character"),
  abilityScores: z
    .object({
      method: z
        .enum(["standard-array", "point-buy"])
        .describe(
          "standard-array: assign 15, 14, 13, 12, 10 and 8 once each. point-buy: scores 8 to 15 costing at most 27 points.",
        ),
      scores: abilityScoresSchema.describe("Base scores before the background increase."),
    })
    .describe("How the six ability scores are generated and their base values."),
  species: speciesChoicesSchema.describe("Species and its choices."),
  background: backgroundChoicesSchema
    .extend({
      abilityIncrease: z
        .partialRecord(abilityIdSchema, z.int().min(1).max(2))
        .describe(
          "Increase per ability over the background's three abilities: { int: 2, wis: 1 } or { int: 1, wis: 1, cha: 1 }.",
        ),
    })
    .describe("Background, its tool or feat choices and the ability score increase."),
  class: idSchema.describe("Class id: fighter, rogue, wizard or cleric."),
  portrait: portraitSchema
    .optional()
    .describe(
      "Portrait number (1 to 40) the player chose from the gallery, if any; omit it for a random unused one.",
    ),
  skills: z
    .array(skillIdSchema)
    .max(MAX_LIST)
    .default([])
    .describe("Skill ids picked from the class skill list."),
  featureChoices: z
    .record(idSchema, z.array(idSchema).max(MAX_LIST))
    .refine(
      (choices) => Object.keys(choices).length <= MAX_LIST,
      `at most ${String(MAX_LIST)} feature choices`,
    )
    .default({})
    .describe(
      "Picks for class features that offer a choice, by feature id: { <feature id>: [choice ids] }, e.g. fighting-style, expertise, divine-order.",
    ),
  weaponMasteries: z
    .array(idSchema)
    .max(MAX_LIST)
    .default([])
    .describe("Weapon ids with Mastery, for classes that have it."),
  spells: characterSpellsSchema
    .prefault({})
    .describe("Spells known or prepared, for spellcasting classes."),
});
export type CreateCharacterInput = z.input<typeof createCharacterInputSchema>;
type ParsedInput = z.output<typeof createCharacterInputSchema>;

function abilityScoreProblems({ method, scores }: ParsedInput["abilityScores"]): string[] {
  const { standardArray, pointBuy } = abilityScoreGeneration;
  if (method === "standard-array") {
    const sorted = abilityIds.map((id) => scores[id]).sort((a, b) => b - a);
    return sorted.every((score, index) => score === standardArray[index])
      ? []
      : [
          `abilityScores: standard-array uses each of ${list(standardArray.map(String))} exactly once across the six abilities; got ${abilityIds.map((id) => `${id} ${String(scores[id])}`).join(", ")}.`,
        ];
  }
  const problems: string[] = [];
  const lowest = pointBuy.costs[0]?.score ?? 8;
  const highest = pointBuy.costs.at(-1)?.score ?? 15;
  let spent = 0;
  for (const id of abilityIds) {
    const entry = pointBuy.costs.find((cost) => cost.score === scores[id]);
    if (entry === undefined) {
      problems.push(
        `abilityScores.scores.${id}: point-buy scores go from ${String(lowest)} to ${String(highest)} before the background increase, got ${String(scores[id])}.`,
      );
    } else {
      spent += entry.cost;
    }
  }
  if (problems.length === 0 && spent > pointBuy.budget) {
    problems.push(
      `abilityScores: point-buy costs ${String(spent)} points, the budget is ${String(pointBuy.budget)}.`,
    );
  }
  return problems;
}

function increaseProblems(background: Background, parsed: ParsedInput): string[] {
  const increase = parsed.background.abilityIncrease;
  const granted = abilityIds.flatMap((id) => (increase[id] === undefined ? [] : [id]));
  const path = "background.abilityIncrease";
  const outside = granted.filter((id) => !background.abilities.includes(id));
  if (outside.length > 0) {
    return [
      `${path}: ${background.name} only raises ${list(background.abilities)}; remove ${list(outside)}.`,
    ];
  }
  const values = granted.map((id) => increase[id] ?? 0).sort((a, b) => b - a);
  const valid = backgroundAbilityIncrease.distributions.some(
    (distribution) =>
      distribution.length === values.length &&
      distribution.every((value, index) => value === values[index]),
  );
  if (!valid) {
    return [
      `${path}: give +2 to one of ${list(background.abilities)} and +1 to another, or +1 to each of the three; got ${granted.map((id) => `${id} +${String(increase[id])}`).join(", ") || "nothing"}.`,
    ];
  }
  return granted.flatMap((id) => {
    const total = parsed.abilityScores.scores[id] + (increase[id] ?? 0);
    return total > backgroundAbilityIncrease.maxScore
      ? [
          `${path}: ${id} would be ${String(total)}; the maximum is ${String(backgroundAbilityIncrease.maxScore)}.`,
        ]
      : [];
  });
}

function finalAbilities(parsed: ParsedInput, background: Background): AbilityScores {
  const { scores } = parsed.abilityScores;
  const increase = parsed.background.abilityIncrease;
  return mapAbilities(
    (id) => scores[id] + (background.abilities.includes(id) ? (increase[id] ?? 0) : 0),
  );
}

function classSkillProblems(cls: CharacterClass, skills: readonly string[]): string[] {
  const problems: string[] = [];
  const skillCount = cls.skillChoices.count;
  if (skills.length !== skillCount) {
    problems.push(
      `skills: ${cls.name} picks exactly ${String(skillCount)} skills, got ${String(skills.length)}. Options: ${list(cls.skillChoices.from)}.`,
    );
  }
  const notOnList = skills.filter(
    (skill) => !cls.skillChoices.from.some((allowed) => allowed === skill),
  );
  if (notOnList.length > 0) {
    problems.push(
      `skills: ${list(notOnList)} not on the ${cls.name} list (${list(cls.skillChoices.from)}).`,
    );
  }
  return [...problems, ...noDuplicates("skills", skills)];
}

/** Starting equipment option A: packs are expanded into their contents and the same item from two sources is merged. */
function startingInventory(stacks: readonly ItemStack[]): InventoryEntry[] {
  const merged = new Map<string, InventoryEntry>();
  const add = (id: string, quantity: number, detail?: string): void => {
    const existing = merged.get(id);
    if (existing !== undefined) {
      existing.quantity += quantity;
      return;
    }
    const name = srdItemName(id) ?? id;
    merged.set(id, {
      id,
      name: detail === undefined ? name : `${name} (${detail})`,
      quantity,
      equipped: armorById.has(id),
      attuned: false,
    });
  };
  for (const stack of stacks) {
    const contents = gearById.get(stack.item)?.contents;
    if (contents === undefined) {
      add(stack.item, stack.quantity, stack.detail);
    } else {
      for (const content of contents) {
        add(content.item, content.quantity * stack.quantity);
      }
    }
  }
  return [...merged.values()];
}

/** The background's starting equipment, with the chosen tool in place of its tool group (a Gaming Set). */
function backgroundStacks(background: Background, chosenTool: string | undefined): ItemStack[] {
  const { tool } = background;
  return background.startingEquipment.items.map((stack) =>
    tool.kind === "choice" && stack.item === tool.group && chosenTool !== undefined
      ? { ...stack, item: chosenTool }
      : stack,
  );
}

function assembleSheet(
  parsed: ParsedInput,
  cls: CharacterClass,
  background: Background,
): Result<CharacterSheet, "invalid_character"> {
  const sheet = characterSheetSchema.safeParse({
    name: parsed.name,
    playerName: parsed.playerName,
    species: parsed.species,
    class: cls.id,
    ...(parsed.portrait === undefined ? {} : { portrait: parsed.portrait }),
    level: 1,
    xp: 0,
    background: { id: background.id, tool: parsed.background.tool, feat: parsed.background.feat },
    abilities: finalAbilities(parsed, background),
    skills: parsed.skills,
    featureChoices: parsed.featureChoices,
    weaponMasteries: parsed.weaponMasteries,
    spells: parsed.spells,
    hp: { current: 1 },
    inventory: startingInventory([
      ...cls.startingEquipment.items,
      ...backgroundStacks(background, parsed.background.tool),
    ]),
    coins: { gp: cls.startingEquipment.gp + background.startingEquipment.gp },
  });
  return sheet.success ? ok(sheet.data) : err("invalid_character", zodIssuesMessage(sheet.error));
}

/**
 * Validates a new level 1 character against the SRD and builds the stored sheet with the starting equipment, full
 * Hit Points and fresh uses. Every problem found is reported together so the caller can fix them in one round.
 */
export function createCharacter(
  input: unknown,
): Result<CharacterSheet, "invalid_input" | "invalid_character"> {
  const parsed = createCharacterInputSchema.safeParse(input);
  if (!parsed.success) {
    return err(
      "invalid_input",
      `Invalid character: ${zodIssuesMessage(parsed.error)}. Send { name, playerName, abilityScores: { method, scores }, species, background: { id, abilityIncrease, ... }, class, skills, featureChoices, weaponMasteries, spells }.`,
    );
  }
  const data = parsed.data;
  const problems = abilityScoreProblems(data.abilityScores);

  const cls = classById.get(data.class);
  const species = speciesById.get(data.species.id);
  const background = backgroundById.get(data.background.id);
  if (cls === undefined) {
    problems.push(unknownId("class", data.class, classById.keys()).error.message);
  } else {
    problems.push(...classSkillProblems(cls, data.skills));
  }
  if (species === undefined) {
    problems.push(unknownId("species", data.species.id, speciesById.keys()).error.message);
  }
  if (background === undefined) {
    problems.push(unknownId("background", data.background.id, backgroundById.keys()).error.message);
  } else {
    problems.push(...increaseProblems(background, data));
  }
  if (cls === undefined || species === undefined || background === undefined) {
    return rejected(problems, true);
  }

  const sheet = assembleSheet(data, cls, background);
  if (!sheet.ok) {
    return rejected([...problems, sheet.error.message], true);
  }
  const derived = deriveSheetCollecting(sheet.value);
  if (!derived.ok) {
    return rejected([...problems, derived.error.message], true);
  }
  problems.push(
    ...derived.value.problems,
    ...validateSpellPicks(sheet.value, derived.value.derived, cls, { mode: "creation" }),
  );
  if (problems.length > 0) {
    return rejected(problems);
  }
  return ok({
    ...sheet.value,
    hp: { ...sheet.value.hp, current: derived.value.derived.hitPoints.max },
  });
}

/** `staged` is set when an unknown id stopped the species, feat, feature, weapon mastery and spell checks. */
function rejected(problems: readonly string[], staged = false): Result<never, "invalid_character"> {
  const numbered = problems.map((problem, index) => `${String(index + 1)}. ${problem}`).join("\n");
  return err(
    "invalid_character",
    `The character can't be created yet: ${String(problems.length)} problem${problems.length === 1 ? "" : "s"}.\n${numbered}\nFix all of them and send the character again.${staged ? " The species, background feat, class feature, weapon mastery and spell checks run once these are fixed, so more problems may follow." : ""}`,
  );
}
