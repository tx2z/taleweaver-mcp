import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  MAP_PATH_PATTERN,
  loadPack,
  loadRules,
  packSummary,
  type ContentFile,
  type PackLibrary,
  type PackSummary,
  type RulesLibrary,
} from "@taleweaver/core";

export interface Content {
  dmGuide: string;
  rules: RulesLibrary;
  packs: ReadonlyMap<string, PackLibrary>;
  packSummaries: readonly PackSummary[];
}

/** Folder that holds `packs/`, `rules/` and `dm-guide.md`: next to the bundle when deployed, the repository root from source. */
export const defaultContentRoot = existsSync(join(import.meta.dirname, "dm-guide.md"))
  ? import.meta.dirname
  : resolve(import.meta.dirname, "../../..");

/** Reads the markdown files and the `maps/*.json` files under a folder, with paths relative to it. */
function readTree(root: string): ContentFile[] {
  return readdirSync(root, { recursive: true, encoding: "utf8" })
    .map((entry) => entry.split("\\").join("/"))
    .filter((entry) => entry.endsWith(".md") || MAP_PATH_PATTERN.test(entry))
    .sort()
    .map((path) => ({ path, content: readFileSync(join(root, path), "utf8") }));
}

/** Reads and validates `rules/`, every `packs/<id>/` and `dm-guide.md` under `root`; throws when anything is invalid. */
export function loadContent(root: string = defaultContentRoot): Content {
  const rules = loadRules(readTree(join(root, "rules")));
  if (!rules.ok) {
    throw new Error(`Invalid rules content:\n${rules.error.message}`);
  }
  const packsDir = join(root, "packs");
  const packs = new Map<string, PackLibrary>();
  const packIds = readdirSync(packsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const packId of packIds) {
    const pack = loadPack(packId, readTree(join(packsDir, packId)), rules.value);
    if (!pack.ok) {
      throw new Error(`Invalid pack "${packId}":\n${pack.error.message}`);
    }
    packs.set(packId, pack.value);
  }
  return {
    dmGuide: readFileSync(join(root, "dm-guide.md"), "utf8"),
    rules: rules.value,
    packs,
    packSummaries: [...packs.values()].map(packSummary),
  };
}
