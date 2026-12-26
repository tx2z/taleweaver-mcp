import { dirname, isAbsolute, relative, resolve } from "node:path";
import { baseConfig } from "../eslint.base.js";

const coreDir = resolve(import.meta.dirname, "src", "core");
const coreMessage =
  "src/core stays pure: import only from src/core and zod (no firebase-functions, firebase-admin, shell or aliases).";

// Reports a relative import or export-from whose resolved path is outside src/core (dynamic import is banned outright).
const relativeStaysInCore = {
  meta: { type: "problem", schema: [], messages: { outside: coreMessage } },
  create(context) {
    const check = (node) => {
      const source = node.source?.value;
      if (typeof source !== "string" || !source.startsWith(".")) {
        return;
      }
      const path = relative(coreDir, resolve(dirname(context.filename), source));
      if (path.startsWith("..") || isAbsolute(path)) {
        context.report({ node, messageId: "outside" });
      }
    };
    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
    };
  },
};

const coreImports = (allowed) => ({
  "core/relative-stays-in-core": "error",
  "no-restricted-imports": [
    "error",
    { patterns: [{ regex: `^(?!\\.{1,2}/|${allowed})`, message: coreMessage }] },
  ],
  "no-restricted-syntax": ["error", { selector: "ImportExpression", message: coreMessage }],
});

export default [
  ...baseConfig(import.meta.dirname),
  {
    files: ["src/core/**/*.ts"],
    plugins: { core: { rules: { "relative-stays-in-core": relativeStaysInCore } } },
    rules: coreImports("zod$|zod/mini$"),
  },
  { files: ["src/core/**/*.{test,spec}.ts"], rules: coreImports("zod$|zod/mini$|vitest$") },
];
