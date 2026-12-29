import type { ReactNode } from "react";

/** The dark full-screen layer of a roll, with a bar that drains over `durationMs` once it is given. */
export function OverlayFrame({
  durationMs,
  children,
}: {
  durationMs: number | undefined;
  children: ReactNode;
}) {
  return (
    <section className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-[1.2em] bg-black/90 p-[1.5em] text-center text-[1.3em]">
      {children}
      {durationMs !== undefined && (
        <div
          aria-hidden="true"
          className="h-[0.5em] w-2/5 border-[0.15em] border-muted-foreground"
        >
          <i
            className="block size-full origin-left bg-muted-foreground motion-safe:animate-timer-drain"
            style={{ animationDuration: `${String(durationMs)}ms` }}
          />
        </div>
      )}
    </section>
  );
}
