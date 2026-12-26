import { err, ok, type Result } from "../result.js";
import {
  skillIdSchema,
  type Armor,
  type Background,
  type CharacterClass,
  type ClassFeature,
  type ClassLevel,
  type Effect,
  type Feat,
  type LineageOption,
  type MagicItem,
  type SkillId,
  type Species,
  type Subclass,
  type Weapon,
} from "../srd/index.js";
import {
  armorById,
  backgroundById,
  classById,
  featById,
  gearById,
  listSpells,
  magicItemById,
  speciesById,
  spellById,
  unknownId,
  weaponById,
} from "./lookup.js";
import {
  validateFeatPicks,
  validateFeatureChoices,
  validateNoSpells,
  validateSpeciesPicks,
  validateWeaponMasteries,
} from "./picks.js";
import { proficiencySources } from "./proficiency.js";
import {
  emptyFeatChoices,
  type CharacterSheet,
  type FeatChoices,
  type InventoryEntry,
} from "./sheet.js";

export type ResolveError = "unknown_id" | "invalid_choice";
type Size = Species["sizes"][number];
export type BodyArmor = Exclude<Armor, { category: "shield" }>;
export type Shield = Extract<Armor, { category: "shield" }>;

export type ResolvedItem = { entry: InventoryEntry } & (
  | { kind: "weapon"; weapon: Weapon }
  | { kind: "body-armor"; armor: BodyArmor }
  | { kind: "shield"; armor: Shield }
  | { kind: "magic"; magic: MagicItem }
  | { kind: "other" }
);

/** A character sheet with every id looked up and every choice checked against the SRD data. */
export interface Resolved {
  sheet: CharacterSheet;
  cls: CharacterClass;
  classLevel: ClassLevel;
  subclass: Subclass | undefined;
  species: Species;
  size: Size;
  lineage: LineageOption | undefined;
  background: Background;
  backgroundFeat: Feat;
  /** The picks for the background feat, with the spell list the background fixes. */
  backgroundFeatPicks: FeatChoices;
  speciesFeat: Feat | undefined;
  speciesFeatPicks: FeatChoices;
  fightingStyle: Feat | undefined;
  /** The options picked for class features, such as the Cleric's Divine Order, with their effects. */
  featureOptions: { name: string; effects: readonly Effect[] }[];
  /** Skills with Expertise, from every feature choice. */
  expertise: SkillId[];
  /** Spells added to the spellbook by subclass features. */
  extraSpellbook: string[];
  items: ResolvedItem[];
}

type FeatureChoiceResult = Pick<
  Resolved,
  "fightingStyle" | "featureOptions" | "expertise" | "extraSpellbook"
>;

const maxAttunedItems = 3;

function find<T>(map: ReadonlyMap<string, T>, what: string, id: string): Result<T, "unknown_id"> {
  const found = map.get(id);
  return found === undefined ? unknownId(what, id, map.keys()) : ok(found);
}

function invalid(message: string): {
  ok: false;
  error: { code: "invalid_choice"; message: string };
} {
  return err("invalid_choice", message);
}

function resolveSpeciesSize(
  species: Species,
  size: Size | undefined,
): Result<Size, "invalid_choice"> {
  const only = species.sizes[0];
  if (size === undefined) {
    return only !== undefined && species.sizes.length === 1
      ? ok(only)
      : invalid(`${species.name} can be ${species.sizes.join(" or ")}: set species.size.`);
  }
  return species.sizes.includes(size)
    ? ok(size)
    : invalid(`${species.name} can't be ${size}. Valid sizes: ${species.sizes.join(", ")}.`);
}

function resolveLineage(
  species: Species,
  sheet: CharacterSheet,
): Result<LineageOption | undefined, ResolveError> {
  const { lineage: lineageId, lineageCantrip, spellcastingAbility } = sheet.species;
  const definition = species.lineage;
  if (definition === undefined) {
    return lineageId === undefined
      ? ok(undefined)
      : invalid(`${species.name} has no lineage options; remove species.lineage.`);
  }
  const options = new Map(definition.options.map((option) => [option.id, option]));
  if (lineageId === undefined) {
    return invalid(
      `${species.name} needs a lineage: set species.lineage to one of ${[...options.keys()].join(", ")}.`,
    );
  }
  const option = find(options, `${species.name} lineage`, lineageId);
  if (!option.ok) {
    return option;
  }
  if (definition.spellcastingAbilities !== undefined && spellcastingAbility === undefined) {
    return invalid(
      `${species.name} lineage spells need species.spellcastingAbility: ${definition.spellcastingAbilities.join(", ")}.`,
    );
  }
  if (lineageCantrip !== undefined) {
    const list = option.value.cantripReplaceableFrom;
    if (list === undefined) {
      return invalid(
        `${option.value.name} cantrip can't be replaced; remove species.lineageCantrip.`,
      );
    }
    if (!listSpells(list, 0).includes(lineageCantrip)) {
      return invalid(`${lineageCantrip} is not a ${list} cantrip.`);
    }
  }
  return ok(option.value);
}

