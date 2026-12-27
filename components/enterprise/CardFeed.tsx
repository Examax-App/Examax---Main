"use client";

import { useEffect, useState } from "react";
import { BookMarked, ChartSpline, CircleCheck, Cone, FileCheck2, FileText, Languages, Percent, RefreshCcw, Route, Scale, Sigma, Timer, TrendingUp } from "lucide-react";
import { cn } from "@/lib/cn";
import { useInView, useReducedMotion } from "@/lib/hooks";
import type { IconComponent } from "@/lib/icon";

const BLUE = "text-electric-blue";
const GREEN = "text-[#15803d]";
const AMBER = "text-[#b45309]";
const VIOLET = "text-lavender";

type Card = { icon: IconComponent; title: string; mark: IconComponent; tint: string; detail: string };

/** What the sample student did, the newest last. The same student as in every picture on the page. */
const STUDENT: Card[] = [
  { icon: TrendingUp, title: "Temat opanowany", mark: Scale, tint: GREEN, detail: "Równania liniowe" },
  { icon: Timer, title: "Arkusz rozpoczęty", mark: FileText, tint: VIOLET, detail: "Matura, maj 2025" },
  { icon: Route, title: "Nowy temat w planie", mark: Cone, tint: BLUE, detail: "Bryły obrotowe" },
  { icon: RefreshCcw, title: "Temat do powtórki", mark: Percent, tint: AMBER, detail: "Procenty" },
  { icon: CircleCheck, title: "Zadanie rozwiązane", mark: ChartSpline, tint: GREEN, detail: "Funkcja liniowa" },
  { icon: FileCheck2, title: "Arkusz oddany", mark: FileText, tint: BLUE, detail: "Matura, maj 2025" },
];

/** Papers the bank has, for "Te same zasady w całej Polsce". */
const PAPERS: Card[] = [
  { icon: FileText, title: "Ósmoklasista, 2024", mark: Sigma, tint: BLUE, detail: "Matematyka" },
  { icon: FileText, title: "Matura, maj 2024", mark: Languages, tint: VIOLET, detail: "Język angielski" },
  { icon: FileText, title: "Ósmoklasista, 2025", mark: BookMarked, tint: GREEN, detail: "Język polski" },
  { icon: FileText, title: "Matura, maj 2025", mark: Sigma, tint: BLUE, detail: "Matematyka" },
  { icon: FileText, title: "Ósmoklasista, 2026", mark: Languages, tint: VIOLET, detail: "Język angielski" },
  { icon: FileText, title: "Matura, maj 2026", mark: BookMarked, tint: GREEN, detail: "Język polski" },
];

const CARDS = { student: STUDENT, papers: PAPERS };

const EVERY_MS = 3200;
/** A card and the gap under it. */
const PITCH = 90;

/** A new card arrives on top every few seconds, the rest move down one, and the oldest leaves. */
export function CardFeed({ of, show, className }: { of: keyof typeof CARDS; show: number; className?: string }) {
  const cards = CARDS[of];
  const reduced = useReducedMotion();
  const { ref, inView } = useInView<HTMLDivElement>(0.2);
  const [newest, setNewest] = useState(cards.length - 1);

  useEffect(() => {
    if (reduced || !inView) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setNewest((current) => current + 1);
    }, EVERY_MS);
    return () => window.clearInterval(timer);
  }, [reduced, inView]);

  /* One card waits above the first place and one has just left the last. */
  const serials = Array.from({ length: show + 2 }, (_, index) => newest + 1 - index);
  return (
    <div ref={ref} className={cn("relative", className)} style={{ height: show * PITCH }}>
      {serials.map((serial) => {
        const place = newest - serial;
        const event = cards[((serial % cards.length) + cards.length) % cards.length];
        return (
          <div
            key={serial}
            className="absolute inset-x-0 top-0 h-[82px] rounded-xl border border-ash bg-white/95 px-2.5 shadow-sm transition-[transform,opacity] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
            style={{ transform: `translateY(${(place < 0 ? -0.35 : place) * PITCH}px)`, opacity: place < 0 || place >= show ? 0 : 1 }}
          >
            <p className="flex h-9 items-center gap-1.5 text-xs font-medium text-slate">
              <event.icon className="size-3.5 text-charcoal" strokeWidth={1.75} />
              {event.title}
            </p>
            <p className="flex h-[34px] items-center gap-2 rounded-lg border border-ash bg-white px-2.5 text-xs text-slate">
              <event.mark className={cn("size-3.5", event.tint)} strokeWidth={2} />
              {event.detail}
            </p>
          </div>
        );
      })}
    </div>
  );
}
