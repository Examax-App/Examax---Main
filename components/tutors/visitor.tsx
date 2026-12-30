"use client";

import { useEffect, useRef, useState } from "react";
import { ClipboardList, FileText, StickyNote, X } from "lucide-react";
import { cn } from "@/lib/cn";

/*
 * What the visitor puts on the board by themselves: a menu that waits for them,
 * and the card they choose. None of it knows about the lesson or its clock.
 */

export type CardKind = "note" | "quiz" | "file";
export type OwnCard = { id: number; kind: CardKind; /** The lesson it was added in, which picks the quiz. */ lesson: number; at: [number, number] };
export const KINDS = [
  { kind: "note", label: "Notatka", icon: StickyNote },
  { kind: "quiz", label: "Quiz", icon: ClipboardList },
  { kind: "file", label: "Plik", icon: FileText },
] as const;
export const MOST_CARDS = 3;
const QUIZZES = [
  { question: "Ile to 25% z\u00a080?", answers: ["15", "20", "25", "30"], right: "20" },
  { question: "Kto napisał „Pana Tadeusza”?", answers: ["Słowacki", "Mickiewicz", "Norwid", "Krasiński"], right: "Mickiewicz" },
  { question: "I have lived here ___ 2020.", answers: ["for", "from", "since", "at"], right: "since" },
];

/** Stays open until something is chosen, or it is left by Escape, by Tab or by a click elsewhere. */
export function OwnMenu({ full, onChoose, onClose, className }: { /** Three cards are there already. */ full: boolean; onChoose: (kind: CardKind) => void; onClose: (back: boolean) => void; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    box.current?.querySelector("button")?.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => {
      /* The button that opened it closes it too, on its own click. */
      if (event.target instanceof Element && (box.current?.contains(event.target) || event.target.closest("[data-add]"))) return;
      close.current(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, []);
  return (
    <div
      ref={box}
      role="menu"
      aria-label="Dodaj na tablicę"
      data-own-menu
      onKeyDown={(event) => {
        if (event.key === "Escape") return onClose(true);
        if (event.key === "Tab") return onClose(false);
        const rows = [...(box.current?.querySelectorAll("button") ?? [])];
        const now = rows.indexOf(document.activeElement as HTMLButtonElement);
        const to = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: rows.length - 1 }[event.key];
        if (to === undefined) return;
        event.preventDefault();
        rows[(to + rows.length) % rows.length].focus();
      }}
      className={className}
    >
      {KINDS.map(({ kind, label, icon: Icon }) => (
        <button
          key={kind}
          type="button"
          role="menuitem"
          tabIndex={-1}
          aria-disabled={full}
          onClick={() => !full && onChoose(kind)}
          className={cn("flex h-10 w-full items-center gap-2 rounded-md px-2.5 text-left text-body-sm outline-none sm:h-9", full ? "text-fog" : "cursor-pointer text-charcoal hover:bg-paper-mist focus-visible:bg-paper-mist")}
        >
          <Icon className="size-4 text-fog" strokeWidth={1.75} aria-hidden />
          {label}
        </button>
      ))}
      {full ? <p className="px-2.5 pb-1.5 pt-1 text-xs text-steel">Zmieszczą się trzy karty.</p> : null}
    </div>
  );
}

const WIDTH = 216;

/** One card: held by its top line it goes where it is taken, with a pointer or with the arrow keys. */
export function Own({ card: { kind, lesson, at }, onMove, onRemove }: { card: OwnCard; onMove: (at: [number, number]) => void; onRemove: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const hold = useRef<[number, number] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const { label, icon: Icon } = KINDS.find((entry) => entry.kind === kind) ?? KINDS[0];
  const quiz = QUIZZES[lesson];

  /** Never past the board's edges. */
  const move = ([x, y]: [number, number]) => {
    const [own, board] = [box.current, box.current?.offsetParent];
    if (!own || !board) return;
    onMove([Math.max(0, Math.min(board.clientWidth - own.offsetWidth, x)), Math.max(0, Math.min(board.clientHeight - own.offsetHeight, y))]);
  };
  return (
    <div
      ref={box}
      role="group"
      aria-label={`Twoja karta: ${label}`}
      data-own-card={kind}
      className="animate-fade-in absolute overflow-hidden rounded-cards border border-ash bg-white shadow-md"
      style={{ width: WIDTH, left: `clamp(0px, ${at[0]}px, calc(100% - ${WIDTH}px))`, top: `clamp(0px, ${at[1]}px, calc(100% - 92px))` }}
    >
      <div className="flex items-center">
        <button
          type="button"
          aria-label={`Przesuń kartę: ${label}`}
          onPointerDown={(event) => {
            if (event.button !== 0 || !box.current) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            hold.current = [event.clientX - box.current.offsetLeft, event.clientY - box.current.offsetTop];
          }}
          onPointerMove={(event) => hold.current && move([event.clientX - hold.current[0], event.clientY - hold.current[1]])}
          onPointerUp={() => (hold.current = null)}
          onPointerCancel={() => (hold.current = null)}
          onKeyDown={(event) => {
            const by = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[event.key];
            if (!by || !box.current) return;
            event.preventDefault();
            move([box.current.offsetLeft + by[0], box.current.offsetTop + by[1]]);
          }}
          className="focus-ring flex h-9 flex-1 cursor-grab touch-none items-center gap-1.5 rounded-cards pl-3 text-xs font-medium text-steel active:cursor-grabbing"
        >
          <Icon className="size-3.5" strokeWidth={1.75} aria-hidden />
          {label}
        </button>
        <button type="button" aria-label={`Usuń kartę: ${label}`} onClick={onRemove} className="focus-ring grid size-9 cursor-pointer place-items-center rounded-cards text-fog transition-colors duration-150 hover:text-charcoal">
          <X className="size-3.5" strokeWidth={2} aria-hidden />
        </button>
      </div>
      {kind === "note" ? <textarea aria-label="Treść notatki" autoFocus maxLength={80} rows={3} placeholder="Napisz coś" className="block w-full resize-none bg-transparent px-3 pb-3 text-[16px] leading-6 text-charcoal outline-none placeholder:text-fog sm:text-body sm:leading-5" /> : null}
      {kind === "quiz" ? (
        <div className="px-3 pb-3">
          <p className="text-pretty text-body font-medium leading-5 text-charcoal">{quiz.question}</p>
          <div className="mt-2.5 grid grid-cols-2 gap-1.5">
            {quiz.answers.map((answer) => (
              <button
                key={answer}
                type="button"
                aria-pressed={picked === answer}
                onClick={() => setPicked(answer)}
                className={cn(
                  "focus-ring h-9 cursor-pointer rounded-buttons border text-body-sm transition-colors duration-150",
                  picked !== answer ? "border-ash text-charcoal hover:bg-paper-mist" : answer === quiz.right ? "border-[#86efac] bg-soft-mint text-[#15803d]" : "border-charcoal bg-paper-mist text-charcoal",
                )}
              >
                {answer}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {kind === "file" ? (
        <p className="flex items-center gap-2.5 px-3 pb-3 text-body font-medium text-charcoal">
          <span className="grid size-9 place-items-center rounded-buttons bg-paper-mist">
            <FileText className="size-4 text-steel" strokeWidth={1.75} aria-hidden />
          </span>
          Notatki.pdf
        </p>
      ) : null}
    </div>
  );
}
