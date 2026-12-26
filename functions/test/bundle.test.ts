import { execFileSync, spawnSync } from "node:child_process";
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
import { homedir, tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import * as z from "zod/mini";

const root = join(import.meta.dirname, "..");
const langRoot = [root, join(root, "..")].find((dir) => existsSync(join(dir, ".nvmrc"))) ?? root;
const outDir = join(root, "dist", "functions");

const DeployManifest = z.object({
  type: z.literal("module"),
  main: z.literal("index.js"),
  packageManager: z.string(),
  engines: z.object({ node: z.string(), pnpm: z.string() }),
  dependencies: z.record(z.string(), z.string()),
});

const Lockfile = z.object({
  pruneLockfile: z.custom<(dir: string, env: NodeJS.ProcessEnv) => void>(
    (value) => typeof value === "function",
  ),
  lockOfImporter: z.custom<(text: string, importer: string) => string>(
    (value) => typeof value === "function",
  ),
  lockedPackages: z.custom<(text: string) => Set<string>>((value) => typeof value === "function"),
  assertDeployedLocked: z.custom<
    (workspace: string, deployed: string, dependencies: Record<string, string>) => void
  >((value) => typeof value === "function"),
});
const lockfile = Lockfile.parse(await import(pathToFileURL(join(root, "lockfile.mjs")).href));
const lockedPackages = (file: string) => lockfile.lockedPackages(readFileSync(file, "utf8"));

function versionOf(packages: Set<string>, name: string): string[] {
  return [...packages].filter((key) => key.startsWith(`${name}@`));
}

function deployedPins(): Record<string, string> {
  return DeployManifest.parse(JSON.parse(readFileSync(join(outDir, "package.json"), "utf8")))
    .dependencies;
}

// integrity and dependencies of every package of a pnpm-lock.yaml, by `name@version`.
function lockDetails(text: string) {
  const integrity = new Map<string, string>();
  const dependencies = new Map<string, Record<string, string>>();
  let section = "";
  let current = "";
  let group = "";
  for (const line of text.split("\n")) {
    if (/^\S/.test(line)) {
      section = line.replace(/:$/, "");
      continue;
    }
    const header = /^ {2}'?([^'\s].*?)'?:$/.exec(line)?.[1];
    if (header !== undefined) {
      current = section === "snapshots" ? header.replace(/\(.*$/, "") : header;
      group = "";
    } else if (section === "packages") {
      const value = /^ {4}resolution: \{integrity: ([^,}]+)/.exec(line)?.[1];
      if (value !== undefined) {
        integrity.set(current, value);
      }
    } else if (section === "snapshots") {
      group = /^ {4}(\w+):$/.exec(line)?.[1] ?? group;
      const dependency = /^ {6}'?([^':\s]+)'?: (\S+)$/.exec(line);
      if (
        dependency?.[1] !== undefined &&
        dependency[2] !== undefined &&
        (group === "dependencies" || group === "optionalDependencies")
      ) {
        const version = dependency[2].replace(/\(.*$/, "");
        dependencies.set(current, {
          ...dependencies.get(current),
          [dependency[1]]: version.includes("@") ? `npm:${version}` : version,
        });
      }
    }
  }
  return { integrity, dependencies };
}

