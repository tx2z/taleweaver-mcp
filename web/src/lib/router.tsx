/* eslint-disable react-refresh/only-export-components -- the router module exports its hooks, helpers and `Link` together */
import { useSyncExternalStore, type MouseEvent, type ReactNode } from "react";

/** A path router for the routes of the app; Hosting rewrites only these routes to index.html (`rewrites` in `web/firebase.json`). */

function subscribe(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
  };
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}

export function navigate(
  path: string,
  options: { replace?: boolean } = {},
): void {
  if (options.replace === true) window.history.replaceState(null, "", path);
  else window.history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export type Route =
  | { name: "home" }
  | { name: "campaign"; campaignId: string }
  | { name: "table"; campaignId: string }
  | { name: "join" }
  | { name: "play"; campaignId: string }
  | { name: "notFound" };

export function matchRoute(path: string): Route {
  if (path === "/") return { name: "home" };
  if (path === "/join") return { name: "join" };
  const campaign = /^\/campaigns\/([^/]+)(\/table)?\/?$/.exec(path);
  const play = /^\/play\/([^/]+)\/?$/.exec(path);
  const encodedId = campaign?.[1] ?? play?.[1];
  if (encodedId === undefined) return { name: "notFound" };
  try {
    const campaignId = decodeURIComponent(encodedId);
    return play
      ? { name: "play", campaignId }
      : {
          name: campaign?.[2] === undefined ? "campaign" : "table",
          campaignId,
        };
  } catch {
    return { name: "notFound" };
  }
}

export function Link({
  to,
  className,
  children,
}: {
  to: string;
  className?: string;
  children: ReactNode;
}) {
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey
    )
      return;
    event.preventDefault();
    navigate(to);
  };
  return (
    <a href={to} onClick={onClick} className={className}>
      {children}
    </a>
  );
}
