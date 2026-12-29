import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import * as z from "zod/mini";

const root = join(import.meta.dirname, "..");
const langRoot = [root, join(root, "..")].find((dir) => existsSync(join(dir, ".nvmrc"))) ?? root;
const outDir = join(root, "dist", "functions");

const DeployManifest = z.object({
  type: z.literal("module"),
  main: z.literal("index.js"),
  packageManager: z.optional(z.string()),
  engines: z.object({ node: z.string(), pnpm: z.string() }),
  dependencies: z.record(z.string(), z.string()),
});

const Lockfile = z.object({
  deployLockfile: z.custom<
    (text: string, importer: string, dependencies: Record<string, string>) => string
  >((value) => typeof value === "function"),
  lockedPackages: z.custom<(text: string) => Set<string>>((value) => typeof value === "function"),
});
const lockfile = Lockfile.parse(await import(pathToFileURL(join(root, "lockfile.mjs")).href));
const lockedPackages = (file: string) => lockfile.lockedPackages(readFileSync(file, "utf8"));
// perl <script> <seconds> <cmd>: runs <cmd> in its own process group and kills the whole group on expiry.
const BOUNDED_GROUP =
  "my $t = shift; my $pid = fork // die; unless ($pid) { setpgrp 0, 0; exec @ARGV or exit 127 } $SIG{ALRM} = sub { kill 'KILL', -$pid }; alarm $t; waitpid $pid, 0; exit($? & 127 ? 128 + ($? & 127) : $? >> 8)";

function versionOf(packages: Set<string>, name: string): string[] {
  return [...packages].filter((key) => key.startsWith(`${name}@`));
}

// A pnpm workspace lockfile whose importer `kit` has two dependencies, one dev dependency and every shape of edge.
const WORKSPACE_LOCK = `lockfileVersion: '9.0'

settings:
  autoInstallPeers: true

catalogs:
  default:
    dev:
      specifier: 1.0.0
      version: 1.0.0

importers:

  .:
    dependencies:
      other:
        specifier: 1.0.0
        version: 1.0.0

  kit:
    dependencies:
      '@s/app':
        specifier: 'catalog:'
        version: 2.0.0(peer@1.0.0)
      lib:
        specifier: ^1.0.0
        version: 1.0.0
    devDependencies:
      dev:
        specifier: 'catalog:'
        version: 1.0.0

packages:

  '@s/app@2.0.0':
    resolution: {integrity: sha512-app}

  '@s/quoted@1.0.0':
    resolution: {integrity: sha512-quoted}

  dev@1.0.0:
    resolution: {integrity: sha512-dev}

  lib@1.0.0:
    resolution: {integrity: sha512-lib}

  native-lib@1.0.0:
    resolution: {integrity: sha512-native-lib}

  native@1.0.0:
    resolution: {integrity: sha512-native}
    os: [linux]

  other@1.0.0:
    resolution: {integrity: sha512-other}

  peer@1.0.0:
    resolution: {integrity: sha512-peer}

  real@3.0.0:
    resolution: {integrity: sha512-real}

  shared@1.0.0:
    resolution: {integrity: sha512-shared}

snapshots:

  '@s/app@2.0.0(peer@1.0.0)':
    dependencies:
      alias: real@3.0.0
      peer: 1.0.0
    optionalDependencies:
      native: 1.0.0
      shared: 1.0.0
    transitivePeerDependencies:
      - supports-color

  '@s/quoted@1.0.0': {}

  dev@1.0.0:
    dependencies:
      native: 1.0.0

  lib@1.0.0:
    dependencies:
      shared: 1.0.0

  native-lib@1.0.0: {}

  native@1.0.0:
    dependencies:
      native-lib: 1.0.0
      quoted: '@s/quoted@1.0.0'
      real: 3.0.0

  other@1.0.0: {}

  peer@1.0.0: {}

  real@3.0.0: {}

  shared@1.0.0:
    optional: true
`;
const KIT_PINS = { lib: "1.0.0", "@s/app": "2.0.0" };