/** Collects what the feature choices picked; the picks are validated by `validateFeatureChoices`. */
function collectFeatureChoices(
  features: readonly ClassFeature[],
  picks: CharacterSheet["featureChoices"],
): FeatureChoiceResult {
  const result: FeatureChoiceResult = {
    fightingStyle: undefined,
    featureOptions: [],
    expertise: [],
    extraSpellbook: [],
  };
  for (const feature of features) {
    const choice = feature.choice;
    const given = picks[feature.id] ?? [];
    switch (choice?.kind) {
      case undefined:
        break;
      case "feat":
        result.fightingStyle = featById.get(given[0] ?? "");
        break;
      case "options": {
        const option = choice.options.find((candidate) => candidate.id === given[0]);
        if (option !== undefined) {
          result.featureOptions.push({ name: option.name, effects: option.effects ?? [] });
        }
        break;
      }
      case "expertise":
        result.expertise.push(...given.flatMap((pick) => skillIdSchema.safeParse(pick).data ?? []));
        break;
      case "spellbook-spells":
        result.extraSpellbook.push(...given);
        break;
    }
  }
  return result;
}

function resolveItem(entry: InventoryEntry): Result<ResolvedItem, "unknown_id"> {
  const srdId = entry.srd ?? entry.id;
  const weapon = weaponById.get(srdId);
  if (weapon !== undefined) {
    return ok({ entry, kind: "weapon", weapon });
  }
  const armor = armorById.get(srdId);
  if (armor !== undefined) {
    return ok(
      armor.category === "shield"
        ? { entry, kind: "shield", armor }
        : { entry, kind: "body-armor", armor },
    );
  }
  const magic = magicItemById.get(srdId);
  if (magic !== undefined) {
    return ok({ entry, kind: "magic", magic });
  }
  if (entry.srd !== undefined && !gearById.has(entry.srd)) {
    const known = [weaponById, armorById, magicItemById, gearById].flatMap((map) => [
      ...map.keys(),
    ]);
    return unknownId("SRD item", entry.srd, known);
  }
  return ok({ entry, kind: "other" });
}

function resolveInventory(sheet: CharacterSheet): Result<ResolvedItem[], ResolveError> {
  const ids = new Set<string>();
  const items: ResolvedItem[] = [];
  for (const entry of sheet.inventory) {
    if (ids.has(entry.id)) {
      return invalid(`Inventory has two entries with id '${entry.id}'; raise quantity instead.`);
    }
    ids.add(entry.id);
    const item = resolveItem(entry);
    if (!item.ok) {
      return item;
    }
    items.push(item.value);
  }
  const equipped = items.filter((item) => item.entry.equipped);
  if (equipped.filter((item) => item.kind === "body-armor").length > 1) {
    return invalid("Only one suit of armor can be equipped at a time.");
  }
  if (equipped.filter((item) => item.kind === "shield").length > 1) {
    return invalid("Only one shield can be equipped at a time.");
  }
  if (items.filter((item) => item.entry.attuned).length > maxAttunedItems) {
    return invalid(`A character can be attuned to at most ${String(maxAttunedItems)} items.`);
  }
  return ok(items);
}

/** Unknown spell ids; the picks of a class that doesn't cast are checked by `validateNoSpells`. */
function unknownSpells(sheet: CharacterSheet): Result<undefined, "unknown_id"> {
  const { cantrips, prepared, spellbook } = sheet.spells;
  for (const id of [...cantrips, ...prepared, ...spellbook]) {
    const spell = find(spellById, "spell", id);
    if (!spell.ok) {
      return spell;
    }
  }
  return ok(undefined);
}

/** A resolved sheet and the invalid choices found while resolving it, with stand-ins for what is invalid. */
export interface CollectedResolution {
  resolved: Resolved;
  problems: string[];
}

/**
 * Resolves every id of the sheet and collects all invalid choices instead of stopping at the first. Unknown class,
 * species, background, feat, item and subclass ids can't be worked around, so they fail at once. Unknown spell ids are
 * left to the spell pick validation, which names the valid spells.
 */
