import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as z from "zod/mini";

const Params = z.object({
  listParamFiles: z.custom<(kitDir: string) => string[]>((value) => typeof value === "function"),
});
const { listParamFiles } = Params.parse(
  await import(pathToFileURL(join(import.meta.dirname, "..", "params.mjs")).href),
);

let kit = "";

function write(...names: string[]) {
  for (const name of names) {
    fs.writeFileSync(join(kit, name), "A=1\n");
  }
}

beforeEach(() => {
  kit = fs.mkdtempSync(join(tmpdir(), "param-files-"));
  fs.writeFileSync(
    join(kit, ".firebaserc"),
    JSON.stringify({ projects: { default: "demo-shop", prod: "shop-prod" }, targets: {} }),
  );
});

afterEach(() => {
  fs.rmSync(kit, { recursive: true, force: true });
});

describe("parameter files", () => {
  it("lists the shared, emulator, project id and alias files", () => {
    const names = [".env", ".env.demo-shop", ".env.local", ".env.prod", ".env.shop-prod"];
    write(...names);
    expect(listParamFiles(kit).sort()).toEqual(names);
  });

  it("lists nothing, without reading .firebaserc, when there is only .env.example or an unrelated name", () => {
    fs.rmSync(join(kit, ".firebaserc"));
    expect(listParamFiles(kit)).toEqual([]);
    write(".env.example", ".envrc");
    expect(listParamFiles(kit)).toEqual([]);
  });

  it("refuses a file for no project or alias of .firebaserc, and a name in another case", () => {
    write(".env", ".env.shop-prdo");
    expect(() => listParamFiles(kit)).toThrow(
      /^parameter file \.env\.shop-prdo: no project or alias in \.firebaserc$/,
    );
    fs.rmSync(join(kit, ".env.shop-prdo"));
    write(".Env.shop-prod");
    expect(() => listParamFiles(kit)).toThrow(
      /^parameter file \.Env\.shop-prod: no project or alias in \.firebaserc$/,
    );
  });

  it("knows only the shared and emulator files when .firebaserc has no projects", () => {
    fs.writeFileSync(join(kit, ".firebaserc"), "{}");
    write(".env", ".env.local");
    expect(listParamFiles(kit).sort()).toEqual([".env", ".env.local"]);
    write(".env.shop-prod");
    expect(() => listParamFiles(kit)).toThrow(/^parameter file \.env\.shop-prod: no project/);
  });

  it("refuses a symlink and a folder", () => {
    fs.symlinkSync(join(kit, ".firebaserc"), join(kit, ".env.shop-prod"));
    expect(() => listParamFiles(kit)).toThrow(
      /^parameter file \.env\.shop-prod: is not a regular file$/,
    );
    fs.rmSync(join(kit, ".env.shop-prod"));
    fs.mkdirSync(join(kit, ".env.shop-prod"));
    expect(() => listParamFiles(kit)).toThrow(
      /^parameter file \.env\.shop-prod: is not a regular file$/,
    );
  });
});
