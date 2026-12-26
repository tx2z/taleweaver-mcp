import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import type { Rollup } from "vite";
import { defineConfig, type Plugin } from "vitest/config";

const packsDir = fileURLToPath(new URL("../packs", import.meta.url));
const LOOKS_VIRTUAL_ID = "virtual:pack-looks";
const MAPS_VIRTUAL_ID = "virtual:pack-maps";

/** Names of the pack folders under `packs/`. */
const packDirs = (): string[] =>
  readdirSync(packsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

/** A virtual module `id` whose source `source` builds on load. */
function virtualModule(
  name: string,
  id: string,
  source: (context: Rollup.PluginContext) => string,
): Plugin {
  return {
    name,
    resolveId: (requested) => (requested === id ? `\0${id}` : undefined),
    load(requested) {
      return requested === `\0${id}` ? source(this) : undefined;
    },
  };
}

/**
 * Module `virtual:pack-looks`: the `theme` and `cover` of every `packs/<id>/pack.md` frontmatter, with the cover as
 * an imported asset (hashed URL). Only these two fields reach the bundle; core's pack validator checks their values.
 */
const packLooks = (): Plugin =>
  virtualModule("pack-looks", LOOKS_VIRTUAL_ID, (context) => {
    const imports: string[] = [];
    const entries: string[] = [];
    for (const dir of packDirs()) {
      const manifest = `${packsDir}/${dir}/pack.md`;
      context.addWatchFile(manifest);
      const frontmatter =
        /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(manifest, "utf8"))?.[1] ?? "";
      const { theme, cover } = parse(frontmatter) as { theme?: string; cover?: string };
      const fields: string[] = [];
      if (theme !== undefined) fields.push(`theme: ${JSON.stringify(theme)}`);
      if (cover !== undefined) {
        imports.push(
          `import cover${String(imports.length)} from ${JSON.stringify(`${packsDir}/${dir}/${cover}`)}`,
        );
        fields.push(`cover: cover${String(imports.length - 1)}`);
      }
      entries.push(`${JSON.stringify(dir)}: { ${fields.join(", ")} }`);
    }
    return `${imports.join("\n")}\nexport default { ${entries.join(", ")} }`;
  });

/**
 * Module `virtual:pack-maps`: the parsed JSON of every `.json` file of every pack by pack id and path inside the pack.
 * Only these files reach the bundle (they hold no secrets); the web picks the maps with core's `MAP_PATH_PATTERN`
 * and validates them with `parseGameMap`.
 */
const packJson = (): Plugin =>
  virtualModule("pack-json", MAPS_VIRTUAL_ID, (context) => {
    const packs: Record<string, Record<string, unknown>> = {};
    for (const dir of packDirs()) {
      const files: Record<string, unknown> = {};
      for (const path of readdirSync(`${packsDir}/${dir}`, { recursive: true, encoding: "utf8" })) {
        if (!path.endsWith(".json")) continue;
        context.addWatchFile(`${packsDir}/${dir}/${path}`);
        files[path.split("\\").join("/")] = JSON.parse(
          readFileSync(`${packsDir}/${dir}/${path}`, "utf8"),
        );
      }
      packs[dir] = files;
    }
    return `export default ${JSON.stringify(packs)}`;
  });

export default defineConfig({
  plugins: [react(), tailwindcss(), packLooks(), packJson()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.tsx"],
    setupFiles: ["test/setup.ts"],
  },
});
