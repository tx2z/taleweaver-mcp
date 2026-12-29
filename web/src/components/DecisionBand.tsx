import { useStrings } from "@/lib/i18n";
import type { AskEvent } from "@/lib/overlay";

/** A decision on the table screen: whose turn it is, the question and the numbered options with "something else" last. */
export function DecisionBand({ event }: { event: AskEvent }) {
  const t = useStrings();
  const { characterName, question, options } = event.payload;
  return (
    <section className="flex min-w-0 flex-col gap-[0.3em] border-4 border-accent bg-card px-[0.6em] py-[0.4em] break-words">
      <p className="text-[1.2em]">
        <span className="font-pixel text-[0.7em] text-accent">
          {t.turnOf(characterName)}
        </span>{" "}
        {question}
      </p>
      <ol className="flex flex-wrap gap-x-[1.2em] gap-y-[0.3em] text-[1.05em]">
        {[...options, t.somethingElse].map((option, index, all) => (
          <li
            key={index}
            className={`flex min-w-0 items-center gap-[0.5em] ${index === all.length - 1 ? "text-muted-foreground" : ""}`}
          >
            <span className="bg-accent px-[0.45em] py-[0.25em] font-pixel text-[0.7em] text-accent-foreground">
              {String(index + 1)}
            </span>
            {option}
          </li>
        ))}
      </ol>
    </section>
  );
}
