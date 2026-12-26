import {
  skillIdSchema,
  type Background,
  type CharacterClass,
  type ClassFeature,
  type Feat,
  type SkillId,
  type Species,
  type SpellListId,
} from "../srd/index.js";
import type { DerivedSheet } from "./derived.js";
import { isProficientWith } from "./proficiency.js";
import { featById, gearById, listSpells, spellById, unknownId, weaponById } from "./lookup.js";
import type { CharacterSheet, CharacterSpells, FeatChoices } from "./sheet.js";

export const list = (values: Iterable<string>): string => [...values].join(", ");

/** One problem line for a pick list: the sentences found, an optional note and the valid options, listed once. */
function withOptions(
  path: string,
  sentences: readonly string[],
  options: readonly string[],
  note?: string,
): string[] {
  return sentences.length === 0
    ? []
    : [
        `${path}: ${[
          ...sentences,
          ...(note === undefined ? [] : [note]),
          ...(options.length === 0 ? [] : [`Options: ${list(options)}.`]),
        ].join(" ")}`,
      ];
}

function duplicates(values: readonly string[]): string[] {
  return [...new Set(values.filter((value, index) => values.indexOf(value) !== index))];
}

export function noDuplicates(path: string, values: readonly string[]): string[] {
  const repeated = duplicates(values);
  return repeated.length > 0
    ? [`${path}: ${list(repeated)} picked more than once; every pick must be different.`]
    : [];
}

/** Spell level range of the spells a character can prepare, e.g. `1` or `1-2`. */
const spellLevels = (maxLevel: number): string => (maxLevel === 1 ? "1" : `1-${String(maxLevel)}`);

const originFeats = (): string[] =>
  [...featById.values()].filter((feat) => feat.category === "origin").map((f) => f.id);

function featureChoiceCount(feature: ClassFeature): number {
  const choice = feature.choice;
  switch (choice?.kind) {
    case undefined:
      return 0;
    case "feat":
    case "options":
      return 1;
    case "expertise":
    case "spellbook-spells":
      return choice.count;
  }
}

const featsInCategory = (category: Feat["category"]): string[] =>
  [...featById.values()].filter((feat) => feat.category === category).map((feat) => feat.id);

function featureChoiceHint(feature: ClassFeature, ctx: FeatureChoiceContext): string {
  const choice = feature.choice;
  switch (choice?.kind) {
    case undefined:
      return "";
    case "feat":
      return `one of ${list(featsInCategory(choice.category))}`;
    case "options":
      return `one of ${list(choice.options.map((option) => option.id))}`;
    case "expertise":
      return choice.from === undefined
        ? `skills you are proficient in (${list(ctx.proficient)})`
        : `skills from ${list(choice.from)} you are proficient in`;
    case "spellbook-spells":
      return `${choice.school} spells of level 1-${String(choice.maxSpellLevel)}`;
  }
}

/** What the picks of a feature choice are checked against. */
export interface FeatureChoiceContext {
  proficient: ReadonlySet<SkillId>;
  /** Spell list of the class, when it casts spells. */
  spellList: SpellListId | undefined;
}

function featureChoiceValueProblems(
  feature: ClassFeature,
  picks: readonly string[],
  ctx: FeatureChoiceContext,
): string[] {
  const choice = feature.choice;
  const path = `featureChoices.${feature.id}`;
  const problems: string[] = [];
  switch (choice?.kind) {
    case undefined:
      break;
    case "feat":
      for (const pick of picks) {
        const feat = featById.get(pick);
        if (feat === undefined) {
          problems.push(
            `${path}: ${unknownId(feature.name, pick, featsInCategory(choice.category)).error.message}`,
          );
        } else if (feat.category !== choice.category) {
          problems.push(`${path}: ${feat.name} is not a ${choice.category.replace("-", " ")}.`);
        }
      }
      break;
    case "options": {
      const ids = choice.options.map((option) => option.id);
      for (const pick of picks.filter((id) => !ids.includes(id))) {
        problems.push(`${path}: ${unknownId(`${feature.name} option`, pick, ids).error.message}`);
      }
      break;
    }
    case "expertise":
      for (const pick of picks) {
        const skill = skillIdSchema.safeParse(pick);
        if (!skill.success) {
          problems.push(
            `${path}: ${unknownId("skill", pick, skillIdSchema.options).error.message}`,
          );
        } else if (choice.from !== undefined && !choice.from.includes(skill.data)) {
          problems.push(`${path}: Expertise must be one of ${list(choice.from)}, got ${pick}.`);
        } else if (!ctx.proficient.has(skill.data)) {
          problems.push(`${path}: Expertise needs proficiency: ${pick} is not a proficient skill.`);
        }
      }
      break;
    case "spellbook-spells":
      for (const pick of picks) {
        const spell = spellById.get(pick);
        const onList =
          ctx.spellList !== undefined &&
          spell !== undefined &&
          listSpells(ctx.spellList, spell.level).includes(pick);
        if (
          spell === undefined ||
          !onList ||
          spell.school !== choice.school ||
          spell.level < 1 ||
          spell.level > choice.maxSpellLevel
        ) {
          problems.push(
            `${path}: ${pick} must be a ${ctx.spellList ?? "class"} spell of the ${choice.school} school and level 1-${String(choice.maxSpellLevel)}.`,
          );
        }
      }
      break;
  }
  return problems;
}

