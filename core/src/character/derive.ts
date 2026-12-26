import { abilityModifier, mapAbilities, proficiencyBonus, type AbilityId } from "../abilities.js";
import { err, ok, type Result } from "../result.js";
import {
  ammunitionGear,
  levelXpThresholds,
  skills as srdSkills,
  type ArmorTraining,
  type ClassFeature,
  type Feat,
  type SkillId,
  type Uses,
  type Weapon,
  type WeaponTraining,
} from "../srd/index.js";
import { conditionRules } from "./condition-rules.js";
import { deriveSpells } from "./derive-spells.js";
import type {
  DerivedAttack,
  DerivedFeature,
  DerivedSheet,
  ModifierPart,
  RollEffect,
  UseSource,
} from "./derived.js";
import {
  activeEffects,
  foldEffects,
  usesAvailable,
  type Bonus,
  type EffectTotals,
} from "./effects.js";
import { gearById, unknownId } from "./lookup.js";
import { abilityPart, breakdown, proficiencyPart, sumParts } from "./parts.js";
import { isProficientWith, proficiencySources } from "./proficiency.js";
import {
  resolveSheet,
  resolveSheetCollecting,
  type BodyArmor,
  type Resolved,
  type ResolvedItem,
} from "./resolve.js";
import { matchingRollEffects } from "./roll-effects.js";
import { deathSaveTarget, itemUseId, type CharacterSheet } from "./sheet.js";

type Mods = Record<AbilityId, number>;

interface Context {
  resolved: Resolved;
  mods: Mods;
  proficiency: number;
  totals: EffectTotals;
  exhaustion: number;
  /** A shield is equipped, so one hand is not free for a weapon. */
  shield: boolean;
}

const bonusParts = (bonuses: readonly Bonus[]): ModifierPart[] =>
  bonuses.map((bonus) => ({ label: bonus.source, value: bonus.amount }));

function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}

function equippedBodyArmor(resolved: Resolved): BodyArmor | undefined {
  for (const item of resolved.items) {
    if (item.kind === "body-armor" && item.entry.equipped) {
      return item.armor;
    }
  }
  return undefined;
}

function armorClass(
  context: Context,
  bodyArmor: BodyArmor | undefined,
  training: readonly ArmorTraining[],
) {
  const { resolved, mods, totals } = context;
  const parts: ModifierPart[] = [];
  if (bodyArmor === undefined) {
    parts.push({ label: "Unarmored", value: 10 }, abilityPart("dex", mods));
  } else {
    parts.push({ label: bodyArmor.name, value: bodyArmor.baseAc });
    if (bodyArmor.dex.kind === "full") {
      parts.push(abilityPart("dex", mods));
    } else if (bodyArmor.dex.kind === "capped") {
      parts.push({ label: "DEX (max 2)", value: Math.min(mods.dex, bodyArmor.dex.max) });
    }
    parts.push(...bonusParts(totals.bonuses["armor-class-while-armored"]));
  }
  for (const item of resolved.items) {
    if (item.kind === "shield" && item.entry.equipped && training.includes("shield")) {
      parts.push({ label: item.armor.name, value: item.armor.acBonus });
    }
  }
  return { total: sumParts(parts), parts };
}

/** `needs Arrows; none carried` when the weapon uses ammunition and no matching gear is carried. */
function missingAmmunition(items: readonly ResolvedItem[], weapon: Weapon): string | undefined {
  if (weapon.ammunition === undefined) return undefined;
  const gear = ammunitionGear[weapon.ammunition];
  const carried = items.some((item) => gear.includes(item.entry.srd ?? item.entry.id));
  return carried
    ? undefined
    : `needs ${gear.map((id) => gearById.get(id)?.name ?? id).join(" or ")}; none carried`;
}

