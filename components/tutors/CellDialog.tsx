"use client";

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { glue } from "@/components/enterprise/pieces";
import { INSIDE } from "@/components/tutors/dialog-pictures";
import { Frost } from "@/components/tutors/Frost";
import { askTurns } from "@/components/tutors/kit";
import type { CellKey } from "@/components/tutors/Possibilities";

const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";

/** The sheet's place, as a transform that lays it over the cell it grew from. */
function over(cell: HTMLElement | null, sheet: HTMLElement | null) {
  const to = cell?.getBoundingClientRect();
  const own = sheet?.getBoundingClientRect();
  if (!to || !own) return "none";
  return `translate(${to.left - own.left}px, ${to.top - own.top}px) scale(${to.width / own.width}, ${to.height / own.height})`;
}

/**
 * An opened cell. An empty white sheet grows from the cell's own rectangle and
 * the contents fade in on it, so no text is ever stretched; closing runs it
 * back. The browser's own modal dialog keeps the focus inside and gives it
 * back to the button after.
 */
export function CellDialog({ name, title, from, onClosed }: { name: CellKey; title: string; from: React.RefObject<HTMLElement | null>; onClosed: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const heading = useId();
  const { sentence, points, Picture } = INSIDE[name];

  useEffect(() => {
    const node = dialog.current;
    if (!node || node.open) return;
    const root = document.documentElement;
    const bar = window.innerWidth - root.clientWidth;
    node.showModal();
    root.style.overflow = "hidden";
    if (bar) root.style.paddingRight = `${bar}px`;
    askTurns();
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fill = "backwards" as const;
    veil.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
    if (!calm) ground.current?.animate([{ transform: over(from.current, sheet.current) }, { transform: "none" }], { duration: 320, easing: EASE });
    content.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: calm ? 0 : 200, fill });
    return () => {
      root.style.overflow = "";
      root.style.paddingRight = "";
      node.close();
      askTurns();
    };
  }, [from]);

  const close = async () => {
    if (closing.current) return;
    closing.current = true;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const forwards = "forwards" as const;
    content.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 80, fill: forwards });
    veil.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: forwards });
    const back = ground.current?.animate(calm ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: "none", opacity: 1 }, { opacity: 1, offset: 0.7 }, { transform: over(from.current, sheet.current), opacity: 0 }], { duration: calm ? 80 : 260, easing: EASE, fill: forwards });
    await back?.finished.catch(() => undefined);
    dialog.current?.close();
    onClosed();
  };

  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        void close();
      }}
      className="fixed inset-0 m-0 size-full max-h-none max-w-none overflow-hidden bg-transparent p-0 text-charcoal backdrop:bg-transparent"
    >
      <div ref={veil} className="absolute inset-0 bg-white/70 backdrop-blur-[3px]" onClick={() => void close()} />
      <div ref={sheet} className="absolute inset-0 sm:inset-x-4 sm:bottom-auto sm:top-1/2 sm:mx-auto sm:max-w-[1040px] sm:-translate-y-1/2">
        <div ref={ground} className="absolute inset-0 origin-top-left bg-white shadow-md ring-1 ring-ash sm:rounded-largecards" />
        <div ref={content} className="relative h-full">
          <div className="h-full overflow-y-auto overscroll-contain sm:h-auto sm:max-h-[calc(100dvh-48px)] sm:rounded-largecards">
            <div className="grid gap-x-12 gap-y-6 px-5 pb-6 pt-6 sm:px-8 sm:pb-8 sm:pt-8 md:grid-cols-[minmax(0,1fr)_280px]">
              <div className="pr-12 md:pr-0">
                <h2 id={heading} className="text-heading-sm font-medium text-charcoal sm:text-heading">
                  {glue(title)}
                </h2>
                <p className="mt-2 max-w-[460px] text-pretty text-body-lg text-steel">{glue(sentence)}</p>
              </div>
              <ul className="divide-y divide-ash text-body text-charcoal md:mr-12">
                {points.map((point) => (
                  <li key={point} className="py-2 first:pt-0 md:first:pt-1.5">
                    {glue(point)}
                  </li>
                ))}
              </ul>
            </div>
            <div className="relative border-t border-ash px-4 py-5 sm:p-8">
              <Frost from="corners" />
              <div className="relative">
                <Picture />
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Zamknij"
            onClick={() => void close()}
            className="focus-ring absolute right-3 top-4 grid size-10 cursor-pointer place-items-center rounded-buttons border border-ash bg-white text-steel transition-colors duration-150 hover:bg-paper-mist hover:text-charcoal sm:right-6 sm:top-6"
          >
            <X className="size-4" strokeWidth={2} aria-hidden />
          </button>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
