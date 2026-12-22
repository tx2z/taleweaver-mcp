import { build } from "esbuild"
import { cpSync, mkdirSync, symlinkSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { basename, join } from "node:path"

const functionsDir = import.meta.dirname
const repoRoot = join(functionsDir, "..")
const outDir = join(functionsDir, "dist")

// Packages the Firebase deploy installs itself; everything else is bundled into index.js.
const external = ["firebase-admin", "firebase-functions"]
const { dependencies, engines, deployAssets } = JSON.parse(readFileSync(join(functionsDir, "package.json"), "utf8"))

rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir)

await build({
  entryPoints: [join(functionsDir, "src/index.ts")],
  outfile: join(outDir, "index.js"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  external,
  // Bundled CommonJS packages (express and its dependencies) call require().
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
})

writeFileSync(
  join(outDir, "package.json"),
  JSON.stringify(
    {
      name: "taleweaver-functions",
      private: true,
      type: "module",
      main: "index.js",
      engines,
      dependencies: Object.fromEntries(external.map((name) => [name, dependencies[name]])),
    },
    null,
    2,
  ) + "\n",
)

// Files the function reads at runtime, listed in package.json as paths relative to the repository root.
for (const asset of deployAssets) {
  cpSync(join(repoRoot, asset), join(outDir, basename(asset)), { recursive: true })
}
// Per-project parameter files (`.env.<projectId>`) are read by the Firebase CLI from the functions source.
for (const name of readdirSync(functionsDir).filter((entry) => entry.startsWith(".env."))) {
  cpSync(join(functionsDir, name), join(outDir, name))
}
// The emulator looks for the `firebase-functions` binary in the source's node_modules; deploys skip node_modules.
symlinkSync(join(functionsDir, "node_modules"), join(outDir, "node_modules"), "dir")