function weaponAttack(
  context: Context,
  item: ResolvedItem & { kind: "weapon" },
  training: readonly WeaponTraining[],
): DerivedAttack {
  const { mods, totals, proficiency, exhaustion, shield } = context;
  const { weapon, entry } = item;
  const ability: AbilityId = weapon.properties.includes("finesse")
    ? mods.dex > mods.str
      ? "dex"
      : "str"
    : weapon.kind === "ranged"
      ? "dex"
      : "str";
  const proficient = isProficientWith(weapon, training);
  const parts: ModifierPart[] = [
    abilityPart(ability, mods),
    ...(proficient ? [proficiencyPart(proficiency)] : []),
    ...(weapon.kind === "ranged" ? bonusParts(totals.bonuses["ranged-attack-rolls"]) : []),
  ];
  const twoHands =
    weapon.properties.includes("two-handed") ||
    (weapon.properties.includes("versatile") && !shield);
  const missing = missingAmmunition(context.resolved.items, weapon);
  const mastery = context.resolved.sheet.weaponMasteries.includes(weapon.id)
    ? weapon.mastery
    : undefined;
  return {
    id: entry.id,
    name: entry.name,
    ability,
    proficient,
    ...breakdown(parts, exhaustion),
    damage: {
      dice: weapon.damage.dice,
      // A fixed damage value (Blowgun) takes no ability modifier.
      modifier: weapon.damage.dice.includes("d") ? mods[ability] : 0,
      type: weapon.damage.type,
    },
    ...(weapon.versatileDice === undefined || shield
      ? {}
      : { versatileDice: weapon.versatileDice }),
    properties: weapon.properties,
    ...(weapon.range === undefined ? {} : { range: weapon.range }),
    ...(mastery === undefined ? {} : { mastery }),
    ...(missing === undefined ? {} : { missingAmmunition: missing }),
    criticalRange: totals.criticalRange,
    ...(weapon.kind === "melee" && twoHands && totals.damageDieFloor !== undefined
      ? { damageDieFloor: totals.damageDieFloor }
      : {}),
  };
}

/** The unarmed strike and every weapon carried; a weapon that needs two hands can't be used with a shield. */
function attacks(
  context: Context,
  training: readonly WeaponTraining[],
  notes: string[],
): DerivedAttack[] {
  const unarmed: DerivedAttack = {
    id: "unarmed-strike",
    name: "Unarmed Strike",
    ability: "str",
    proficient: true,
    ...breakdown(
      [abilityPart("str", context.mods), proficiencyPart(context.proficiency)],
      context.exhaustion,
    ),
    damage: { dice: String(Math.max(0, 1 + context.mods.str)), modifier: 0, type: "bludgeoning" },
    properties: [],
    criticalRange: context.totals.criticalRange,
  };
  const weapons = context.resolved.items.flatMap((item) => {
    if (item.kind !== "weapon") {
      return [];
    }
    const { weapon, entry } = item;
    if (
      context.shield &&
      weapon.properties.includes("two-handed") &&
      weapon.twoHandedUnlessMounted !== true
    ) {
      notes.push(`${entry.name} needs two hands, so it can't be used while a shield is equipped.`);
      return [];
    }
    return [weaponAttack(context, item, training)];
  });
  return [unarmed, ...weapons];
}

/** Each skill with the parts of its check before the Exhaustion penalty, which the caller adds for d20 Tests. */
function deriveSkills(context: Context, proficient: ReadonlySet<SkillId>) {
  const { resolved, proficiency, totals, mods } = context;
  const expertise = new Set(resolved.expertise);
  return srdSkills.map((skill) => {
    const level: DerivedSheet["skills"][number]["proficiency"] = expertise.has(skill.id)
      ? "expertise"
      : proficient.has(skill.id)
        ? "proficient"
        : "none";
    const parts: ModifierPart[] = [
      abilityPart(skill.ability, mods),
      ...(level === "none"
        ? []
        : [
            {
              label: level === "expertise" ? "expertise" : "proficiency",
              value: proficiency * (level === "expertise" ? 2 : 1),
            },
          ]),
      ...bonusParts(totals.bonuses["ability-checks"]),
      ...totals.skillAbilityBonuses
        .filter((bonus) => bonus.skills.includes(skill.id))
        .map((bonus) => ({
          label: bonus.source,
          value: Math.max(bonus.minimum, mods[bonus.ability]),
        })),
    ];
    return { id: skill.id, name: skill.name, ability: skill.ability, proficiency: level, parts };
  });
}

function resolveUses(uses: Uses, proficiency: number): number {
  return uses.count === "proficiency-bonus" ? proficiency : uses.count;
}

