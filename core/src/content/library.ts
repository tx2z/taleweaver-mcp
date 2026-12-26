import { MAP_PATH_PATTERN, parseGameMap, type GameMap } from "../map/schema.js";
import { armor, equipmentGear, idSchema, magicItems, weapons } from "../srd/index.js";
import { parseDocument, isProblem, type ContentFile, type ContentProblem } from "./parse.js";
import type { ContentDoc, MetaType } from "./schema.js";

export interface ContentError {
  code: "invalid_content";
  message: string;
  problems: ContentProblem[];
}

export type ContentResult<T> = { ok: true; value: T } | { ok: false; error: ContentError };

export interface RulesLibrary {
  docs: readonly ContentDoc[];
  byId: ReadonlyMap<string, ContentDoc>;
}

export interface PackLibrary extends RulesLibrary {
  /** Pack folder name (`packs/<id>`). */
  id: string;
  /** Language the pack content and puzzle answers are written in. */
  language: string;
  /** Validated maps by map id. */
  maps: ReadonlyMap<string, GameMap>;
}

export interface PackSummary {
  id: string;
  name: string;
  language: string;
  premise: string;
}

const PACK_DIRS: Readonly<Record<string, MetaType>> = {
  locations: "location",
  npcs: "npc",
  creatures: "creature",
  items: "item",
  adventures: "adventure",
  puzzles: "puzzle",
  legacy: "legacy",
};
const PATH_PATTERN = /^(?:[^/]+\/)?([^/]+)\.md$/;

const srdItemIds: ReadonlySet<string> = new Set(
  [...magicItems, ...weapons, ...armor, ...equipmentGear].map((entry) => entry.id),
);

function fail(problems: ContentProblem[]): { ok: false; error: ContentError } {
  const message = problems.map((problem) => `${problem.path}: ${problem.message}`).join("\n");
  return { ok: false, error: { code: "invalid_content", message, problems } };
}

/** Type a file must declare, given its location; undefined when the location is not allowed. */
type ExpectedType = (dir: string, fileName: string) => MetaType | undefined;

const expectedPackType: ExpectedType = (dir, fileName) =>
  dir === "" ? (fileName === "pack.md" ? "pack" : undefined) : PACK_DIRS[dir];
const expectedRuleType: ExpectedType = () => "rule";

/** Parses every file and checks per-file rules plus ids and `related` links across the set. */
function loadDocs(
  files: readonly ContentFile[],
  expectedType: ExpectedType,
): { docs: ContentDoc[]; problems: ContentProblem[] } {
  const docs: ContentDoc[] = [];
  const problems: ContentProblem[] = [];

  for (const file of files) {
    const pathMatch = PATH_PATTERN.exec(file.path);
    if (!pathMatch) {
      problems.push({
        path: file.path,
        message: "unsupported path (expected <file>.md or <dir>/<file>.md)",
      });
      continue;
    }
    const parsed = parseDocument(file);
    if (isProblem(parsed)) {
      problems.push(parsed);
      continue;
    }
    const fileName = file.path.slice(file.path.lastIndexOf("/") + 1);
    const expected = expectedType(parsed.dir, fileName);
    if (expected === undefined) {
      problems.push({ path: file.path, message: "file is not in a recognized location" });
    } else if (parsed.meta.type !== expected) {
      problems.push({
        path: file.path,
        message: `type "${parsed.meta.type}" does not match location (expected "${expected}")`,
      });
    }
    if (parsed.meta.id !== pathMatch[1]) {
      problems.push({
        path: file.path,
        message: `id "${parsed.meta.id}" must equal the file name "${pathMatch[1] ?? ""}"`,
      });
    }
    docs.push(parsed);
  }

  const firstPathById = new Map<string, string>();
  for (const doc of docs) {
    const first = firstPathById.get(doc.meta.id);
    if (first === undefined) firstPathById.set(doc.meta.id, doc.path);
    else
      problems.push({
        path: doc.path,
        message: `duplicate id "${doc.meta.id}" (also in ${first})`,
      });
  }
  for (const doc of docs) {
    for (const related of doc.meta.related) {
      if (!firstPathById.has(related))
        problems.push({ path: doc.path, message: `related id "${related}" does not exist` });
    }
  }
  return { docs, problems };
}

const toLibrary = (docs: ContentDoc[]): RulesLibrary => ({
  docs,
  byId: new Map(docs.map((doc) => [doc.meta.id, doc])),
});

/** Loads and validates `rules/**` (paths relative to `rules/`). */
export function loadRules(files: readonly ContentFile[]): ContentResult<RulesLibrary> {
  const { docs, problems } = loadDocs(files, expectedRuleType);
  return problems.length > 0 ? fail(problems) : { ok: true, value: toLibrary(docs) };
}

