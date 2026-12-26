import type { AbilityId } from "../abilities.js";
import type { Feat } from "../srd/index.js";
import type { DerivedSheet, DerivedSpell, ModifierPart, UseSource } from "./derived.js";
import { spellById } from "./lookup.js";
import { abilityPart, breakdown, proficiencyPart } from "./parts.js";
import type { Resolved } from "./resolve.js";
import type { FeatChoices } from "./sheet.js";

interface SpellContext {
  mods: Record<AbilityId, number>;
  proficiency: number;
  exhaustion: number;
  /** Cantrips added to the class's cantrips known by effects. */
  extraCantrips: number;
}

interface DerivedSpells {
  spellcasting: DerivedSheet["spellcasting"];
  spells: DerivedSpell[];
  spellUses: UseSource[];
}

/** Spell save DC and spell attack roll (with the Exhaustion penalty) of a spellcasting ability. */
function spellNumbers(
  ability: AbilityId,
  context: SpellContext,
): { saveDc: number; attack: { modifier: number; parts: ModifierPart[] } } {
  const { mods, proficiency, exhaustion } = context;
  return {
    saveDc: 8 + mods[ability] + proficiency,
    attack: breakdown([abilityPart(ability, mods), proficiencyPart(proficiency)], exhaustion),
  };
}

function makeSpell(
  id: string,
  origin: string,
  ability: AbilityId,
  context: SpellContext,
  extra: { alwaysPrepared: boolean; usesId?: string },
): DerivedSpell[] {
  const spell = spellById.get(id);
  if (spell === undefined) {
    return [];
  }
  const { saveDc, attack } = spellNumbers(ability, context);
  return [
    {
      id: spell.id,
      name: spell.name,
      level: spell.level,
      origin,
      ability,
      saveDc,
      ...(spell.attack === undefined ? {} : { attack: { type: spell.attack, ...attack } }),
      ...(spell.save === undefined ? {} : { save: spell.save }),
      alwaysPrepared: extra.alwaysPrepared,
      ...(extra.usesId === undefined ? {} : { usesId: extra.usesId }),
    },
  ];
}

function classSpells(
  resolved: Resolved,
  context: SpellContext,
): Pick<DerivedSpells, "spellcasting" | "spells"> {
  const { sheet, cls, classLevel, subclass, extraSpellbook } = resolved;
  const casting = cls.spellcasting;
  if (casting === undefined) {
    return { spellcasting: undefined, spells: [] };
  }
  const { ability } = casting;
  const always = new Set(
    (subclass?.alwaysPreparedSpells ?? [])
      .filter((entry) => entry.level <= sheet.level)
      .flatMap((entry) => entry.spells),
  );
  const chosen = new Set(
    [...sheet.spells.cantrips, ...sheet.spells.prepared].filter((id) => !always.has(id)),
  );
  const spells = [
    ...[...chosen].flatMap((id) =>
      makeSpell(id, cls.name, ability, context, { alwaysPrepared: false }),
    ),
    ...[...always].flatMap((id) =>
      makeSpell(id, cls.name, ability, context, { alwaysPrepared: true }),
    ),
  ];
  const spellbook =
    casting.spellbook === undefined
      ? []
      : [...new Set([...sheet.spells.spellbook, ...extraSpellbook])];
  const { saveDc, attack } = spellNumbers(ability, context);
  return {
    spellcasting: {
      ability,
      saveDc,
      attackModifier: attack.modifier,
      cantripsKnown: (classLevel.cantripsKnown ?? 0) + context.extraCantrips,
      preparedLimit: classLevel.preparedSpells ?? 0,
      slots: (classLevel.spellSlots ?? []).map((max, index) => {
        const used = sheet.spellSlotsUsed[index] ?? 0;
        return { level: index + 1, max, used, remaining: Math.max(0, max - used) };
      }),
      spellbook,
    },
    spells,
  };
}