function featureUses(
  context: Context,
  spellUses: readonly UseSource[],
  features: readonly SourcedFeature[],
): DerivedSheet["featureUses"] {
  const { resolved, proficiency } = context;
  const { sheet, species, lineage } = resolved;
  const entries: UseSource[] = [
    ...features.flatMap((feature) =>
      feature.uses === undefined ? [] : [{ ...feature, uses: feature.uses }],
    ),
    ...species.traits.flatMap((trait) =>
      trait.uses === undefined
        ? []
        : [{ id: trait.id, name: trait.name, source: species.name, uses: trait.uses }],
    ),
    ...(lineage?.uses === undefined
      ? []
      : [{ id: lineage.id, name: lineage.name, source: species.name, uses: lineage.uses }]),
    ...spellUses,
    ...resolved.items.flatMap((item) => {
      if (item.kind !== "magic" || !usesAvailable(item.entry, item.magic)) {
        return [];
      }
      const source = {
        id: itemUseId(item.entry.id),
        name: item.magic.name,
        source: item.entry.name,
      };
      return item.magic.effects.flatMap((effect) => {
        if (effect.type === "charges") {
          return [{ ...source, uses: { count: effect.max, recovery: effect.recovery } }];
        }
        return effect.type === "grants-spell" && effect.uses !== undefined
          ? [{ ...source, uses: effect.uses }]
          : [];
      });
    }),
  ];
  return entries.map(({ id, name, source, uses }) => {
    const max = resolveUses(uses, proficiency);
    const used = sheet.featureUses[id] ?? 0;
    return {
      id,
      name,
      source,
      max,
      used,
      remaining: Math.max(0, max - used),
      recovery: uses.recovery,
    };
  });
}

type SourcedFeature = DerivedFeature & { uses?: Uses };

function features(resolved: Resolved): SourcedFeature[] {
  const { sheet, cls, subclass, species, lineage } = resolved;
  const classFeature =
    (source: string) =>
    (feature: ClassFeature): SourcedFeature => {
      const healing = feature.effects?.find((effect) => effect.type === "healing");
      return {
        id: feature.id,
        name: feature.name,
        source,
        ...(feature.uses === undefined ? {} : { uses: feature.uses }),
        ...(healing === undefined
          ? {}
          : {
              healing: {
                dice: healing.dice,
                bonus: healing.addsClassLevel === true ? sheet.level : 0,
              },
            }),
      };
    };
  const atLevel = (list: readonly ClassFeature[]): ClassFeature[] =>
    list.filter((feature) => feature.level <= sheet.level);
  const feats = [resolved.backgroundFeat, resolved.speciesFeat, resolved.fightingStyle].flatMap(
    (feat): Feat[] => (feat === undefined ? [] : [feat]),
  );
  return [
    ...atLevel(cls.features).map(classFeature(cls.name)),
    ...atLevel(subclass?.features ?? []).map(classFeature(subclass?.name ?? cls.name)),
    ...species.traits.map((trait) => ({ id: trait.id, name: trait.name, source: species.name })),
    ...(lineage === undefined
      ? []
      : [{ id: lineage.id, name: lineage.name, source: species.name }]),
    ...feats.map((feat) => ({ id: feat.id, name: feat.name, source: "Feat" })),
  ];
}

function speed(context: Context, bodyArmor: BodyArmor | undefined, zero: boolean, notes: string[]) {
  const { resolved, totals, exhaustion } = context;
  let walk = resolved.species.speed + totals.speedBonus;
  if (
    bodyArmor?.strengthRequirement !== undefined &&
    resolved.sheet.abilities.str < bodyArmor.strengthRequirement
  ) {
    walk -= 10;
    notes.push(
      `${bodyArmor.name} needs Strength ${String(bodyArmor.strengthRequirement)}: Speed reduced by 10 feet.`,
    );
  }
  walk = zero ? 0 : Math.max(0, Math.max(walk, totals.speedMinimum) - 5 * exhaustion);
  return { walk, ...(totals.climbEqualsSpeed ? { climb: walk } : {}) };
}