export function resolveSheetCollecting(
  sheet: CharacterSheet,
): Result<CollectedResolution, "unknown_id" | "invalid_choice"> {
  const cls = find(classById, "class", sheet.class);
  if (!cls.ok) {
    return cls;
  }
  const classLevel = cls.value.levels.find((candidate) => candidate.level === sheet.level);
  if (classLevel === undefined) {
    return invalid(`${cls.value.name} has no rules data for level ${String(sheet.level)}.`);
  }
  let subclass: Subclass | undefined;
  if (sheet.subclass !== undefined) {
    const found = find(
      new Map(cls.value.subclasses.map((s) => [s.id, s])),
      `${cls.value.name} subclass`,
      sheet.subclass,
    );
    if (!found.ok) {
      return found;
    }
    subclass = found.value;
  }
  const species = find(speciesById, "species", sheet.species.id);
  if (!species.ok) {
    return species;
  }
  const background = find(backgroundById, "background", sheet.background.id);
  if (!background.ok) {
    return background;
  }
  const backgroundFeat = find(featById, "feat", background.value.originFeat.feat);
  if (!backgroundFeat.ok) {
    return backgroundFeat;
  }
  const items = resolveInventory(sheet);
  if (!items.ok) {
    return items;
  }

  const problems: string[] = [];
  const size = resolveSpeciesSize(species.value, sheet.species.size);
  if (!size.ok) {
    problems.push(size.error.message);
  }
  const lineage = resolveLineage(species.value, sheet);
  if (!lineage.ok) {
    problems.push(lineage.error.message);
  }

  const fixedList = background.value.originFeat.spellList;
  const backgroundFeatPicks: FeatChoices = {
    ...sheet.background.feat,
    spellList: fixedList ?? sheet.background.feat.spellList,
  };
  const speciesFeat =
    sheet.species.feat === undefined ? undefined : featById.get(sheet.species.feat.feat);
  const features = [...cls.value.features, ...(subclass?.features ?? [])].filter(
    (feature) => feature.level <= sheet.level,
  );
  problems.push(
    ...validateFeatPicks(
      "background",
      backgroundFeat.value,
      backgroundFeatPicks,
      fixedList === undefined
        ? undefined
        : `${background.value.name} fixes the ${backgroundFeat.value.name} spell list to ${fixedList}.`,
    ),
    ...validateSpeciesPicks(species.value, sheet.species, background.value, backgroundFeatPicks),
    ...validateFeatureChoices(
      features,
      sheet.featureChoices,
      {
        proficient: proficiencySources(sheet, cls.value, background.value).skills,
        spellList: cls.value.spellcasting?.list,
      },
      `by level ${String(sheet.level)}`,
    ),
    ...validateWeaponMasteries(
      cls.value,
      classLevel.weaponMasteryCount ?? 0,
      sheet.weaponMasteries,
    ),
    ...validateNoSpells(cls.value, sheet.spells),
  );
  const { tool } = background.value;
  if (
    tool.kind === "choice" &&
    gearById.get(sheet.background.tool ?? "")?.toolGroup !== tool.group
  ) {
    const options = [...gearById.values()]
      .filter((gear) => gear.toolGroup === tool.group)
      .map((gear) => gear.id);
    problems.push(
      `background.tool: ${background.value.name} needs a ${tool.group} id: one of ${options.join(", ")}.`,
    );
  }
  return ok({
    problems,
    resolved: {
      sheet,
      cls: cls.value,
      classLevel,
      subclass,
      species: species.value,
      size: size.ok ? size.value : (species.value.sizes[0] ?? "medium"),
      lineage: lineage.ok ? lineage.value : undefined,
      background: background.value,
      backgroundFeat: backgroundFeat.value,
      backgroundFeatPicks,
      speciesFeat,
      speciesFeatPicks: sheet.species.feat ?? emptyFeatChoices,
      ...collectFeatureChoices(features, sheet.featureChoices),
      items: items.value,
    },
  });
}

export function resolveSheet(sheet: CharacterSheet): Result<Resolved, ResolveError> {
  const spells = unknownSpells(sheet);
  if (!spells.ok) {
    return spells;
  }
  const collected = resolveSheetCollecting(sheet);
  if (!collected.ok) {
    return collected;
  }
  const { resolved, problems } = collected.value;
  return problems.length > 0 ? invalid(problems.join("\n")) : ok(resolved);
}
