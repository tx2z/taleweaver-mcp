import { coverForPack } from "@/lib/packs";

/** The pack's cover image as a banner, scaled without smoothing; nothing when the pack has no cover. */
export function PackCover({ packId }: { packId: string }) {
  const cover = coverForPack(packId);
  if (cover === undefined) return null;
  return (
    <img
      src={cover}
      alt=""
      data-slot="pack-cover"
      className="h-auto w-full [image-rendering:pixelated]"
    />
  );
}