function armorRollEffects(
  bodyArmor: BodyArmor | undefined,
  training: readonly ArmorTraining[],
  notes: string[],
): RollEffect[] {
  if (bodyArmor === undefined) {
    return [];
  }
  const effects: RollEffect[] = [];
  if (bodyArmor.stealthDisadvantage) {
    effects.push({
      source: `${bodyArmor.name} (stealth)`,
      mode: "disadvantage",
      tests: ["skill"],
      skill: "stealth",
    });
  }
  if (!training.includes(bodyArmor.category)) {
    effects.push({
      source: `${bodyArmor.name} without training`,
      mode: "disadvantage",
      tests: ["ability", "skill", "save", "attack", "initiative"],
      abilities: ["str", "dex"],
    });
    notes.push(
      `Wearing ${bodyArmor.name} without ${bodyArmor.category} armor training: Disadvantage on Strength and Dexterity d20 Tests and no spellcasting.`,
    );
  }
  return effects;
}

function build(resolved: Resolved): DerivedSheet {
  const { sheet, cls, subclass, species, background } = resolved;
  const proficiency = proficiencyBonus(sheet.level);
  const mods = mapAbilities((id) => abilityModifier(sheet.abilities[id]));
  const totals = foldEffects(activeEffects(resolved), proficiency);
  const { exhaustion } = sheet;
  const shield = resolved.items.some((item) => item.kind === "shield" && item.entry.equipped);
  const context: Context = { resolved, mods, proficiency, totals, exhaustion, shield };
  const conditions = unique(sheet.conditions);
  const rules = conditionRules(conditions);
  const notes = [...rules.notes];
  const bodyArmor = equippedBodyArmor(resolved);
  const armorTrained = unique([...cls.armorTraining, ...totals.armorTraining]);
  const weaponsTrained = unique([...cls.weaponTraining, ...totals.weaponTraining]);
  const rollEffects = [
    ...totals.rollEffects,
    ...armorRollEffects(bodyArmor, armorTrained, notes),
    ...rules.rollEffects,
  ];

  const proficiencies = proficiencySources(sheet, cls, background);
  const skillBases = deriveSkills(context, proficiencies.skills);
  // Passive Perception is not a roll: it uses the check's modifiers without the Exhaustion penalty of d20 Tests.
  const perceptionBase = sumParts(
    skillBases.find((skill) => skill.id === "perception")?.parts ?? [],
  );
  const perceptionMode = matchingRollEffects(rollEffects, {
    kind: "skill",
    ability: "wis",
    skill: "perception",
  });
  const passiveModifier =
    (perceptionMode.advantage.length > 0 ? 5 : 0) -
    (perceptionMode.disadvantage.length > 0 ? 5 : 0);

  const spellData = deriveSpells(resolved, {
    mods,
    proficiency,
    exhaustion,
    extraCantrips: totals.extraCantrips,
  });
  const featureList = features(resolved);
  const uses = featureUses(context, spellData.spellUses, featureList);
  const hpMax =
    cls.hp.level1 +
    (sheet.level - 1) * cls.hp.perLevel +
    sheet.level * (mods.con + totals.hitPointMaximumPerLevel);

  return {
    name: sheet.name,
    playerName: sheet.playerName,
    level: sheet.level,
    xp: sheet.xp,
    proficiencyBonus: proficiency,
    species: { id: species.id, name: species.name, size: resolved.size },
    class: { id: cls.id, name: cls.name },
    ...(subclass === undefined ? {} : { subclass: { id: subclass.id, name: subclass.name } }),
    background: { id: background.id, name: background.name },
    abilities: mapAbilities((id) => ({ score: sheet.abilities[id], modifier: mods[id] })),
    abilityChecks: mapAbilities((id) =>
      breakdown(
        [abilityPart(id, mods), ...bonusParts(totals.bonuses["ability-checks"])],
        exhaustion,
      ),
    ),
    savingThrows: mapAbilities((id) => {
      const proficient = cls.savingThrows.includes(id);
      return {
        proficient,
        ...breakdown(
          [
            abilityPart(id, mods),
            ...(proficient ? [proficiencyPart(proficiency)] : []),
            ...bonusParts(totals.bonuses["saving-throws"]),
          ],
          exhaustion,
        ),
      };
    }),
    skills: skillBases.map(({ parts, ...skill }) => ({
      ...skill,
      ...breakdown(parts, exhaustion),
    })),
    passivePerception: 10 + perceptionBase + passiveModifier,
    initiative: breakdown(
      [
        abilityPart("dex", mods),
        ...bonusParts(totals.bonuses["ability-checks"]),
        ...bonusParts(totals.bonuses.initiative),
      ],
      exhaustion,
    ),
    hitPoints: { max: hpMax, current: sheet.hp.current, temp: sheet.hp.temp },
    hitDice: {
      die: cls.hitDie,
      total: sheet.level,
      remaining: Math.max(0, sheet.level - sheet.hitDiceSpent),
    },
    armorClass: armorClass(context, bodyArmor, armorTrained),
    speed: speed(context, bodyArmor, rules.speedZero, notes),
    darkvision: Math.max(species.darkvision ?? 0, totals.darkvision),
    resistances: unique([...totals.resistances, ...rules.resistances]).sort(),
    proficiencies: {
      weapons: weaponsTrained,
      armor: armorTrained,
      tools: [...proficiencies.tools],
    },
    attacks: attacks(context, weaponsTrained, notes),
    spellcasting: spellData.spellcasting,
    spells: spellData.spells,
    features: featureList.map(({ id, name, source, healing }) => ({
      id,
      name,
      source,
      ...(healing === undefined ? {} : { healing }),
    })),
    featureUses: uses,
    conditions,
    exhaustion,
    deathSaves: {
      ...sheet.deathSaves,
      ...breakdown(bonusParts(totals.bonuses["saving-throws"]), exhaustion),
    },
    rollEffects,
    rerollNaturalOne: totals.rerollNaturalOne,
    autoFailSaves: rules.autoFailSaves,
    notes,
  };
}

