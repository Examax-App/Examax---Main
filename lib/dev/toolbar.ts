"use client";

import { useEffect, useSyncExternalStore } from "react";

/*
 * Whether the localhost tools in the bottom-right corner are hidden — the
 * dev panel's pills, its Examax mark and Next's own development badge — so
 * a page can be looked at, or screenshotted, without them. Kept in
 * localStorage (or, where storage is blocked, for as long as the page
 * lives) and read through useSyncExternalStore so the server render and
 * hydration agree. Pages that make room for the tools (Korepetytor AI's
 * corner button, the chat's composer) read it too, and drop back down.
 */

const KEY = "examax:dev:tools-hidden";
const EVENT = "examax:dev:tools";
let fallback = false;

function read() {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return fallback;
  }
}

export function setDevToolsHidden(hidden: boolean) {
  fallback = hidden;
  try {
    localStorage.setItem(KEY, hidden ? "1" : "0");
  } catch {
    // Storage blocked: the fallback above carries the choice until a reload.
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** True while the tools are hidden; always false in production, where they do not exist. */
export function useDevToolsHidden() {
  const hidden = useSyncExternalStore(subscribe, read, () => false);
  return process.env.NODE_ENV === "development" && hidden;
}

/** Whether a page should leave room for the tools: in development, while they show. */
export function useDevToolsShown() {
  const hidden = useDevToolsHidden();
  return process.env.NODE_ENV === "development" && !hidden;
}

const BADGE_STYLE = "examax-hide-next-badge";

/**
 * Hides Next's development badge while the tools are hidden. It lives in
 * the shadow root of <nextjs-portal>, so the rule goes in there, aimed at
 * the badge alone — error overlays still open as they should.
 */
export function useNextBadgeHidden(hidden: boolean) {
  useEffect(() => {
    const apply = () => {
      const root = document.querySelector("nextjs-portal")?.shadowRoot;
      if (!root) return;
      const existing = root.getElementById(BADGE_STYLE);
      if (hidden && !existing) {
        const style = document.createElement("style");
        style.id = BADGE_STYLE;
        style.textContent = "[data-next-badge-root]{display:none!important}";
        root.appendChild(style);
      } else if (!hidden && existing) existing.remove();
    };
    apply();
    // The portal mounts after hydration; catch it when it arrives.
    const observer = new MutationObserver(apply);
    observer.observe(document.body, { childList: true });
    return () => observer.disconnect();
  }, [hidden]);
}
