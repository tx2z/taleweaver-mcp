import { execFileSync, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod/mini";

// Runs after the real cpSync of every copy, so a test can plant what a concurrent writer could add after the checks.
const afterCopy = vi.hoisted<{ run: ((to: string) => void) | null }>(() => ({ run: null }));
vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return {
    ...actual,
    cpSync: (...args: Parameters<typeof actual.cpSync>) => {
      actual.cpSync(...args);
      afterCopy.run?.(String(args[1]));
    },
  };
});

const fn = <T>() => z.custom<T>((value) => typeof value === "function");
const Assets = z.object({
  parseDeployAssets: fn<(value: unknown) => string[]>(),
  copyAssets: fn<(repoRoot: string, outDir: string, entries: string[]) => void>(),
});
const Bundle = z.object({
  findLangRoot: fn<(kitDir: string) => string>(),
  esbuildOptions:
    fn<
      (options: {
        entry: string;
        outfile: string;
        nodeMajor: string;
        external: string[];
      }) => Parameters<typeof build>[0]
    >(),
});
const load = (file: string) => import(pathToFileURL(join(import.meta.dirname, "..", file)).href);
const assets = Assets.parse(await load("assets.mjs"));
const bundle = Bundle.parse(await load("bundle.mjs"));

const hasMkfifo = spawnSync("mkfifo", ["--help"]).error === undefined;

let work = "";
let repo = "";
let out = "";