/** Picks for feature choices whose feature is not among the features that choose now. */
export function unknownChoiceKeys(
  choosable: readonly ClassFeature[],
  picks: Readonly<Record<string, readonly string[]>>,
  where: string,
): string[] {
  const known = choosable.map((feature) => feature.id);
  return Object.keys(picks)
    .filter((key) => !known.includes(key))
    .map(
      (key) =>
        `featureChoices.${key}: no choice to make ${where}${known.length > 0 ? `; choices ${where}: ${list(known)}` : ""}. Remove it.`,
    );
}

/**
 * Checks the picks for the class and subclass features given: every feature with a choice needs the right number of
 * distinct valid picks and picks for other features are rejected.
 */
export function validateFeatureChoices(
  features: readonly ClassFeature[],
  picks: Readonly<Record<string, readonly string[]>>,
  ctx: FeatureChoiceContext,
  where: string,
): string[] {
  const choosable = features.filter((feature) => feature.choice !== undefined);
  const problems: string[] = [];
  for (const feature of choosable) {
    const given = picks[feature.id] ?? [];
    const count = featureChoiceCount(feature);
    const path = `featureChoices.${feature.id}`;
    if (given.length !== count) {
      problems.push(
        `${path}: ${feature.name} needs exactly ${String(count)} pick${count === 1 ? "" : "s"} (${featureChoiceHint(feature, ctx)}), got ${String(given.length)}.`,
      );
    }
    problems.push(...noDuplicates(path, given), ...featureChoiceValueProblems(feature, given, ctx));
  }
  return [...problems, ...unknownChoiceKeys(choosable, picks, where)];
}

/**
 * Checks the picks of a feat: the counts its choices must have, that every spell is on the chosen list and that no
 * pick is given for a choice the feat does not offer.
 */
export function validateFeatPicks(
  label: string,
  feat: Feat,
  picks: FeatChoices,
  listNote?: string,
): string[] {
  const problems: string[] = [];
  const choice = feat.choice;
  const path = `${label}.feat`;
  const expect = (
    field: "cantrips" | "spells",
    count: number,
    spellList: SpellListId | undefined,
  ): void => {
    const ids = picks[field];
    const level = field === "cantrips" ? 0 : 1;
    const valid = spellList === undefined ? undefined : listSpells(spellList, level);
    const sentences: string[] = [];
    if (ids.length !== count) {
      sentences.push(`${feat.name} needs exactly ${String(count)}, got ${String(ids.length)}.`);
    }
    const bad = valid === undefined ? [] : ids.filter((id) => !valid.includes(id));
    if (bad.length > 0) {
      sentences.push(
        `${list(bad)} not on the ${String(spellList)} level ${String(level)} spell list.`,
      );
    }
    problems.push(...withOptions(`${path}.${field}`, sentences, valid ?? [], listNote));
    problems.push(...noDuplicates(`${path}.${field}`, ids));
  };
  if (choice?.kind === "spell-list") {
    const { spellList } = picks;
    if (spellList === undefined || !choice.lists.includes(spellList)) {
      problems.push(`${path}.spellList: ${feat.name} needs a spell list: ${list(choice.lists)}.`);
    }
    if (picks.spellcastingAbility === undefined) {
      problems.push(`${path}.spellcastingAbility: ${feat.name} needs int, wis or cha.`);
    }
    expect("cantrips", choice.cantrips, spellList);
    expect("spells", choice.level1Spells, spellList);
  } else if (picks.cantrips.length + picks.spells.length > 0) {
    problems.push(`${path}: ${feat.name} grants no spells; remove cantrips and spells.`);
  }
  if (choice?.kind === "skill-or-tool-proficiencies") {
    const total = picks.skills.length + picks.tools.length;
    if (total !== choice.count) {
      problems.push(
        `${path}: ${feat.name} needs exactly ${String(choice.count)} skills or tools in total, got ${String(total)}.`,
      );
    }
    problems.push(
      ...noDuplicates(`${path}.skills`, picks.skills),
      ...noDuplicates(`${path}.tools`, picks.tools),
    );
    const tools = [...gearById.values()]
      .filter((gear) => gear.category === "tool")
      .map((gear) => gear.id);
    for (const tool of picks.tools.filter((id) => !tools.includes(id))) {
      problems.push(`${path}.tools: ${unknownId(`${feat.name} tool`, tool, tools).error.message}`);
    }
  } else if (picks.skills.length + picks.tools.length > 0) {
    problems.push(`${path}: ${feat.name} grants no proficiencies; remove skills and tools.`);
  }
  return problems;
}

