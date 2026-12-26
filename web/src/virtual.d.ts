declare module "virtual:pack-looks" {
  import type { PackTheme } from "@taleweaver/core";

  /** Theme and cover image URL by pack id; a pack lists only what its pack.md declares. */
  const packLooks: Record<string, { theme?: PackTheme; cover?: string } | undefined>;
  export default packLooks;
}

declare module "virtual:pack-maps" {
  /** The parsed JSON of each pack file by pack id and path inside the pack (`maps/<id>.json`); unvalidated. */
  const packJson: Record<string, Record<string, unknown> | undefined>;
  export default packJson;
}
