import { ok } from "../result.js";
import { levelXpThresholds } from "../srd/index.js";
import type { ChangeOf } from "./change-schema.js";
import { reject, type ChangeContext, type ChangeResult } from "./change-support.js";
import { deriveSheet } from "./derive.js";
import { classById } from "./lookup.js";
import { unknownChoiceKeys, validateSpellPicks } from "./picks.js";
import { mergeSpells, type CharacterSheet } from "./sheet.js";

/** Moves the character up one level (fixed Hit Points, new features and choices) once the XP threshold is reached. */
export function applyLevelUp(
  { sheet, derived }: ChangeContext,
  change: ChangeOf<"level_up">,
): ChangeResult {
  if (sheet.hp.current === 0) {
    return reject(`${sheet.name} has 0 HP; heal the character before leveling up.`);
  }
  const level = sheet.level + 1;
  const threshold = levelXpThresholds.find((candidate) => candidate.level === level);
  if (threshold === undefined) {
    return reject(
      `${sheet.name} is at the highest level this rules set covers (level ${String(sheet.level)}).`,
    );
  }
  if (sheet.xp < threshold.xp) {
    return reject(
      `Level ${String(level)} needs ${String(threshold.xp)} XP; ${sheet.name} has ${String(sheet.xp)}.`,
    );
  }
  const cls = classById.get(sheet.class);
  if (cls === undefined) {
    return reject(`Unknown class '${sheet.class}'.`);
  }
  const problems: string[] = [];
  const grantsSubclass = level === cls.subclassLevel;
  const subclass = cls.subclasses.find((candidate) => candidate.id === change.subclass);
  if (grantsSubclass && subclass === undefined) {
    problems.push(
      `subclass: level ${String(level)} needs a ${cls.name} subclass: ${cls.subclasses.map((s) => s.id).join(", ")}.`,
    );
  }
  if (!grantsSubclass && change.subclass !== undefined) {
    problems.push(
      `subclass: ${cls.name} chooses a subclass at level ${String(cls.subclassLevel)}; remove it.`,
    );
  }
  const gained = [...cls.features, ...(subclass?.features ?? [])].filter(
    (feature) => feature.level === level && feature.choice !== undefined,
  );
  problems.push(...unknownChoiceKeys(gained, change.featureChoices, `at level ${String(level)}`));

  const next: CharacterSheet = {
    ...sheet,
    level,
    ...(subclass === undefined ? {} : { subclass: subclass.id }),
    featureChoices: { ...sheet.featureChoices, ...change.featureChoices },
    spells: mergeSpells(sheet.spells, change.spells ?? {}),
  };
  const leveled = deriveSheet(next);
  if (leveled.ok) {
    problems.push(
      ...validateSpellPicks(next, leveled.value, cls, { mode: "level-up", before: sheet.spells }),
    );
  } else {
    problems.push(leveled.error.message);
  }
  if (problems.length > 0 || !leveled.ok) {
    return reject(`Level ${String(level)} can't be applied yet: ${problems.join(" ")}`);
  }
  const hpGained = leveled.value.hitPoints.max - derived.hitPoints.max;
  return ok({
    sheet: { ...next, hp: { ...next.hp, current: next.hp.current + hpGained } },
    text: `level ${String(level)} ${cls.name}${subclass === undefined ? "" : ` (${subclass.name})`}: Hit Point maximum +${String(hpGained)} (now ${String(leveled.value.hitPoints.max)})`,
    derived: {
      ...leveled.value,
      hitPoints: { ...leveled.value.hitPoints, current: next.hp.current + hpGained },
    },
  });
}