/** Checks the species' skill and origin feat picks, including the feat's own picks. */
export function validateSpeciesPicks(
  species: Species,
  picks: CharacterSheet["species"],
  background: Background,
  backgroundPicks: FeatChoices,
): string[] {
  const problems: string[] = [];
  const skillTrait = species.traits.find((trait) => trait.choice?.kind === "skill");
  const allowed = skillTrait?.choice?.kind === "skill" ? skillTrait.choice.from : undefined;
  if (skillTrait === undefined && picks.skill !== undefined) {
    problems.push(`species.skill: ${species.name} has no skill choice; remove species.skill.`);
  } else if (skillTrait !== undefined && picks.skill === undefined) {
    problems.push(
      `species.skill: ${skillTrait.name} needs a skill${allowed === undefined ? "" : ` from ${list(allowed)}`}.`,
    );
  } else if (
    skillTrait !== undefined &&
    picks.skill !== undefined &&
    allowed?.includes(picks.skill) === false
  ) {
    problems.push(`species.skill: ${skillTrait.name} skill must be one of ${list(allowed)}.`);
  }

  const featTrait = species.traits.find((trait) => trait.choice?.kind === "origin-feat");
  if (featTrait === undefined) {
    return picks.feat === undefined
      ? problems
      : [
          ...problems,
          `species.feat: ${species.name} has no origin feat choice; remove species.feat.`,
        ];
  }
  if (picks.feat === undefined) {
    return [
      ...problems,
      `species.feat: ${featTrait.name} needs an origin feat: ${list(originFeats())}.`,
    ];
  }
  const feat = featById.get(picks.feat.feat);
  if (feat === undefined) {
    return [
      ...problems,
      `species.feat: ${unknownId("feat", picks.feat.feat, featById.keys()).error.message}`,
    ];
  }
  if (feat.category !== "origin") {
    return [...problems, `species.feat: ${feat.name} is not an origin feat.`];
  }
  problems.push(...validateFeatPicks("species", feat, picks.feat));
  if (feat.id === background.originFeat.feat) {
    if (feat.choice?.kind !== "spell-list" || picks.feat.spellList === backgroundPicks.spellList) {
      problems.push(
        `species.feat: ${feat.name} is already the ${background.name} feat; pick a different origin feat${feat.choice?.kind === "spell-list" ? " or a different spell list" : ""}.`,
      );
    }
  }
  return problems;
}

/** Checks the Weapon Mastery picks: exactly `limit` distinct weapons the class is proficient with. */
export function validateWeaponMasteries(
  cls: CharacterClass,
  limit: number,
  picks: readonly string[],
): string[] {
  if (limit === 0) {
    return picks.length > 0
      ? [`weaponMasteries: ${cls.name} has no Weapon Mastery at this level; leave it empty.`]
      : [];
  }
  const eligible = [...weaponById.values()].filter((weapon) =>
    isProficientWith(weapon, cls.weaponTraining),
  );
  const sentences: string[] = [];
  if (picks.length !== limit) {
    sentences.push(
      `${cls.name} masters exactly ${String(limit)} kinds of weapon, got ${String(picks.length)}.`,
    );
  }
  const bad = picks.filter((id) => !eligible.some((weapon) => weapon.id === id));
  if (bad.length > 0) {
    sentences.push(`${list(bad)} not a weapon ${cls.name} is proficient with.`);
  }
  return [
    ...withOptions(
      "weaponMasteries",
      sentences,
      eligible.map((weapon) => weapon.id),
    ),
    ...noDuplicates("weaponMasteries", picks),
  ];
}

/** Spells on a class that doesn't cast spells. */
export function validateNoSpells(cls: CharacterClass, spells: CharacterSpells): string[] {
  return cls.spellcasting === undefined &&
    spells.cantrips.length + spells.prepared.length + spells.spellbook.length > 0
    ? [`spells: ${cls.name} doesn't cast spells; leave spells empty.`]
    : [];
}

/**
 * Spell picks as the sheet is built (`creation`), levels up or changes later. `before` is the stored spell lists the
 * new ones replace.
 */
type SpellPickRule =
  { mode: "creation" } | { mode: "level-up" | "change"; before: CharacterSpells };

