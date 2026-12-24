import { useSyncExternalStore } from "react";
import { whenDrawn } from "@/lib/dashboard/drawn";

/*
 * One training starts at a time, and the button that started it says so until question 1 is on the screen (24 Dec 2026),
 * as "Nowy trening" does. Views press through `useStartPress` (components/dashboard/useStarting.ts); this holds which
 * button it was, whether the student has gone elsewhere meanwhile, and the page they are still on (`heldRoute`).
 */

export type Start = { key: string; /** The student left the page: the training is kept, never opened over where they went. */ left: boolean };

type Current = Start & { path: string; gone: Promise<void>; leave: () => void };

let current: Current | null = null;
const listeners = new Set<() => void>();
const set = (next: Current | null) => {
  current = next;
  for (const listener of listeners) listener();
};

/** The start under way, taken by whatever runs it before its first wait, to ask later whether the student is still there. */
export const startUnderWay = (): Start | null => current;

/** The student goes to another page: the start lets go of its button and opens nothing. A move within the page changes nothing. */
export function leaveStart(href: string = window.location.href) {
  if (current && new URL(href, window.location.href).pathname !== current.path) current.leave();
}

const onClick = (event: MouseEvent) => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!(anchor instanceof HTMLAnchorElement) || (anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return;
  leaveStart(anchor.href);
};
const onBack = () => leaveStart();

/**
 * Runs one start for the button `key`: `run` starts the training and opens it, and gives its id, or null when nothing
 * started (already said on screen). A press while another is under way does nothing. True once question 1 is drawn.
 */
export async function pressStart(key: string, run: () => Promise<string | null>): Promise<boolean> {
  if (current) return false;
  let leave = () => {};
  const gone = new Promise<void>((resolve) => (leave = resolve));
  const mine: Current = {
    key,
    left: false,
    path: window.location.pathname,
    gone,
    leave: () => {
      mine.left = true;
      leave();
      end();
    },
  };
  const end = () => {
    document.removeEventListener("click", onClick, true);
    window.removeEventListener("popstate", onBack);
    if (current === mine) set(null);
  };
  set(mine);
  document.addEventListener("click", onClick, true);
  window.addEventListener("popstate", onBack);
  try {
    const id = await run();
    if (!id || mine.left) return false;
    await Promise.race([whenDrawn(id), gone]);
    return !mine.left;
  } finally {
    end();
  }
}

/** The key of the button whose training is starting, or null. */
export function useStartingKey(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => current?.key ?? null,
    () => null,
  );
}

/* ── The page stays ──────────────────────────────────────────────────────── */

let held: { path: string; drawn: Promise<void> } | null = null;

/** From here the page the student is on stays until this training's question is drawn, in place of the route's skeleton. */
export function holdPage(path: string, practiceId: string) {
  const drawn = Promise.race([whenDrawn(practiceId), ...(current ? [current.gone] : [])]).then(() => {
    if (held === mine) held = null;
  });
  const mine = { path, drawn };
  held = mine;
}

/** What the loading screen of `path` waits for instead of showing itself (RouteLoading), or null. */
export const heldRoute = (path: string): Promise<void> | null => (held?.path === path ? held.drawn : null);