/** Stored values that contradict the rules: the stored sheet is only valid when none of them hold. */
function invariantProblems(sheet: CharacterSheet, hitPointMaximum: number): string[] {
  const problems: string[] = [];
  const { hp, deathSaves } = sheet;
  if (hp.current > hitPointMaximum) {
    problems.push(
      `hp.current ${String(hp.current)} is above the Hit Point maximum ${String(hitPointMaximum)}.`,
    );
  }
  if (sheet.hitDiceSpent > sheet.level) {
    problems.push(
      `hitDiceSpent ${String(sheet.hitDiceSpent)} is more than the ${String(sheet.level)} Hit Dice.`,
    );
  }
  const threshold = levelXpThresholds.find((candidate) => candidate.level === sheet.level);
  if (threshold !== undefined && sheet.xp < threshold.xp) {
    problems.push(
      `xp ${String(sheet.xp)} is below the ${String(threshold.xp)} XP of level ${String(sheet.level)}.`,
    );
  }
  if (hp.current > 0 && deathSaves.failures >= deathSaveTarget) {
    problems.push(
      `deathSaves.failures is ${String(deathSaveTarget)} (dead) but hp.current is above 0.`,
    );
  }
  if (hp.current > 0 && deathSaves.stable) {
    problems.push("deathSaves.stable is only possible at 0 HP.");
  }
  return problems;
}

/**
 * Derives a sheet whose choices may be invalid: the values are best-effort and `problems` lists every invalid
 * choice found. Unknown ids can't be derived around and fail at once.
 */
export function deriveSheetCollecting(
  sheet: CharacterSheet,
): Result<{ derived: DerivedSheet; problems: string[] }, "unknown_id" | "invalid_choice"> {
  const collected = resolveSheetCollecting(sheet);
  return collected.ok
    ? ok({ derived: build(collected.value.resolved), problems: collected.value.problems })
    : collected;
}

/** Computes everything derivable from the stored sheet; unknown ids and invalid choices come back as errors. */
export function deriveSheet(
  sheet: CharacterSheet,
): Result<DerivedSheet, "unknown_id" | "invalid_choice"> {
  const resolved = resolveSheet(sheet);
  if (!resolved.ok) {
    return resolved;
  }
  const derived = build(resolved.value);
  const problems = invariantProblems(sheet, derived.hitPoints.max);
  if (problems.length > 0) {
    return err("invalid_choice", problems.join(" "));
  }
  const validUses = derived.featureUses.map((use) => use.id);
  const stale = Object.keys(sheet.featureUses).find((id) => !validUses.includes(id));
  if (stale !== undefined) {
    return unknownId("feature use", stale, validUses);
  }
  return ok(derived);
}
