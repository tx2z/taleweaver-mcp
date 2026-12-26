import { join } from "node:path";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const eslint = new ESLint({
  cwd: root,
  overrideConfig: tseslint.configs.disableTypeChecked,
});

async function boundaryErrors(source: string, file = "synthetic.ts"): Promise<string[]> {
  const results = await eslint.lintText(source, { filePath: join(root, "src", "core", file) });
  return results
    .flatMap((result) => result.messages)
    .filter((message) =>
      ["core/relative-stays-in-core", "no-restricted-imports", "no-restricted-syntax"].includes(
        message.ruleId ?? "",
      ),
    )
    .map((message) => message.ruleId ?? "");
}

describe("core import boundary", () => {
  it.each([
    ["a package outside the allowlist", 'import { initializeApp } from "firebase-admin/app";'],
    ["a shell module through a dotted path", 'import { schema } from "./../shell/schemas";'],
    ["a shell module through src", 'import { schema } from "../../src/shell/x";'],
    ["a shell module one level up", 'import { schema } from "../shell/schemas";'],
    ["the entry module", 'import { api } from "../index";'],
    ["a path out of src through node_modules", 'import { x } from "../../node_modules/x";'],
    ["a path out of src into test", 'import { x } from "../../test/x";'],
    ["an export-from outside core", 'export { x } from "../shell/x";'],
    ["a dynamic import", 'export const load = () => import("./greeting");'],
    ["a dynamic import of a package", 'export const load = () => import("x");'],
    ["vitest in a non-test core file", 'import { it } from "vitest";'],
  ])("rejects %s", async (_name, source) => {
    expect(await boundaryErrors(source)).not.toEqual([]);
  });

  it("accepts a relative core module and zod", async () => {
    const source =
      'import * as z from "zod/mini";\nimport { ok } from "./result";\nexport const value = [z, ok];';
    expect(await boundaryErrors(source)).toEqual([]);
  });

  it("accepts a module named index inside core", async () => {
    expect(
      await boundaryErrors('import { x } from "./models/index.js";\nexport const y = x;'),
    ).toEqual([]);
  });

  it("accepts vitest in a core test file", async () => {
    expect(
      await boundaryErrors(
        'import { it } from "vitest";\nit("x", () => undefined);',
        "synthetic.test.ts",
      ),
    ).toEqual([]);
  });
});
