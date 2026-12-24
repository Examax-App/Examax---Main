"use client";

import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useReducedMotion } from "motion/react";
import { Plus } from "lucide-react";
import { practiceName, useStudy } from "@/components/dashboard/pieces";
import { tasks } from "@/lib/dashboard/content";
import { FactList, SubjectIcon, TrainingCard, TrainingPreview, factsFor, fits, iconFor, type Fact, type Preview } from "@/components/dashboard/TrainingCards";
import { Button, PageContent } from "@/components/dashboard/ui";
import { useTrainingBuilder } from "@/components/dashboard/TrainingBuilder";
import { ART_TINT, TrainingArt } from "@/components/dashboard/views/TrainingLibraryArt";
import { FEATURED, LIBRARY, categoriesFor, type FeaturedTraining } from "@/lib/dashboard/library";
import type { DashboardState } from "@/lib/dashboard/types";
import { cn } from "@/lib/cn";

/*
 * Trening's front page, "Rozpocznij trening": dub's program marketplace home
 * (partners.dub.co/marketplace; Design/platform/dashboardScreens/
 * roadmapExplore/marketPlace.png for the page, categories.png for the
 * cards). "Nowy trening" in the header opens the builder. Three bands, top
 * to bottom:
 *
 *   Featured     dub's featured-program carousel: a wide tinted card with
 *                the subject's icon, the title, two lines and two labelled
 *                facts on the left, the slide's picture on the right
 *                (TrainingLibraryArt.tsx; on top, under 672px), the dots
 *                under it.
 *   Kategorie    dub's ten category boxes: icon over name in a hairline
 *                box. A box opens the marketplace (Odkrywaj,
 *                DiscoverView) on that category; "Zobacz wszystkie" opens
 *                it whole.
 *   Treningi     dub's program cards (categories.png): the subject's icon,
 *                the name, two lines and two labelled facts.
 *
 * Everything is listed in lib/dashboard/library.ts; the card, facts and
 * preview are shared with the marketplace (components/dashboard/
 * TrainingCards.tsx). A slide or a card opens a short preview; nothing
 * starts until "Rozpocznij".
 */

const AUTOPLAY_MS = 7000;