function write(file: string, text: string) {
  fs.mkdirSync(dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function copy(entries: string[]) {
  assets.copyAssets(repo, out, entries);
}

// The message the copy throws, or "no error".
function refusal(entries: string[]): string {
  try {
    copy(entries);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "no error";
}

// Every path of dir, whatever its type, relative to it.
function listing(dir: string): string[] {
  return fs.readdirSync(dir, { recursive: true }).map(String).sort();
}

function files(dir: string): string[] {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
    .sort();
}

beforeEach(() => {
  work = fs.mkdtempSync(join(tmpdir(), "deploy-assets-"));
  repo = join(work, "repo");
  out = join(work, "out");
  write(join(repo, ".nvmrc"), "24\n");
  write(join(repo, "content", "a.md"), "text a\n");
  write(join(repo, "content", "deep", "b.md"), "text b\n");
  write(join(repo, "guide.md"), "guide\n");
  write(join(repo, "functions", "data", "p.json"), '{"k":1}\n');
  write(join(out, "package.json"), "{}\n");
  write(join(out, "index.js"), "");
});

afterEach(() => {
  afterCopy.run = null;
  fs.rmSync(work, { recursive: true, force: true });
});

describe("parseDeployAssets", () => {
  it("reads an absent field as no entries and an array of non-empty strings as is", () => {
    expect(assets.parseDeployAssets(undefined)).toEqual([]);
    expect(assets.parseDeployAssets([])).toEqual([]);
    expect(assets.parseDeployAssets(["content", "guide.md"])).toEqual(["content", "guide.md"]);
  });

  it.each([[null], ["x"], [{}], [[1]], [[""]], [["content", null]]])(
    "refuses the value %j",
    (value) => {
      expect(() => assets.parseDeployAssets(value)).toThrow(
        new Error("deployAssets in package.json must be an array of non-empty strings"),
      );
    },
  );
});

describe("findLangRoot", () => {
  it("returns the kit directory when it holds .nvmrc", () => {
    expect(bundle.findLangRoot(repo)).toBe(repo);
  });

  it("returns the parent of a sibling kit directory when the parent holds .nvmrc", () => {
    expect(bundle.findLangRoot(join(repo, "functions"))).toBe(repo);
  });

  it("prefers the kit directory when it and its parent both hold .nvmrc", () => {
    const kit = join(repo, "functions");
    write(join(kit, ".nvmrc"), "24\n");
    expect(bundle.findLangRoot(kit)).toBe(kit);
  });

  it("throws when neither the kit directory nor its parent holds .nvmrc", () => {
    const kit = join(work, "elsewhere", "kit");
    fs.mkdirSync(kit, { recursive: true });
    expect(() => bundle.findLangRoot(kit)).toThrow(
      new Error(".nvmrc not found in the project directory or its parent"),
    );
  });
});

describe("copyAssets", () => {
  it("copies repository-root entries and a kit-directory entry by base name", () => {
    copy(["content", "guide.md", "functions/data"]);
    expect(files(out)).toEqual([
      "content/a.md",
      "content/deep/b.md",
      "data/p.json",
      "guide.md",
      "index.js",
      "package.json",
    ]);
    expect(fs.readFileSync(join(out, "content", "deep", "b.md"), "utf8")).toBe("text b\n");
    expect(fs.readFileSync(join(out, "guide.md"), "utf8")).toBe("guide\n");
    expect(fs.readFileSync(join(out, "data", "p.json"), "utf8")).toBe('{"k":1}\n');
  });

  it("changes nothing for an empty list", () => {
    copy([]);
    expect(listing(out)).toEqual(["index.js", "package.json"]);
  });

  it.each([
    ["missing", "not found"],
    ["guide.md/x", "not found"],
    ["Content", "not found"],
    ["content/A.md", "not found"],
    ["../shared", "not a relative path inside the repository"],
    ["/etc", "not a relative path inside the repository"],
    ["a//b", "not a relative path inside the repository"],
    ["content/", "not a relative path inside the repository"],
    ["./content", "not a relative path inside the repository"],
    ["content\\a.md", "not a relative path inside the repository"],
    ["", "not a relative path inside the repository"],
  ])("refuses the entry %j", (entry, reason) => {
    expect(refusal(["content", entry])).toBe(`deploy asset ${entry}: ${reason}`);
    expect(listing(out)).toEqual(["index.js", "package.json"]);
  });

  it("refuses a hidden entry, a hidden segment of an entry and a hidden file inside a folder", () => {
    write(join(repo, ".env"), "KEY=1\n");
    write(join(repo, "content", ".env"), "KEY=1\n");
    expect(refusal(["guide.md", ".env"])).toBe("deploy asset .env: is hidden");
    expect(refusal(["content/.env"])).toBe("deploy asset content/.env: is hidden");
    expect(refusal(["guide.md", "content"])).toBe("deploy asset content/.env: is hidden");
    fs.rmSync(join(repo, "content", ".env"));
    write(join(repo, "content", "deep", ".hidden", "c.md"), "c\n");
    expect(refusal(["guide.md", "content"])).toBe("deploy asset content/deep/.hidden: is hidden");
    expect(listing(out)).toEqual(["index.js", "package.json"]);
  });

  it.runIf(hasMkfifo)("refuses a FIFO as an entry and inside a listed folder", () => {
    execFileSync("mkfifo", [join(repo, "content", "pipe")]);
    execFileSync("mkfifo", [join(repo, "pipe")]);
    expect(refusal(["guide.md", "content"])).toBe(
      "deploy asset content/pipe: is not a file or folder",
    );
    expect(refusal(["pipe"])).toBe("deploy asset pipe: is not a file or folder");
    expect(listing(out)).toEqual(["index.js", "package.json"]);
  });

  it("refuses a symlinked entry and a symlinked parent folder, naming the link", () => {
    write(join(work, "outside", "secret.md"), "secret\n");
    fs.symlinkSync(join(work, "outside", "secret.md"), join(repo, "link.md"));
    fs.symlinkSync(join(work, "outside"), join(repo, "linked"));
    expect(refusal(["content", "link.md"])).toBe("deploy asset link.md: is a symlink");
    expect(refusal(["linked/secret.md"])).toBe("deploy asset linked: is a symlink");
    expect(listing(out)).toEqual(["index.js", "package.json"]);
  });

  it("refuses a symlink inside a listed folder", () => {
    write(join(work, "outside", "secret.md"), "secret\n");
    fs.symlinkSync(join(work, "outside", "secret.md"), join(repo, "content", "deep", "link.md"));
    expect(refusal(["guide.md", "content"])).toBe(
      "deploy asset content/deep/link.md: is a symlink",
    );
    expect(listing(out)).toEqual(["index.js", "package.json"]);
  });

  it.runIf(process.getuid?.() !== 0)("wraps a read error with the entry and its code", () => {
    write(join(repo, "locked", "x.md"), "x\n");
    fs.chmodSync(join(repo, "locked"), 0o000);
    try {
      expect(refusal(["locked/x.md"])).toBe("deploy asset locked/x.md: cannot be read (EACCES)");
    } finally {
      fs.chmodSync(join(repo, "locked"), 0o700);
    }
    expect(listing(out)).toEqual(["index.js", "package.json"]);
  });

  it.runIf(process.getuid?.() !== 0)(
    "wraps a read error of a folder inside a listed folder",
    () => {
      const deep = join(repo, "content", "deep");
      fs.chmodSync(deep, 0o000);
      try {
        expect(refusal(["content"])).toBe("deploy asset content/deep: cannot be read (EACCES)");
      } finally {
        fs.chmodSync(deep, 0o700);
      }
      expect(listing(out)).toEqual(["index.js", "package.json"]);
    },
  );

  it("refuses a symlink that appears in the destination after the checks", () => {
    write(join(work, "outside", "secret.md"), "secret\n");
    afterCopy.run = (to) => {
      fs.symlinkSync(join(work, "outside", "secret.md"), join(to, "late.md"));
    };
    expect(refusal(["content"])).toBe("deploy asset content/late.md: is a symlink");
  });

  it("refuses a destination that already exists in the bundle, whatever its case", () => {
    write(join(repo, "package.json"), "{}\n");
    write(join(repo, "Index.JS"), "");
    expect(refusal(["content", "package.json"])).toBe(
      "deploy asset package.json: already exists in the bundle",
    );
    expect(refusal(["content", "Index.JS"])).toBe(
      "deploy asset Index.JS: already exists in the bundle",
    );
    expect(listing(out)).toEqual(["index.js", "package.json"]);
  });

  it.each([
    ["content", "a/content", "b/content"],
    ["case", "a/content", "b/Content"],
    ["normalisation", "a/caf\u00e9", "b/cafe\u0301"],
    ["final sigma", "a/\u03c3-data", "b/\u03c2-data"],
  ])("refuses two entries with one base name (%s)", (_name, first, second) => {
    write(join(repo, first, "x.md"), "x\n");
    write(join(repo, second, "y.md"), "y\n");
    expect(refusal([first, second])).toBe(`deploy asset ${second}: already exists in the bundle`);
    expect(listing(out)).toEqual(["index.js", "package.json"]);
  });
});

describe("asset read from bundled code", () => {
  it("returns the file content through import.meta.url once the folder is copied beside the bundle", async () => {
    const entry = join(work, "src", "entry.ts");
    write(
      entry,
      'import { readFileSync } from "node:fs";\nexport const text = readFileSync(new URL("./content/a.md", import.meta.url), "utf8");\n',
    );
    const bundleDir = join(work, "bundle");
    await build(
      bundle.esbuildOptions({
        entry,
        outfile: join(bundleDir, "index.js"),
        nodeMajor: process.versions.node.split(".")[0] ?? "24",
        external: [],
      }),
    );
    const url = pathToFileURL(join(bundleDir, "index.js")).href;
    await expect(import(`${url}?before`)).rejects.toThrow("ENOENT");
    assets.copyAssets(repo, bundleDir, ["content"]);
    const mod = z.object({ text: z.string() }).parse(await import(`${url}?after`));
    expect(mod.text).toBe("text a\n");
  });
});