// `make build` writes dist/functions/ before the tests run (the emulator serves it); this suite reads it.
describe("deploy bundle", () => {
  it("writes dist/functions/ with a manifest of the external packages only", () => {
    expect(existsSync(join(outDir, "index.js"))).toBe(true);
    const text = readFileSync(join(outDir, "package.json"), "utf8");
    const manifest = DeployManifest.parse(JSON.parse(text));
    expect(Object.keys(manifest.dependencies).sort()).toEqual([
      "@google-cloud/functions-framework",
      "firebase-admin",
      "firebase-functions",
    ]);
    for (const version of Object.values(manifest.dependencies)) {
      expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    }
    expect(manifest.engines.node).toBe(
      readFileSync(join(langRoot, ".nvmrc"), "utf8").trim().split(".")[0],
    );
    expect(text).not.toMatch(/workspace:|catalog:/);
    const rootManifest = z
      .looseObject({ packageManager: z.string() })
      .parse(JSON.parse(readFileSync(join(langRoot, "package.json"), "utf8")));
    expect(rootManifest.packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+\+sha512\./);
    expect(rootManifest.packageManager.startsWith(`pnpm@${manifest.engines.pnpm}+`)).toBe(true);
    expect(manifest.packageManager).toBeUndefined();
  });

  it("holds the generated files, the parameter files and the base name of each declared deploy asset, nothing else", () => {
    const declared = z
      .looseObject({ deployAssets: z.optional(z.array(z.string())) })
      .parse(JSON.parse(readFileSync(join(root, "package.json"), "utf8"))).deployAssets;
    const paramFiles = readdirSync(root).filter(
      (name) => /^\.env(\.|$)/.test(name) && name !== ".env.example",
    );
    expect(readdirSync(outDir).sort()).toEqual(
      [
        ".npmrc",
        "index.js",
        "package.json",
        "pnpm-lock.yaml",
        "pnpm-workspace.yaml",
        ...paramFiles,
        ...(declared ?? []).map((entry) => entry.split("/").at(-1) ?? entry),
      ].sort(),
    );
  });

  it("runs the build with parameter files: copies them, and refuses an unknown one before touching the bundle", () => {
    const repo = mkdtempSync(join(tmpdir(), "param-build-"));
    try {
      const kit = join(repo, relative(langRoot, root));
      const bundle = join(kit, "dist", "functions");
      mkdirSync(join(kit, "src"), { recursive: true });
      for (const name of [".nvmrc", "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"]) {
        copyFileSync(join(langRoot, name), join(repo, name));
      }
      for (const name of readdirSync(root).filter((file) => file.endsWith(".mjs"))) {
        copyFileSync(join(root, name), join(kit, name));
      }
      const manifest = z
        .looseObject({})
        .parse(JSON.parse(readFileSync(join(root, "package.json"), "utf8")));
      writeFileSync(
        join(kit, "package.json"),
        JSON.stringify({ ...manifest, deployAssets: undefined }),
      );
      symlinkSync(join(root, "node_modules"), join(kit, "node_modules"));
      writeFileSync(join(kit, "src", "index.ts"), "export const api = 1;\n");
      writeFileSync(join(kit, ".firebaserc"), '{ "projects": { "prod": "shop-prod" } }');
      writeFileSync(join(kit, ".env.shop-prod"), "A=project\n");
      // An empty PATH: the build calls no package manager, so its lockfile cannot depend on a pnpm cache or store.
      const run = () =>
        spawnSync(process.execPath, ["build.mjs"], {
          cwd: kit,
          env: { ...process.env, PATH: "" },
          encoding: "utf8",
          timeout: 60_000,
          killSignal: "SIGKILL",
        });

      const built = run();
      expect(built.stderr).toBe("");
      expect(built.status).toBe(0);
      expect(readFileSync(join(bundle, ".env.shop-prod"), "utf8")).toBe("A=project\n");
      expect(readFileSync(join(bundle, "pnpm-lock.yaml"), "utf8")).toBe(
        readFileSync(join(outDir, "pnpm-lock.yaml"), "utf8"),
      );

      const before = readdirSync(bundle).sort();
      writeFileSync(join(kit, ".env.shop-prdo"), "A=typo\n");
      const refused = run();
      expect(refused.status).toBe(1);
      expect(refused.stderr).toContain(
        "parameter file .env.shop-prdo: no project or alias in .firebaserc",
      );
      expect(readdirSync(bundle).sort()).toEqual(before);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  }, 120_000);

  it("keeps the parameter files out of the deploy upload", () => {
    const { functions } = z
      .looseObject({ functions: z.array(z.looseObject({ ignore: z.array(z.string()) })) })
      .parse(JSON.parse(readFileSync(join(root, "firebase.json"), "utf8")));
    for (const { ignore } of functions) {
      expect(ignore).toEqual(expect.arrayContaining([".env", ".env.*", "*.local"]));
    }
  });

  it("refuses dependency install scripts at the deploy install", () => {
    expect(readFileSync(join(outDir, ".npmrc"), "utf8")).toBe("ignore-scripts=true\n");
    expect(readFileSync(join(outDir, "pnpm-workspace.yaml"), "utf8")).toBe("ignoreScripts: true\n");
  });

  it("ships a lockfile whose packages are the ones the workspace lockfile resolved", () => {
    const workspace = lockedPackages(join(langRoot, "pnpm-lock.yaml"));
    const deployed = lockedPackages(join(outDir, "pnpm-lock.yaml"));
    for (const name of [
      "@google-cloud/functions-framework",
      "firebase-admin",
      "firebase-functions",
      "google-auth-library",
    ]) {
      const keys = versionOf(deployed, name);
      expect(keys.length).toBeGreaterThan(0);
      for (const key of keys) {
        expect(workspace.has(key)).toBe(true);
      }
    }
    for (const key of deployed) {
      expect(workspace.has(key)).toBe(true);
    }
    expect(deployed.size).toBeLessThan(workspace.size);
    // pnpm repairs an incomplete lockfile without failing, so an accepted one is also left as it is. It needs the network: pnpm
    // checks the release age of every package.
    const text = readFileSync(join(outDir, "pnpm-lock.yaml"), "utf8");
    const install = spawnSync(
      "perl",
      [
        "-e",
        BOUNDED_GROUP,
        "60",
        "pnpm",
        "install",
        "--frozen-lockfile",
        "--lockfile-only",
        "--ignore-workspace",
      ],
      { cwd: outDir, encoding: "utf8" },
    );
    expect(install.status, `${install.stdout}${install.stderr}`).toBe(0);
    expect(readFileSync(join(outDir, "pnpm-lock.yaml"), "utf8")).toBe(text);
  }, 90_000);

  it("ships the optional dependencies the workspace lockfile resolved for firebase-admin", () => {
    const text = readFileSync(join(langRoot, "pnpm-lock.yaml"), "utf8");
    const snapshot = /\n {2}firebase-admin@\S+:\n(?: {4}.*\n)+/.exec(
      text.slice(text.lastIndexOf("\nsnapshots:\n")),
    )?.[0];
    const optional = /\n {4}optionalDependencies:\n((?: {6}.*\n)+)/.exec(snapshot ?? "")?.[1] ?? "";
    const names = [...optional.matchAll(/^ {6}'?([^':]+)'?: /gm)].map((match) => match[1] ?? "");
    expect(names).toContain("@google-cloud/firestore");
    const deployed = lockedPackages(join(outDir, "pnpm-lock.yaml"));
    for (const name of names) {
      expect(versionOf(deployed, name)).not.toEqual([]);
    }
  });

  it("ignores the document that locks pnpm itself, which pnpm 12 writes before the packages", () => {
    // The packages document has no settings section, so the one of the first document must not reach the result.
    const packagesLock = WORKSPACE_LOCK.replace("settings:\n  autoInstallPeers: true\n\n", "");
    const withPnpm = `---
lockfileVersion: '9.0'

settings:
  autoInstallPeers: false

importers:

  .:
    configDependencies: {}
    packageManagerDependencies:
      pnpm:
        specifier: 12.0.0
        version: 12.0.0

packages:

  pnpm@12.0.0:
    resolution: {integrity: sha512-pnpm}

snapshots:

  pnpm@12.0.0: {}

---
${packagesLock}`;
    expect(lockfile.deployLockfile(withPnpm, "kit", KIT_PINS)).toBe(
      lockfile.deployLockfile(packagesLock, "kit", KIT_PINS),
    );
    expect(lockfile.lockedPackages(withPnpm)).toEqual(lockfile.lockedPackages(packagesLock));
  });

  it("cuts the workspace lockfile to the deployed packages and everything they need", () => {
    const text = lockfile.deployLockfile(WORKSPACE_LOCK, "kit", KIT_PINS);
    const sectionOf = (source: string, name: string) =>
      source.slice(source.indexOf(`\n${name}:\n`)).split(/\n(?=\S)/)[1] ?? "";
    expect(text.slice(0, text.indexOf("packages:"))).toBe(`lockfileVersion: '9.0'

settings:
  autoInstallPeers: true

importers:

  .:
    dependencies:
      '@s/app':
        specifier: 2.0.0
        version: 2.0.0(peer@1.0.0)
      lib:
        specifier: 1.0.0
        version: 1.0.0

`);
    expect([...lockfile.lockedPackages(text)]).toEqual([
      "@s/app@2.0.0",
      "@s/quoted@1.0.0",
      "lib@1.0.0",
      "native-lib@1.0.0",
      "native@1.0.0",
      "peer@1.0.0",
      "real@3.0.0",
      "shared@1.0.0",
    ]);
    expect(sectionOf(text, "packages")).toContain("sha512-native}\n    os: [linux]\n");
    // native and what only it needs are optional; shared and real are also reached through a required dependency.
    expect(sectionOf(text, "snapshots")).toBe(
      sectionOf(WORKSPACE_LOCK, "snapshots")
        .replace(/ {2}dev@1\.0\.0:\n(?: {4}.*\n)+\n/, "")
        .replace("  other@1.0.0: {}\n\n", "")
        .replace("'@s/quoted@1.0.0': {}", "'@s/quoted@1.0.0':\n    optional: true")
        .replace("native-lib@1.0.0: {}", "native-lib@1.0.0:\n    optional: true")
        .replace("      real: 3.0.0\n", "      real: 3.0.0\n    optional: true\n")
        .replace("shared@1.0.0:\n    optional: true\n", "shared@1.0.0: {}\n"),
    );
  });

  it.each([
    ["an importer", "kit:", "gone:", "has no importer kit"],
    ["a pinned version", "version: 1.0.0\n    devDep", "version: 1.0.1\n    devDep", "lib@1.0.0"],
    ["a snapshot", "\n  native@1.0.0:\n    dep", "\n  gone@1.0.0:\n    dep", "native"],
    ["a package", "peer@1.0.0:\n    res", "gone@1.0.0:\n    res", "lacks a package"],
  ])("fails the build when the workspace lockfile lacks %s", (_, from, to, message) => {
    const doctored = WORKSPACE_LOCK.replace(from, to);
    expect(doctored).not.toBe(WORKSPACE_LOCK);
    expect(() => lockfile.deployLockfile(doctored, "kit", KIT_PINS)).toThrow(message);
  });

  it.each(["1.0.0(patch_hash=abc)", "file:vendor/lib"])(
    "fails the build when a deployed package needs a patched or local one (%s)",
    (version) => {
      const doctored = WORKSPACE_LOCK.replace(
        "      peer: 1.0.0\n",
        `      peer: ${version}\n`,
      ).replace("\n  peer@1.0.0: {}", `\n  peer@${version}: {}`);
      expect(() => lockfile.deployLockfile(doctored, "kit", KIT_PINS)).toThrow("patched or local");
    },
  );

  it("exports the mcp function and bundles zod", async () => {
    const mod = z
      .looseObject({ mcp: z.unknown() })
      .parse(await import(pathToFileURL(join(outDir, "index.js")).href));
    expect(typeof mod.mcp).toBe("function");
    expect(readFileSync(join(outDir, "index.js"), "utf8")).not.toMatch(/from\s*["']zod[/"']/);
  });
});