function speciesSpells(
  resolved: Resolved,
  context: SpellContext,
): Pick<DerivedSpells, "spells" | "spellUses"> {
  const { sheet, species, lineage } = resolved;
  const ability = sheet.species.spellcastingAbility;
  if (ability === undefined) {
    return { spells: [], spellUses: [] };
  }
  const origin = lineage?.name ?? species.name;
  const lineageCantrips = (lineage?.cantrips ?? []).map((id, index) =>
    index === 0 ? (sheet.species.lineageCantrip ?? id) : id,
  );
  const traitCantrips = species.traits.flatMap((trait) => trait.cantrips ?? []);
  const granted = (lineage?.spells ?? []).filter((entry) => entry.characterLevel <= sheet.level);
  return {
    spells: [
      ...[...lineageCantrips, ...traitCantrips].flatMap((id) =>
        makeSpell(id, origin, ability, context, { alwaysPrepared: true }),
      ),
      ...granted.flatMap((entry) =>
        makeSpell(entry.spell, origin, ability, context, {
          alwaysPrepared: true,
          ...(entry.uses === undefined ? {} : { usesId: `lineage:${entry.spell}` }),
        }),
      ),
    ],
    spellUses: granted.flatMap((entry) =>
      entry.uses === undefined
        ? []
        : [
            {
              id: `lineage:${entry.spell}`,
              name: spellById.get(entry.spell)?.name ?? entry.spell,
              source: origin,
              uses: entry.uses,
            },
          ],
    ),
  };
}

function featSpells(
  feat: Feat | undefined,
  choices: FeatChoices,
  context: SpellContext,
): Pick<DerivedSpells, "spells" | "spellUses"> {
  const { spellList, spellcastingAbility } = choices;
  if (
    feat?.choice?.kind !== "spell-list" ||
    spellList === undefined ||
    spellcastingAbility === undefined
  ) {
    return { spells: [], spellUses: [] };
  }
  const origin = `${feat.name} (${spellList})`;
  const useId = (id: string): string => `${feat.id}:${spellList}:${id}`;
  return {
    spells: [
      ...choices.cantrips.flatMap((id) =>
        makeSpell(id, origin, spellcastingAbility, context, { alwaysPrepared: true }),
      ),
      ...choices.spells.flatMap((id) =>
        makeSpell(id, origin, spellcastingAbility, context, {
          alwaysPrepared: true,
          usesId: useId(id),
        }),
      ),
    ],
    spellUses: choices.spells.map((id) => ({
      id: useId(id),
      name: spellById.get(id)?.name ?? id,
      source: origin,
      uses: { count: 1, recovery: "long-rest" },
    })),
  };
}

/**
 * One entry per spell and spellcasting ability: a spell granted by several sources keeps the first source as its
 * origin and flags, plus the free-cast use of the source that has one.
 */
function mergeDuplicates(spells: readonly DerivedSpell[]): DerivedSpell[] {
  const merged: DerivedSpell[] = [];
  for (const spell of spells) {
    const index = merged.findIndex(
      (other) => other.id === spell.id && other.ability === spell.ability,
    );
    const first = merged[index];
    if (first === undefined) {
      merged.push(spell);
      continue;
    }
    const usesId = first.usesId ?? spell.usesId;
    merged[index] = {
      ...first,
      ...(usesId === undefined ? {} : { usesId }),
    };
  }
  return merged;
}

/** Class spellcasting plus the spells granted by lineage and feats, each with its own ability, DC and attack. */
export function deriveSpells(resolved: Resolved, context: SpellContext): DerivedSpells {
  const { backgroundFeat, backgroundFeatPicks, speciesFeat, speciesFeatPicks } = resolved;
  const fromClass = classSpells(resolved, context);
  const sources = [
    speciesSpells(resolved, context),
    featSpells(backgroundFeat, backgroundFeatPicks, context),
    featSpells(speciesFeat, speciesFeatPicks, context),
  ];
  return {
    spellcasting: fromClass.spellcasting,
    spells: mergeDuplicates([...fromClass.spells, ...sources.flatMap((source) => source.spells)]),
    spellUses: sources.flatMap((source) => source.spellUses),
  };
}
