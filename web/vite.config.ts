import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { readdirSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { parse } from "yaml"
import { defineConfig, type Plugin } from "vitest/config"

const packsDir = fileURLToPath(new URL("../packs", import.meta.url))
const VIRTUAL_ID = "virtual:pack-looks"

/**
 * Module `virtual:pack-looks`: the `theme` and `cover` of every `packs/<id>/pack.md` frontmatter, with the cover as
 * an imported asset (hashed URL). Only these two fields reach the bundle; core's pack validator checks their values.
 */
function packLooks(): Plugin {
  return {
    name: "pack-looks",
    resolveId: (id) => (id === VIRTUAL_ID ? `\0${VIRTUAL_ID}` : undefined),
    load(id) {
      if (id !== `\0${VIRTUAL_ID}`) return undefined
      const imports: string[] = []
      const entries: string[] = []
      for (const dir of readdirSync(packsDir, { withFileTypes: true }).filter((entry) => entry.isDirectory())) {
        const manifest = `${packsDir}/${dir.name}/pack.md`
        this.addWatchFile(manifest)
        const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(manifest, "utf8"))?.[1] ?? ""
        const { theme, cover } = parse(frontmatter) as { theme?: string; cover?: string }
        const fields: string[] = []
        if (theme !== undefined) fields.push(`theme: ${JSON.stringify(theme)}`)
        if (cover !== undefined) {
          imports.push(
            `import cover${String(imports.length)} from ${JSON.stringify(`${packsDir}/${dir.name}/${cover}`)}`,
          )
          fields.push(`cover: cover${String(imports.length - 1)}`)
        }
        entries.push(`${JSON.stringify(dir.name)}: { ${fields.join(", ")} }`)
      }
      return `${imports.join("\n")}\nexport default { ${entries.join(", ")} }`
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), packLooks()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.tsx"],
    setupFiles: ["test/setup.ts"],
  },
})