export function TrainingLibraryView() {
  const openBuilder = useTrainingBuilder();
  const { state, profile, log } = useStudy();
  const router = useDashboardRouter();
  const [picked, setPicked] = useState<Preview | null>(null);

  // The hero follows the student: the diagnostic only before there are answers; then a practice left open leads ("Dokończ: …"), and nothing in the hero repeats below.
  const open = state.practices.filter((practice) => practice.profileId === profile.id && practice.status === "in_progress" && Object.keys(practice.answers).length > 0).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  const resume: FeaturedTraining | null = open
    ? { id: `resume-${open.id}`, title: `Dokończ: ${practiceName(open)}`, description: `${Object.keys(open.answers).length} z ${tasks(open.questionIds.length)}`, art: ({ math: "functions", polish: "poetry", english: "conditionals" } as const)[open.subject], subject: open.subject, mode: open.mode, count: open.questionIds.length }
    : null;
  const featured = [...(resume ? [resume] : []), ...FEATURED.filter((item) => fits(item, profile) && !(item.kind === "diagnostic" && log.length > 0))];
  const heroIds = new Set(featured.map((item) => item.id));
  const items = LIBRARY.filter((item) => fits(item, profile) && !heroIds.has(item.id));

  return (
    <PageContent
      title="Rozpocznij trening"
      wide
      controls={
        <Button icon={Plus} onClick={() => openBuilder()}>
          Nowy trening
        </Button>
      }
    >
      <div className="@container flex flex-col gap-10">
        {featured.length ? <Featured items={featured} state={state} onOpen={(item) => (open && item.id === resume?.id ? router.push(`/dashboard/training/session/${open.id}`) : setPicked({ title: item.title, description: item.description, spec: item, mark: <SubjectIcon spec={item} size="md" /> }))} /> : null}

        <section aria-labelledby="library-categories" className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <h2 id="library-categories" className="text-[18px] font-semibold text-charcoal">
              Kategorie
            </h2>
            <Link href="/dashboard/training/discover" className="rounded-md text-sm font-medium text-charcoal outline-none transition-colors hover:text-fog focus-visible:ring-2 focus-visible:ring-black/50">
              Zobacz wszystkie
            </Link>
          </div>
          <ul className="grid grid-cols-2 gap-2 @xl:grid-cols-5">
            {categoriesFor(profile.subjects).map(({ id, label, icon: Icon }) => (
              <li key={id}>
                <Link
                  href={`/dashboard/training/discover?kategoria=${id}`}
                  className="flex w-full flex-col gap-2 rounded-xl border border-ash bg-white p-3 outline-none transition-colors hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-black/50 focus-visible:ring-offset-2"
                >
                  <Icon className="size-[18px] shrink-0 text-steel" strokeWidth={1.75} aria-hidden />
                  <span className="truncate text-sm font-semibold text-charcoal">{label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {items.length ? (
          <section aria-labelledby="library-trainings" className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-4">
              <h2 id="library-trainings" className="text-[18px] font-semibold text-charcoal">
                Treningi
              </h2>
              <Link href="/dashboard/training/discover" className="rounded-md text-sm font-medium text-charcoal outline-none transition-colors hover:text-fog focus-visible:ring-2 focus-visible:ring-black/50">
                Zobacz wszystkie
              </Link>
            </div>
            <ul className="grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-3 lg:gap-6">
              {items.map((item) => (
                <li key={item.id}>
                  <TrainingCard title={item.title} description={item.description} mark={<SubjectIcon spec={item} />} facts={factsFor(item, state)} onOpen={() => setPicked({ title: item.title, description: item.description, spec: item, mark: <SubjectIcon spec={item} size="md" /> })} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>

      <TrainingPreview picked={picked} onClose={() => setPicked(null)} />
    </PageContent>
  );
}

/* ── Featured ────────────────────────────────────────────────────────────── */

/**
 * dub's featured carousel: one wide card at a time, moving on by itself
 * every few seconds (held while pointed at or focused, and never with
 * reduced motion), swiped on touch, and the dots under it — the current one
 * drawn long.
 */
export function Featured({ items, state, onOpen }: { items: FeaturedTraining[]; state: DashboardState; onOpen: (item: FeaturedTraining) => void }) {
  const reduce = useReducedMotion();
  const scroller = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [held, setHeld] = useState(false);

  const goTo = useCallback(
    (next: number) => {
      const node = scroller.current;
      if (node) node.scrollTo({ left: next * node.clientWidth, behavior: reduce ? "auto" : "smooth" });
    },
    [reduce],
  );

  useEffect(() => {
    if (held || reduce || items.length < 2) return;
    const timer = window.setTimeout(() => goTo((index + 1) % items.length), AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [index, held, reduce, items.length, goTo]);

  return (
    <section aria-roledescription="karuzela" aria-label="Polecane treningi" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <div
        ref={scroller}
        onScroll={(event) => {
          const node = event.currentTarget;
          setIndex(Math.round(node.scrollLeft / Math.max(1, node.clientWidth)));
        }}
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-2xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item, position) => (
          <div key={item.id} role="group" aria-roledescription="slajd" aria-label={`${position + 1} z ${items.length}`} inert={position !== index} className="@container w-full shrink-0 snap-start">
            <FeatureCard item={item} facts={factsFor(item, state, true)} onOpen={() => onOpen(item)} />
          </div>
        ))}
      </div>

      {items.length > 1 ? (
        <div className="mt-2 flex justify-center gap-1">
          {items.map((item, position) => (
            <button key={item.id} type="button" onClick={() => goTo(position)} aria-label={`Pokaż slajd ${position + 1}`} aria-current={position === index} className="group grid h-[18px] place-items-center rounded-full px-1 outline-none focus-visible:ring-2 focus-visible:ring-black/50">
              <span className={cn("block h-1.5 rounded-full transition-[width,background-color] duration-300 ease-out", position === index ? "w-6 bg-pebble" : "w-1.5 bg-smoke group-hover:bg-pebble")} />
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** dub's featured program card: the text on the slide's tint, the picture filling the right 55%. */
function FeatureCard({ item, facts, onOpen }: { item: FeaturedTraining; facts: Fact[]; onOpen: () => void }) {
  return (
    <article
      className="group relative flex h-full flex-col-reverse gap-4 overflow-hidden rounded-2xl border border-paper-mist bg-(--tint) p-2 @2xl:min-h-[340px] @2xl:flex-row [html[data-dashboard-theme=dark]_&]:bg-(--tint-dark)"
      style={{ "--tint": ART_TINT[item.art].light, "--tint-dark": ART_TINT[item.art].dark } as React.CSSProperties}
    >
      <button type="button" onClick={onOpen} aria-haspopup="dialog" aria-label={`Podgląd: ${item.title}`} className="absolute inset-0 z-10 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/50" />

      <div className="pointer-events-none relative z-20 flex min-w-0 flex-1 flex-col p-4 @md:p-6">
        <span className="-mt-14 self-start rounded-[17px] border-4 border-(--tint) @2xl:mt-0 @2xl:border-0 [html[data-dashboard-theme=dark]_&]:border-(--tint-dark)">
          <SubjectIcon spec={item} />
        </span>
        <div className="flex flex-col pt-4 @2xl:mt-auto @2xl:pt-10">
          <h3 className="text-balance text-2xl font-semibold text-charcoal">{item.title}</h3>
          <p className="mt-1 line-clamp-2 max-w-sm text-sm text-steel">{item.description}</p>
          <FactList facts={facts} className="mt-5" />
        </div>
      </div>

      <div className="pointer-events-none relative z-10 h-44 w-full shrink-0 overflow-hidden rounded-xl @2xl:h-auto @2xl:w-[55%] @2xl:self-stretch">
        <TrainingArt art={item.art} icon={iconFor(item).icon} />
      </div>
    </article>
  );
}
