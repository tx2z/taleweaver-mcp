import { existsSync } from "node:fs";
import { join } from "node:path";

// The lang root of a kit: the kit directory or its parent, whichever holds .nvmrc (the kit directory wins when both do).
// It is the pnpm workspace root.
export function findLangRoot(kitDir) {
  const langRoot = [kitDir, join(kitDir, "..")].find((dir) => existsSync(join(dir, ".nvmrc")));
  if (langRoot === undefined) {
    throw new Error(".nvmrc not found in the project directory or its parent");
  }
  return langRoot;
}

// The esbuild options of the deploy bundle: one ESM file for Node, with the external packages left to the deploy install.
export function esbuildOptions({ entry, outfile, nodeMajor, external }) {
  return {
    entryPoints: [entry],
    outfile,
    bundle: true,
    platform: "node",
    format: "esm",
    target: `node${nodeMajor}`,
    external,
    banner: {
      js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
    },
    logLevel: "warning",
  };
}