/**
 * Checks cantrips, prepared spells and the wizard spellbook against the class list and the limits of the derived
 * sheet. Cantrips and (at creation and level-up) prepared spells must match the class table exactly. The spellbook
 * starts with the free spells, keeps every spell it had (spells only enter it) and gains the free spells of the
 * level at level-up.
 */
export function validateSpellPicks(
  sheet: CharacterSheet,
  derived: DerivedSheet,
  cls: CharacterClass,
  rule: SpellPickRule,
): string[] {
  const { cantrips, prepared, spellbook } = sheet.spells;
  const casting = cls.spellcasting;
  const caster = derived.spellcasting;
  if (casting === undefined || caster === undefined) {
    return validateNoSpells(cls, sheet.spells);
  }
  const maxSlotLevel = caster.slots.length;
  const levels = spellLevels(maxSlotLevel);
  const problems = [
    ...noDuplicates("spells.cantrips", cantrips),
    ...noDuplicates("spells.prepared", prepared),
    ...noDuplicates("spells.spellbook", spellbook),
  ];
  const outside = (ids: readonly string[], valid: readonly string[]): string[] =>
    ids.filter((id) => !valid.includes(id));

  const validCantrips = listSpells(casting.list, 0);
  const cantripSentences: string[] = [];
  if (cantrips.length !== caster.cantripsKnown) {
    cantripSentences.push(
      `${cls.name} knows exactly ${String(caster.cantripsKnown)} cantrips, got ${String(cantrips.length)}.`,
    );
  }
  const badCantrips = outside(cantrips, validCantrips);
  if (badCantrips.length > 0) {
    cantripSentences.push(`${list(badCantrips)} not on the ${casting.list} cantrip list.`);
  }
  problems.push(...withOptions("spells.cantrips", cantripSentences, validCantrips));

  const spellbookRule = casting.spellbook;
  let preparable = Array.from({ length: maxSlotLevel }, (_, index) =>
    listSpells(casting.list, index + 1),
  ).flat();
  if (spellbookRule !== undefined) {
    const bookSentences: string[] = [];
    if (rule.mode === "creation") {
      if (spellbook.length !== spellbookRule.startingSpells) {
        bookSentences.push(
          `The spellbook starts with exactly ${String(spellbookRule.startingSpells)} level ${levels} spells, got ${String(spellbook.length)}.`,
        );
      }
    } else {
      const removed = outside(rule.before.spellbook, spellbook);
      if (removed.length > 0) {
        problems.push(
          `spells.spellbook: spells only enter the spellbook; ${list(removed)} can't be removed.`,
        );
      }
      const added = outside(spellbook, rule.before.spellbook).length;
      if (rule.mode === "level-up" && added !== spellbookRule.spellsPerLevel) {
        problems.push(
          `spells.spellbook: the spellbook gains exactly ${String(spellbookRule.spellsPerLevel)} level ${levels} spells at level ${String(sheet.level)}, got ${String(added)}.`,
        );
      }
    }
    const badBook = outside(spellbook, preparable);
    if (badBook.length > 0) {
      bookSentences.push(`${list(badBook)} not ${casting.list} spells of level ${levels}.`);
    }
    problems.push(...withOptions("spells.spellbook", bookSentences, preparable));
    preparable = caster.spellbook.filter((id) => preparable.includes(id));
  } else if (spellbook.length > 0) {
    problems.push(`spells.spellbook: ${cls.name} has no spellbook; leave it empty.`);
  }

  const exact = rule.mode !== "change";
  const preparedSentences: string[] = [];
  if (prepared.length > caster.preparedLimit || (exact && prepared.length < caster.preparedLimit)) {
    preparedSentences.push(
      `${cls.name} prepares ${exact ? "exactly" : "at most"} ${String(caster.preparedLimit)} level 1+ spells at level ${String(sheet.level)}, got ${String(prepared.length)}; send the full list.`,
    );
  }
  const always = derived.spells.filter(
    (spell) => spell.alwaysPrepared && spell.origin === cls.name,
  );
  const redundant = prepared.filter((id) => always.some((spell) => spell.id === id));
  if (redundant.length > 0) {
    problems.push(
      `spells.prepared: ${list(redundant)} already always prepared by the subclass; leave them out of the list.`,
    );
  }
  const badPrepared = outside(prepared, preparable);
  if (badPrepared.length > 0) {
    const source =
      spellbookRule === undefined
        ? `${casting.list} spells of level ${levels}`
        : "spells in the spellbook";
    preparedSentences.push(`${list(badPrepared)} not among the ${source}.`);
  }
  problems.push(...withOptions("spells.prepared", preparedSentences, preparable));
  return problems;
}
