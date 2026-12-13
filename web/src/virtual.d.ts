declare module "virtual:pack-looks" {
  import type { PackTheme } from "@taleweaver/core"

  /** Theme and cover image URL by pack id; a pack lists only what its pack.md declares. */
  const packLooks: Record<string, { theme?: PackTheme; cover?: string } | undefined>
  export default packLooks
}
