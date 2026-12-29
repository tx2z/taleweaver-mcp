import { build } from "esbuild";
import { copyFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { copyAssets, parseDeployAssets } from "./assets.mjs";
import { esbuildOptions, findLangRoot } from "./bundle.mjs";
import { deployLockfile } from "./lockfile.mjs";
import { listParamFiles } from "./params.mjs";

const root = import.meta.dirname;
// Cloud Build fails a function with a pnpm-lock.yaml whose own dependencies lack the Functions Framework.
const external = ["@google-cloud/functions-framework", "firebase-functions", "firebase-admin"];

const langRoot = findLangRoot(root);
const nodeMajor = readFileSync(join(langRoot, ".nvmrc"), "utf8").trim().split(".")[0];
const packageManager = JSON.parse(readFileSync(join(langRoot, "package.json"), "utf8")).packageManager ?? "";
const pnpmVersion = /^pnpm@(\d+\.\d+\.\d+)/.exec(packageManager)?.[1];
if (pnpmVersion === undefined) {
  throw new Error("packageManager of the lang root package.json must be pnpm@<version>");
}

const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const dependencies = {};
for (const name of external) {
  const version = manifest.dependencies?.[name];
  if (typeof version !== "string" || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(`${name} must be pinned to an exact version in package.json, found: ${version}`);
  }
  dependencies[name] = version;
}

const deployAssets = parseDeployAssets(manifest.deployAssets);
const paramFiles = listParamFiles(root);

const outDir = join(root, "dist", "functions");
rmSync(outDir, { recursive: true, force: true });
await build(
  esbuildOptions({ entry: join(root, "src", "index.ts"), outfile: join(outDir, "index.js"), nodeMajor, external }),
);
// No packageManager: with one, pnpm 12 refuses a frozen install unless the lockfile also locks pnpm itself. Cloud Build takes
// the version from engines.pnpm.
writeFileSync(
  join(outDir, "package.json"),
  `${JSON.stringify({ type: "module", main: "index.js", engines: { node: nodeMajor, pnpm: pnpmVersion }, dependencies }, null, 2)}\n`,
);

// The deploy install runs no dependency install script: ignore-scripts in .npmrc for the pnpm versions that read it there,
// ignoreScripts in pnpm-workspace.yaml for those that take only registry and auth settings from .npmrc.
writeFileSync(join(outDir, ".npmrc"), "ignore-scripts=true\n");
writeFileSync(join(outDir, "pnpm-workspace.yaml"), "ignoreScripts: true\n");

// The workspace lockfile cut to the deployed packages and everything they need: the deploy installs the versions pnpm
// resolved and audited (Cloud Run functions runs pnpm install when it finds a pnpm-lock.yaml).
const workspaceLock = readFileSync(join(langRoot, "pnpm-lock.yaml"), "utf8");
writeFileSync(join(outDir, "pnpm-lock.yaml"), deployLockfile(workspaceLock, relative(langRoot, root) || ".", dependencies));

for (const name of paramFiles) {
  copyFileSync(join(root, name), join(outDir, name));
}
copyAssets(langRoot, outDir, deployAssets);
