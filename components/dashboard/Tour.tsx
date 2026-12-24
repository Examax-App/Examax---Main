"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/dashboard/ui";
import { setTour } from "@/lib/dashboard/store";
import { cn } from "@/lib/cn";

/*
 * The first visit (fullPlatform.md §8). The passkey announcement before it
 * is PasskeyAnnouncement.tsx.
 *
 *   Tour           the guided tour of the five sections: the page dims, a
 *                  ring of light sits on each rail button in turn, and a
 *                  card beside it says what the section is for. It can be
 *                  skipped at any step and restarted from the student's
 *                  menu or Settings › Ogólne. Below 1024px, where the rail
 *                  is in the drawer, the card sits centred without a ring.
 */

const STEPS = [
  { target: "home", title: "Start", text: "Przegląd Twojej nauki: co kontynuować, co polecamy na dziś i jak idzie przygotowanie." },
  { target: "training", title: "Trening", text: "Tu tworzysz treningi i rozwiązujesz zadania — z podpowiedziami, wyjaśnieniami i zapisem postępu." },
  { target: "roadmap", title: "Roadmapa", text: "Twój plan nauki: działy i tematy z wymagań egzaminu, każdy ze swoim statusem. Nic nie jest zablokowane." },
  { target: "progress", title: "Postępy", text: "Jak się poprawiasz: dokładność, aktywność, mocne i słabe tematy." },
  { target: "simulations", title: "Symulacje", text: "Pełny arkusz w warunkach egzaminu: z zegarem, kartą odpowiedzi i raportem po oddaniu." },
  { target: "tutor", title: "Korepetytor AI", text: "Twój asystent. Tłumaczy krok po kroku, układa treningi i proponuje zmiany w planie — zawsze za Twoją zgodą. Jest też w prawym dolnym rogu." },
] as const;

type Box = { left: number; top: number; width: number; height: number };

export function Tour() {
  const [step, setStep] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const current = STEPS[step];
  const last = step === STEPS.length - 1;

  const measure = useCallback(() => {
    const node = document.querySelector<HTMLElement>(`[data-tour="${current.target}"]`);
    const rect = node?.getBoundingClientRect();
    // Hidden in the drawer below 1024px: no ring, a centred card.
    setBox(rect && rect.width > 0 && rect.left >= 0 ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height } : null);
  }, [current.target]);

  useLayoutEffect(() => {
    const frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  }, [measure]);

  useEffect(() => {
    window.addEventListener("resize", measure);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setTour("done");
      if (event.key === "ArrowRight") setStep((value) => Math.min(value + 1, STEPS.length - 1));
      if (event.key === "ArrowLeft") setStep((value) => Math.max(value - 1, 0));
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", measure);
      document.removeEventListener("keydown", onKey);
    };
  }, [measure]);

  const pad = 6;
  const card = box ? { left: box.left + box.width + 16, top: Math.max(12, Math.min(box.top - 12, window.innerHeight - 220)) } : null;

  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby="tour-title" className="fixed inset-0 z-[75]">
      {/* The dimmed page with a lit ring around the step's rail button */}
      {box ? (
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-xl transition-[left,top,width,height] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{ left: box.left - pad, top: box.top - pad, width: box.width + pad * 2, height: box.height + pad * 2, boxShadow: "0 0 0 9999px rgba(0,0,0,0.45), 0 0 0 2px rgba(255,255,255,0.9)" }}
        />
      ) : (
        <div aria-hidden className="absolute inset-0 bg-[rgb(0_0_0/0.45)]" />
      )}
      <div
        key={step}
        className={cn("animate-nudge-in absolute w-[320px] max-w-[calc(100vw-2rem)] rounded-cards border border-ash bg-white p-5 shadow-md", !card && "left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2")}
        style={card ? { left: card.left, top: card.top, ["--nudge-x" as string]: "-2px", ["--nudge-y" as string]: "0px" } : undefined}
      >
        <p className="text-xs font-medium tabular-nums text-fog">
          {step + 1} z {STEPS.length}
        </p>
        <h2 id="tour-title" className="mt-1.5 text-base font-semibold text-charcoal">
          {current.title}
        </h2>
        <p className="mt-1.5 text-pretty text-sm text-steel">{current.text}</p>
        <div className="mt-5 flex items-center justify-between gap-2">
          <button type="button" onClick={() => setTour("done")} className="rounded-md px-1 text-sm text-fog outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
            Pomiń
          </button>
          <div className="flex gap-2">
            {step > 0 ? (
              <Button variant="secondary" size="sm" onClick={() => setStep(step - 1)}>
                Wstecz
              </Button>
            ) : null}
            <Button size="sm" autoFocus onClick={() => (last ? setTour("done") : setStep(step + 1))}>
              {last ? "Zaczynamy" : "Dalej"}
            </Button>
          </div>
        </div>
        <div aria-hidden className="mt-4 flex gap-1">
          {STEPS.map((entry, index) => (
            <span key={entry.target} className={cn("h-1 flex-1 rounded-full transition-colors", index <= step ? "bg-charcoal" : "bg-paper-mist")} />
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
