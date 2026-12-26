import { PORTRAITS, type CharacterRecord } from "@taleweaver/core";
import { Sprite } from "@/components/Sprite";
import { useStrings } from "@/lib/i18n";
import { galleryTile } from "@/lib/sprites";

/** The numbered looks a player can pick for a character; a number taken by a character shows that character's name. */
export function PortraitGallery({
  characters,
  className,
}: {
  characters: readonly CharacterRecord[];
  className: string;
}) {
  const t = useStrings();
  return (
    <section
      aria-label={t.choosePortrait}
      className={`flex min-h-0 min-w-0 flex-col gap-[0.4em] ${className}`}
    >
      <h2 className="font-pixel text-[1.1em] text-accent">
        {t.choosePortrait}
      </h2>
      <ul className="grid min-h-0 flex-1 grid-cols-8 grid-rows-5 gap-[0.4em]">
        {PORTRAITS.map((_, index) => {
          const number = index + 1;
          const owner = characters.find(
            (character) => character.sheet.portrait === number,
          );
          return (
            <li
              key={number}
              aria-label={t.portraitNumber(number)}
              className="relative flex min-h-0 min-w-0 items-center justify-center overflow-hidden border-2 border-foreground bg-card [container-type:size]"
            >
              <span className={owner === undefined ? "" : "opacity-30"}>
                <Sprite
                  tile={galleryTile(number)}
                  size="size-[min(100cqh,100cqw)]"
                />
              </span>
              <span className="absolute top-0 left-0 bg-black/85 px-[0.3em] py-[0.1em] font-pixel text-[clamp(0.8em,22cqh,1.6em)] leading-none text-yellow-300">
                {number}
              </span>
              {owner !== undefined && (
                <span className="absolute right-0 bottom-0 left-0 truncate bg-black/85 px-[0.3em] text-center text-[clamp(0.6em,16cqh,0.9em)]">
                  {owner.sheet.name}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
