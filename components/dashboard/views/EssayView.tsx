"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, ChevronRight, CircleDashed, X } from "lucide-react";
import { AiTeaser, Badge } from "@/components/dashboard/kit";
import { useStudy } from "@/components/dashboard/pieces";
import { Button, PageContent } from "@/components/dashboard/ui";
import { cn } from "@/lib/cn";

/*
 * Wypracowanie: the matura's long answer in Polish, written in full. The
 * task, a large editor counting words against the CKE minimum, saved as it
 * is written; "Oddaj do oceny" marks it against the essay criteria — an
 * estimate, so Pro; on Free the
 * same marking shows under the AI gate. The draft stays in this browser.
 */

const TASK = {
  prompt: "Czy warto pozostać wiernym swoim zasadom, nawet gdy grozi to utratą wszystkiego? Rozważ problem i uzasadnij swoje stanowisko. W argumentacji odwołaj się do „Antygony” Sofoklesa, innej lektury obowiązkowej i wybranego kontekstu.",
  minimum: 300,
};
const DRAFT_KEY = "examax:dashboard:essay-draft";

type Mark = { name: string; points: number; max: number; note: string };

function words(text: string) {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

/** The CKE essay criteria, marked from what the text shows: a stance, the readings, the paragraphs, the sentences and their punctuation. An estimate — the real marking is an examiner's. */
function markEssay(text: string): Mark[] {
  const lower = text.toLowerCase();
  const count = words(text);
  const paragraphs = text.split(/\n\s*\n/).filter((part) => part.trim()).length;
  const sentences = text.split(/[.!?]+/).map((part) => part.trim()).filter(Boolean);
  const average = sentences.length ? count / sentences.length : 0;
  const tidy = sentences.length ? sentences.filter((sentence) => /^[A-ZĄĆĘŁŃÓŚŹŻ„"]/.test(sentence)).length / sentences.length : 0;
  const stance = /(uważam|moim zdaniem|sądzę|twierdzę|stanowisko)/.test(lower);
  const readings = ["antygon", "kreon", "sofokl"].filter((stem) => lower.includes(stem)).length;
  const other = /(lalk|wesel|dziad|pan tadeusz|zbrodni|przedwiośni|ferdydurk|inny tekst|kontekst)/.test(lower);
  // CKE's length rule: below the minimum only the topic and the language are marked; everything else gets nothing.
  const short = count < TASK.minimum;
  const tooShort = "Praca za krótka — poniżej minimum słów.";
  return [
    { name: "Realizacja tematu", max: 4, points: short ? (stance ? 1 : 0) : (stance ? 2 : 0) + 2, note: short ? "Praca za krótka, by w pełni rozwinąć temat." : stance ? "Stanowisko jest sformułowane." : "Brakuje wyraźnego stanowiska (np. „Uważam, że…”)." },
    { name: "Kompetencje literackie i kulturowe", max: 4, points: short ? 0 : Math.min(4, readings + (other ? 2 : 0)), note: short ? tooShort : other ? "Odwołania do „Antygony” i innego tekstu." : "Brakuje odwołania do drugiej lektury lub kontekstu." },
    { name: "Kompozycja", max: 2, points: short ? 0 : paragraphs >= 4 ? 2 : paragraphs >= 2 ? 1 : 0, note: short ? tooShort : paragraphs >= 4 ? "Wstęp, rozwinięcie i zakończenie w akapitach." : "Podziel tekst na akapity: wstęp, argumenty, zakończenie." },
    { name: "Język i styl", max: 3, points: short ? Math.min(1, average >= 8 && average <= 28 ? 1 : 0) : average >= 8 && average <= 28 ? 3 : average ? 1 : 0, note: average > 28 ? "Zdania są bardzo długie — rozbij je." : "Zdania mają czytelną długość." },
    { name: "Ortografia i interpunkcja", max: 2, points: short ? 0 : tidy >= 0.9 ? 2 : tidy >= 0.6 ? 1 : 0, note: short ? tooShort : tidy >= 0.9 ? "Zdania zaczynają się wielką literą i kończą kropką." : "Sprawdź wielkie litery i znaki na końcu zdań." },
  ];
}

export function EssayView() {
  const { state } = useStudy();
  const [text, setText] = useState(() => {
    try {
      return window.localStorage.getItem(DRAFT_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [marks, setMarks] = useState<Mark[] | null>(null);
  const count = words(text);
  const free = state.plan === "free";

  // The draft saves as it is written, a moment after the last key.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(DRAFT_KEY, text);
      } catch {
        // Blocked storage: the draft lives in the page for this visit.
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [text]);

  const total = marks?.reduce((sum, mark) => sum + mark.points, 0) ?? 0;
  const max = marks?.reduce((sum, mark) => sum + mark.max, 0) ?? 0;
  const assessment = marks ? (
    <ul className="flex flex-col divide-y divide-ash rounded-xl border border-ash bg-white">
      {marks.map((mark) => {
        const Icon = mark.points >= mark.max ? Check : mark.points > 0 ? CircleDashed : X;
        return (
          <li key={mark.name} className="flex items-start gap-3 px-4 py-3">
            <Icon className={cn("mt-0.5 size-4 shrink-0", mark.points >= mark.max ? "text-[#16a34a]" : "text-[#b45309]")} strokeWidth={2.25} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-charcoal">{mark.name}</span>
              <span className="block text-sm text-steel">{mark.note}</span>
            </span>
            <span className="shrink-0 text-sm tabular-nums text-charcoal">
              {mark.points} / {mark.max}
            </span>
          </li>
        );
      })}
    </ul>
  ) : null;

  return (
    <PageContent
      title={
        <span className="flex items-center gap-1.5">
          <Link href="/dashboard/subjects/polish" className="text-fog transition-colors hover:text-charcoal">
            Język polski
          </Link>
          <ChevronRight className="size-4 text-silver" aria-hidden />
          Wypracowanie
        </span>
      }
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-5">
        <section className="rounded-cards border border-ash bg-white p-5">
          <div className="flex items-center gap-2">
            <span className="text-xs text-fog">Matura · wypracowanie · min. {TASK.minimum} słów</span>
          </div>
          <p className="mt-3 text-pretty text-[15px] leading-7 text-charcoal">{TASK.prompt}</p>
        </section>

        <section>
          <label htmlFor="essay" className="sr-only">
            Twoje wypracowanie
          </label>
          <textarea
            id="essay"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setMarks(null);
            }}
            placeholder="Zacznij od wstępu i swojego stanowiska…"
            className="min-h-[28rem] w-full resize-y rounded-cards border border-ash bg-white px-5 py-4 text-[16px] leading-8 text-charcoal outline-none transition-[border-color,box-shadow] placeholder:text-silver focus-visible:border-steel focus-visible:ring-1 focus-visible:ring-steel"
          />
          {count > 0 && count < TASK.minimum ? (
            <p className="mt-2 rounded-lg border border-[#f59e0b]/30 bg-[#fffbeb] px-3 py-2 text-sm text-[#92400e] [html[data-dashboard-theme=dark]_&]:bg-[#f59e0b]/10 [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]">
              Za krótko: {count} z {TASK.minimum} słów. Na maturze praca poniżej minimum traci punkty.
            </p>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm tabular-nums text-steel">
              <span className={cn("font-medium", count >= TASK.minimum ? "text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]" : "text-charcoal")}>{count}</span> / min. {TASK.minimum} słów · zapisano w tej przeglądarce
            </p>
            <Button disabled={!count} onClick={() => setMarks(markEssay(text))}>
              Oddaj do oceny
            </Button>
          </div>
        </section>

        {marks ? (
          <section aria-labelledby="essay-marks" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <h2 id="essay-marks" className="text-base font-semibold text-charcoal">
                Ocena
              </h2>
              {free ? null : (
                <span className="flex items-center gap-2 text-sm tabular-nums text-steel">
                  <Badge tone="violet">Ocena AI</Badge>
                  {total} / {max} pkt
                </span>
              )}
            </div>
            {free ? <AiTeaser label="Ocena Korepetytora" className="rounded-xl">{assessment}</AiTeaser> : assessment}
            <p className="text-xs text-fog">Ocena orientacyjna według kryteriów CKE. Ostateczną ocenę wystawia egzaminator.</p>
          </section>
        ) : null}
      </div>
    </PageContent>
  );
}