/** Ids of the monster stat blocks in the rules (`rules/monsters/<id>.md`). */
function monsterIds(rules: RulesLibrary): Set<string> {
  return new Set(rules.docs.filter((doc) => doc.dir === "monsters").map((doc) => doc.meta.id));
}

function checkSrdReferences(docs: readonly ContentDoc[], rules: RulesLibrary): ContentProblem[] {
  const monsters = monsterIds(rules);
  const problems: ContentProblem[] = [];
  for (const doc of docs) {
    const { meta } = doc;
    if (meta.type === "item" && meta.srd !== undefined && !srdItemIds.has(meta.srd)) {
      problems.push({
        path: doc.path,
        message: `srd "${meta.srd}" is not an SRD magic item or equipment id`,
      });
    } else if (
      (meta.type === "creature" || meta.type === "npc") &&
      meta.srd !== undefined &&
      !monsters.has(meta.srd)
    ) {
      problems.push({
        path: doc.path,
        message: `srd "${meta.srd}" has no rules/monsters/${meta.srd}.md`,
      });
    }
  }
  return problems;
}

/** Parses the pack's map files; a creature spawn must name a creature of the pack. */
function loadMaps(
  files: readonly ContentFile[],
  docs: readonly ContentDoc[],
): { maps: Map<string, GameMap>; problems: ContentProblem[] } {
  const creatureIds = new Set(
    docs.filter((doc) => doc.meta.type === "creature").map((doc) => doc.meta.id),
  );
  const maps = new Map<string, GameMap>();
  const problems: ContentProblem[] = [];
  for (const file of files) {
    const mapId = MAP_PATH_PATTERN.exec(file.path)?.[1] ?? "";
    if (!idSchema.safeParse(mapId).success) {
      problems.push({ path: file.path, message: "the map id (file name) must be kebab-case" });
      continue;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(file.content);
    } catch (error) {
      problems.push({
        path: file.path,
        message: `invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
      });
      continue;
    }
    const parsed = parseGameMap(raw);
    if (!parsed.ok) {
      problems.push({ path: file.path, message: parsed.error.message });
      continue;
    }
    for (const spawn of parsed.value.creatureSpawns.filter(
      (candidate) => !creatureIds.has(candidate.creature),
    )) {
      problems.push({
        path: file.path,
        message: `spawn "${spawn.creature}" is not a creature of the pack`,
      });
    }
    maps.set(mapId, parsed.value);
  }
  return { maps, problems };
}

/**
 * Loads and validates `packs/<packId>/**` (paths relative to the pack folder, markdown files and `maps/*.json`)
 * against the loaded rules.
 */
export function loadPack(
  packId: string,
  files: readonly ContentFile[],
  rules: RulesLibrary,
): ContentResult<PackLibrary> {
  const isMap = (file: ContentFile): boolean => MAP_PATH_PATTERN.test(file.path);
  const { docs, problems } = loadDocs(
    files.filter((file) => !isMap(file)),
    expectedPackType,
  );
  if (!docs.some((doc) => doc.meta.type === "pack"))
    problems.push({ path: "pack.md", message: "pack.md is missing" });
  problems.push(...checkSrdReferences(docs, rules));
  const { maps, problems: mapProblems } = loadMaps(files.filter(isMap), docs);
  problems.push(...mapProblems);
  const manifest = docs.find((doc) => doc.meta.type === "pack")?.meta;
  const language = manifest?.type === "pack" ? manifest.language : "";
  return problems.length > 0
    ? fail(problems)
    : { ok: true, value: { id: packId, language, maps, ...toLibrary(docs) } };
}

const firstParagraph = (text: string): string => text.split(/\n\s*\n/)[0]?.trim() ?? "";

/** Id, name and the first paragraph of the Description (or Premise) section of pack.md. */
export function packSummary(pack: PackLibrary): PackSummary {
  const doc = pack.docs.find((candidate) => candidate.meta.type === "pack");
  if (!doc) return { id: pack.id, name: pack.id, language: pack.language, premise: "" };
  const section = doc.sections.find(
    (candidate) => candidate.heading === "Description" || candidate.heading === "Premise",
  );
  return {
    id: pack.id,
    name: doc.meta.name,
    language: pack.language,
    premise: firstParagraph(section?.text ?? doc.body),
  };
}

/** Id and name of every pack entity of one type, e.g. the pack's adventures or puzzles. */
export function listByType(pack: PackLibrary, type: MetaType): { id: string; name: string }[] {
  return pack.docs
    .filter((doc) => doc.meta.type === type)
    .map((doc) => ({ id: doc.meta.id, name: doc.meta.name }));
}