// Writes the registry metadata pnpm keeps in `<cacheDir>/<kind>/registry.npmjs.org/` for the given packages: the locked
// version, its dependencies and integrity as the lockfile records them, published now (inside the release-age window).
function seedMetadata(cacheDir: string, kind: string, lockText: string, keys: string[]) {
  const { integrity, dependencies } = lockDetails(lockText);
  const published = new Date().toISOString();
  const byName = new Map<string, Record<string, unknown>>();
  for (const key of keys) {
    const at = key.lastIndexOf("@");
    const name = key.slice(0, at);
    const version = key.slice(at + 1);
    byName.set(name, {
      ...byName.get(name),
      [version]: {
        name,
        version,
        dependencies: dependencies.get(key) ?? {},
        dist: {
          tarball: `https://registry.npmjs.org/${name}/-/${name.split("/").pop() ?? name}-${version}.tgz`,
          integrity: integrity.get(key) ?? "",
        },
      },
    });
  }
  for (const [name, versions] of byName) {
    const file = join(cacheDir, kind, "registry.npmjs.org", `${name}.json`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(
      file,
      JSON.stringify({
        name,
        "dist-tags": { latest: Object.keys(versions).at(-1) },
        cachedAt: Date.now(),
        time: Object.fromEntries(Object.keys(versions).map((version) => [version, published])),
        versions,
      }),
    );
  }
}

// `make build` writes dist/functions/ before the tests run (the emulator serves it); this suite reads it.
describe("deploy bundle", () => {
  it("writes dist/functions/ with a manifest of the external packages only", () => {
    expect(existsSync(join(outDir, "index.js"))).toBe(true);
    const text = readFileSync(join(outDir, "package.json"), "utf8");
    const manifest = DeployManifest.parse(JSON.parse(text));
    expect(Object.keys(manifest.dependencies).sort()).toEqual([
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
    expect(manifest.packageManager).toBe(rootManifest.packageManager);
    expect(manifest.packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+\+sha512\./);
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
      // Longer than the bound of the pnpm call inside the build, so a hung pnpm is killed by the build itself.
      const run = () =>
        spawnSync(process.execPath, ["build.mjs"], {
          cwd: kit,
          encoding: "utf8",
          timeout: 90_000,
          killSignal: "SIGKILL",
        });

      const built = run();
      expect(built.stderr).toBe("");
      expect(built.status).toBe(0);
      expect(readFileSync(join(bundle, ".env.shop-prod"), "utf8")).toBe("A=project\n");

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
    for (const name of ["firebase-admin", "firebase-functions", "google-auth-library"]) {
      const keys = versionOf(deployed, name);
      expect(keys.length).toBeGreaterThan(0);
      for (const key of keys) {
        expect(workspace.has(key)).toBe(true);
      }
    }
    for (const key of deployed) {
      expect(workspace.has(key)).toBe(true);
    }
    const workspaceText = readFileSync(join(langRoot, "pnpm-lock.yaml"), "utf8");
    const deployedText = readFileSync(join(outDir, "pnpm-lock.yaml"), "utf8");
    expect(() => {
      lockfile.assertDeployedLocked(workspaceText, deployedText, deployedPins());
    }).not.toThrow();
    expect(deployed.size).toBeLessThan(workspace.size);
    execFileSync(
      "pnpm",
      ["install", "--frozen-lockfile", "--lockfile-only", "--offline", "--ignore-workspace"],
      { cwd: outDir, stdio: "pipe" },
    );
  });

  it("prunes the unpruned importer lockfile offline, reading the pnpm cache the release-age check ignores", () => {
    const workspaceText = readFileSync(join(langRoot, "pnpm-lock.yaml"), "utf8");
    const unpruned = lockfile.lockOfImporter(workspaceText, relative(langRoot, root) || ".");
    const closure = lockedPackages(join(outDir, "pnpm-lock.yaml"));
    const workDir = mkdtempSync(join(tmpdir(), "deploy-lock-"));
    try {
      const cacheDir = join(workDir, "cache");
      for (const file of ["package.json", "pnpm-workspace.yaml"]) {
        copyFileSync(join(outDir, file), join(workDir, file));
      }
      writeFileSync(
        join(workDir, ".npmrc"),
        `${readFileSync(join(outDir, ".npmrc"), "utf8")}cache-dir=${cacheDir}\nstore-dir=${join(workDir, "store")}\n`,
      );
      writeFileSync(join(workDir, "pnpm-lock.yaml"), unpruned);
      const roots = Object.entries(deployedPins()).map(([name, version]) => `${name}@${version}`);
      // The store is empty: pnpm resolves a package it finds in the store without reading its metadata.
      // pnpm reads metadata-ff-v1.3 when the release-age check is off and metadata-v1.3 when it is on. The first holds
      // the whole deploy closure, the second only the two deployed packages (their dependencies are not cached).
      seedMetadata(cacheDir, "metadata-ff-v1.3", unpruned, [...closure]);
      seedMetadata(cacheDir, "metadata-v1.3", unpruned, roots);
      const home = join(workDir, "home");
      const env = {
        ...process.env,
        HOME: home,
        XDG_CACHE_HOME: join(home, "cache"),
        XDG_CONFIG_HOME: join(home, "config"),
        XDG_DATA_HOME: join(home, "data"),
        XDG_STATE_HOME: join(home, "state"),
        COREPACK_HOME:
          process.env["COREPACK_HOME"] ??
          join(process.env["XDG_CACHE_HOME"] ?? join(homedir(), ".cache"), "node", "corepack"),
        COREPACK_ENABLE_NETWORK: "0",
      };

      const withCheck = (() => {
        try {
          execFileSync("pnpm", ["install", "--lockfile-only", "--offline", "--ignore-workspace"], {
            cwd: workDir,
            env,
            stdio: "pipe",
            timeout: 60_000,
            killSignal: "SIGKILL",
          });
          return "pruned without an error";
        } catch (error) {
          const output = z.looseObject({ stdout: z.unknown(), stderr: z.unknown() }).parse(error);
          return `${String(output.stdout)}${String(output.stderr)}`;
        }
      })();
      expect(withCheck).toContain("ERR_PNPM_NO_OFFLINE_META");
      expect(withCheck).toContain(join(cacheDir, "metadata-v1.3"));
      for (const root of roots) {
        expect(withCheck).not.toContain(`Failed to resolve ${root}`);
      }

      lockfile.pruneLockfile(workDir, env);
      const prunedText = readFileSync(join(workDir, "pnpm-lock.yaml"), "utf8");
      const pruned = lockfile.lockedPackages(prunedText);
      const input = lockfile.lockedPackages(unpruned);
      for (const key of pruned) {
        expect(input.has(key)).toBe(true);
      }
      expect(pruned.size).toBeLessThan(input.size);
      for (const root of roots) {
        expect(pruned.has(root)).toBe(true);
      }
      lockfile.assertDeployedLocked(workspaceText, prunedText, deployedPins());
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  });

  it("fails the build check when the deploy lockfile holds a package the workspace lockfile lacks", () => {
    const workspaceText = readFileSync(join(langRoot, "pnpm-lock.yaml"), "utf8");
    const deployedText = readFileSync(join(outDir, "pnpm-lock.yaml"), "utf8");
    const name =
      [...lockedPackages(join(outDir, "pnpm-lock.yaml"))].find((key) =>
        key.startsWith("firebase-functions@"),
      ) ?? "";
    expect(name).not.toBe("");
    const doctored = workspaceText.replace(`  ${name}:`, "  firebase-functions@0.0.0:");
    expect(doctored).not.toBe(workspaceText);
    expect(() => {
      lockfile.assertDeployedLocked(doctored, deployedText, deployedPins());
    }).toThrow(name);
  });

  it("fails the build check when the deploy lockfile holds no packages", () => {
    const workspaceText = readFileSync(join(langRoot, "pnpm-lock.yaml"), "utf8");
    expect(() => {
      lockfile.assertDeployedLocked(workspaceText, "lockfileVersion: '9.0'\n", deployedPins());
    }).toThrow("holds no packages");
  });

  it("fails the build check when a deployed package is not in the deploy lockfile at its pinned version", () => {
    const workspaceText = readFileSync(join(langRoot, "pnpm-lock.yaml"), "utf8");
    const deployedText = readFileSync(join(outDir, "pnpm-lock.yaml"), "utf8");
    for (const name of Object.keys(deployedPins())) {
      expect(() => {
        lockfile.assertDeployedLocked(workspaceText, deployedText, {
          ...deployedPins(),
          [name]: "0.0.0",
        });
      }).toThrow(`${name}@0.0.0`);
    }
  });

  it("fails the build check when a deployed package resolves differently from the workspace lockfile", () => {
    const workspaceText = readFileSync(join(langRoot, "pnpm-lock.yaml"), "utf8");
    const deployedText = readFileSync(join(outDir, "pnpm-lock.yaml"), "utf8");
    const key = `firebase-functions@${deployedPins()["firebase-functions"] ?? ""}`;
    const doctored = workspaceText.replace(
      new RegExp(`(\n {2}'?${key}'?:\n {4}resolution: \\{integrity: sha512-)`),
      "$1X",
    );
    expect(doctored).not.toBe(workspaceText);
    expect(() => {
      lockfile.assertDeployedLocked(doctored, deployedText, deployedPins());
    }).toThrow(key);
  });

  it("exports the mcp function and bundles zod", async () => {
    const mod = z
      .looseObject({ mcp: z.unknown() })
      .parse(await import(pathToFileURL(join(outDir, "index.js")).href));
    expect(typeof mod.mcp).toBe("function");
    expect(readFileSync(join(outDir, "index.js"), "utf8")).not.toMatch(/from\s*["']zod[/"']/);
  });
});
