import type { AbilityId } from "../abilities.js";
import type {
  ArmorTraining,
  DamageType,
  Effect,
  MagicItem,
  SkillId,
  WeaponTraining,
} from "../srd/index.js";
import type { RollEffect, TestKind } from "./derived.js";
import type { Resolved } from "./resolve.js";
import type { InventoryEntry } from "./sheet.js";

export interface SourcedEffect {
  source: string;
  effect: Effect;
}

type BonusTarget = Extract<Effect, { type: "bonus" }>["to"];

export interface Bonus {
  source: string;
  amount: number;
}

export interface SkillAbilityBonus {
  source: string;
  skills: readonly SkillId[];
  ability: AbilityId;
  minimum: number;
}

/** The passive effects of everything the character has, folded into the values the derivation needs. */
export interface EffectTotals {
  bonuses: Record<BonusTarget, Bonus[]>;
  hitPointMaximumPerLevel: number;
  rollEffects: RollEffect[];
  skillAbilityBonuses: SkillAbilityBonus[];
  weaponTraining: Set<WeaponTraining>;
  armorTraining: Set<ArmorTraining>;
  extraCantrips: number;
  resistances: Set<DamageType>;
  speedBonus: number;
  speedMinimum: number;
  climbEqualsSpeed: boolean;
  darkvision: number;
  criticalRange: number;
  rerollNaturalOne: boolean;
  damageDieFloor: number | undefined;
}

const attunementMet = (entry: Pick<InventoryEntry, "attuned">, magic: MagicItem): boolean =>
  !magic.requiresAttunement || entry.attuned;

/** Passive effects of a magic item apply while it is equipped (worn or wielded) and, if it requires it, attuned. */
function passiveEffectsApply(entry: InventoryEntry, magic: MagicItem): boolean {
  return entry.equipped && attunementMet(entry, magic);
}

/** Charges and granted spells of a magic item are usable while it is carried and, if it requires it, attuned. */
export function usesAvailable(entry: InventoryEntry, magic: MagicItem): boolean {
  return attunementMet(entry, magic);
}

/** Every effect granted by the species, class, subclass, feats and active magic items at the character's level. */
export function activeEffects(resolved: Resolved): SourcedEffect[] {
  const {
    sheet,
    species,
    lineage,
    cls,
    subclass,
    backgroundFeat,
    speciesFeat,
    fightingStyle,
    featureOptions,
    items,
  } = resolved;
  const sourced = (source: string, effects: readonly Effect[] | undefined): SourcedEffect[] =>
    (effects ?? []).map((effect) => ({ source, effect }));
  const classFeatures = [...cls.features, ...(subclass?.features ?? [])].filter(
    (feature) => feature.level <= sheet.level,
  );

  return [
    ...species.traits.flatMap((trait) => sourced(trait.name, trait.effects)),
    ...(lineage === undefined ? [] : sourced(lineage.name, lineage.effects)),
    ...classFeatures.flatMap((feature) => sourced(feature.name, feature.effects)),
    ...[backgroundFeat, speciesFeat, fightingStyle].flatMap((feat) =>
      feat === undefined ? [] : sourced(feat.name, feat.effects),
    ),
    ...featureOptions.flatMap((option) => sourced(option.name, option.effects)),
    ...items.flatMap((item) =>
      item.kind === "magic" && passiveEffectsApply(item.entry, item.magic)
        ? sourced(item.magic.name, item.magic.effects)
        : [],
    ),
  ];
}

/** Folds effects into totals; effects that only matter when acted on (healing, breath weapon, ...) are left out. */
export function foldEffects(effects: readonly SourcedEffect[], proficiency: number): EffectTotals {
  const totals: EffectTotals = {
    bonuses: {
      "ability-checks": [],
      "saving-throws": [],
      initiative: [],
      "ranged-attack-rolls": [],
      "armor-class-while-armored": [],
    },
    hitPointMaximumPerLevel: 0,
    rollEffects: [],
    skillAbilityBonuses: [],
    weaponTraining: new Set(),
    armorTraining: new Set(),
    extraCantrips: 0,
    resistances: new Set(),
    speedBonus: 0,
    speedMinimum: 0,
    climbEqualsSpeed: false,
    darkvision: 0,
    criticalRange: 20,
    rerollNaturalOne: false,
    damageDieFloor: undefined,
  };
  const advantage = (source: string, tests: TestKind[], extra: Partial<RollEffect> = {}): void => {
    totals.rollEffects.push({ source, mode: "advantage", tests, ...extra });
  };
  for (const { source, effect } of effects) {
    switch (effect.type) {
      case "bonus":
        totals.bonuses[effect.to].push({
          source,
          amount: effect.amount === "proficiency-bonus" ? proficiency : effect.amount,
        });
        break;
      case "hit-point-maximum-per-level":
        totals.hitPointMaximumPerLevel += effect.amount;
        break;
      case "initiative-advantage":
        advantage(source, ["initiative"]);
        break;
      case "skill-advantage":
        advantage(source, ["skill"], { skill: effect.skill });
        break;
      case "condition-save-advantage":
        advantage(source, ["save"], { against: effect.condition });
        break;
      case "saving-throw-advantage":
        advantage(source, ["save"], { abilities: effect.abilities });
        break;
      case "resistance":
        totals.resistances.add(effect.damageType);
        break;
      case "speed-bonus":
        totals.speedBonus += effect.feet;
        break;
      case "speed-minimum":
        totals.speedMinimum = Math.max(totals.speedMinimum, effect.feet);
        break;
      case "climb-speed-equals-speed":
        totals.climbEqualsSpeed = true;
        break;
      case "darkvision":
        totals.darkvision = Math.max(totals.darkvision, effect.feet);
        break;
      case "critical-range":
        totals.criticalRange = Math.min(totals.criticalRange, effect.min);
        break;
      case "damage-die-floor":
        totals.damageDieFloor = Math.max(totals.damageDieFloor ?? 0, effect.floor);
        break;
      case "reroll-natural-one":
        totals.rerollNaturalOne = true;
        break;
      case "weapon-training":
        totals.weaponTraining.add(effect.training);
        break;
      case "armor-training":
        totals.armorTraining.add(effect.training);
        break;
      case "cantrips-known":
        totals.extraCantrips += effect.amount;
        break;
      case "skill-ability-bonus":
        totals.skillAbilityBonuses.push({
          source,
          skills: effect.skills,
          ability: effect.ability,
          minimum: effect.minimum,
        });
        break;
      case "drop-to-one-hit-point":
      case "temporary-hit-points":
      case "healing":
      case "extra-damage":
      case "damage-reduction":
      case "breath-weapon":
      case "slot-recovery":
      case "grants-spell":
      case "charges":
        break;
    }
  }
  return totals;
}
