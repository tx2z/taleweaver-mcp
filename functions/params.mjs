import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// The names of the Firebase parameter files in kitDir: .env, .env.local, and .env.<name> for each project id and alias of
// .firebaserc. .env.example is never one. Throws on any other .env.* name (also one that differs only in case) and on a
// parameter file that is not a regular file.
export function listParamFiles(kitDir) {
  const files = readdirSync(kitDir, { withFileTypes: true }).filter(
    ({ name }) => /^\.env(\.|$)/i.test(name) && name !== ".env.example",
  );
  if (files.length === 0) {
    return [];
  }
  const { projects = {} } = JSON.parse(readFileSync(join(kitDir, ".firebaserc"), "utf8"));
  const suffixes = ["local", ...Object.entries(projects).flat()];
  const known = new Set([".env", ...suffixes.map((suffix) => `.env.${suffix}`)]);
  for (const file of files) {
    if (!known.has(file.name)) {
      throw new Error(`parameter file ${file.name}: no project or alias in .firebaserc`);
    }
    if (!file.isFile()) {
      throw new Error(`parameter file ${file.name}: is not a regular file`);
    }
  }
  return files.map(({ name }) => name);
}
