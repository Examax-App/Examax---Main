"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { ChevronDown, ChevronRight, Compass, GraduationCap, ListChecks, ListFilter, Lock } from "lucide-react";
import { pluralWord, tasks } from "@/lib/dashboard/content";
import { Popover } from "@/components/dashboard/Floating";
import { useDiscoverParams } from "@/components/dashboard/DiscoverFilters";
import { useStudy } from "@/components/dashboard/pieces";
import { CatalogMarkView, TrainingCard, TrainingPreview, type Fact, type Preview } from "@/components/dashboard/TrainingCards";
import { Button, EmptyState, GhostCard, ListFooter, MenuRow, PageContent, SearchField, buttonClass } from "@/components/dashboard/ui";
import { SORT_LABEL, catalogFor, filterCatalog, inExam, levelSummary, rankCatalog, sortCatalog, type CatalogItem, type CatalogSort } from "@/lib/dashboard/catalog";
import { MODE_LABEL, practiceLimit } from "@/lib/dashboard/engine";
import { CATEGORIES } from "@/lib/dashboard/library";
import type { DashboardState } from "@/lib/dashboard/types";
import { cn } from "@/lib/cn";

/*
 * Odkrywaj — Trening's marketplace, after dub's program list
 * (screenshot: Design/platform/dashboardScreens/roadmapExplore/categories.png):
 *
 *   Header    the marketplace mark, linking home to Rozpocznij trening, a
 *             chevron, and the one category picked (or "Odkrywaj").
 *   Toolbar   the filter count with "Wyczyść" beside it (only while
 *             something is filtered), "Sortuj: Polecane ▾", and the search
 *             on the right.
 *   Grid      dub's program cards, three across: each training's own mark,
 *             a "Inny poziom" badge when it sits outside the student's
 *             exam, the name, two lines, and its size and level.
 *   Pager     "Wyświetlasz 1–12 z 31 treningów" with Poprzednia / Następna,
 *             pinned to the foot of the sheet.
 *
 * The filters themselves are in the sidebar (DiscoverFilters), which takes
 * Trening's place while this page is open. The list is lib/dashboard/
 * catalog.ts. A card opens the shared preview; nothing starts on one click.
 */

const PAGE_SIZE = 12;

function levelFact(item: CatalogItem): Fact {
  return { label: "Poziom", icon: GraduationCap, value: levelSummary(item.levels) };
}

export function factsOf(item: CatalogItem, state: DashboardState): Fact[] {
  return [{ label: "Zestaw", icon: ListChecks, value: `${tasks(Math.min(item.count, practiceLimit(state)))} · ${MODE_LABEL[item.mode]}` }, levelFact(item)];
}

export function DiscoverView() {
  const { state, profile } = useStudy();
  const { filters, sort, page, update, active, clear } = useDiscoverParams();
  const [picked, setPicked] = useState<(Preview & { outside: boolean }) | null>(null);

  // The search box answers at once from its own text; the address follows a moment later (router.replace is async, so a
  // field bound to it alone could drop a fast typist's characters). A cleared or changed address resets the text.
  const [query, setQuery] = useState(filters.query);
  const [seenQuery, setSeenQuery] = useState(filters.query);
  if (filters.query !== seenQuery) {
    setSeenQuery(filters.query);
    if (filters.query !== query.trim() && filters.query !== query) setQuery(filters.query);
  }
  const typed = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(typed.current), []);
  const search = (next: string) => {
    setQuery(next);
    window.clearTimeout(typed.current);
    typed.current = window.setTimeout(() => update({ q: next }), 250);
  };
  const searching = { ...filters, query };
  const results = rankCatalog(sortCatalog(filterCatalog(catalogFor(profile), searching), sort, profile), query);
  const pages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const shown = results.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  const single = filters.categories.length === 1 ? CATEGORIES.find((category) => category.id === filters.categories[0]) : undefined;
  const filtered = active > 0 || query.trim().length > 0;

  return (
    <PageContent
      wide
      title={
        <span className="flex min-w-0 items-center gap-2">
          <Link
            href="/dashboard/training"
            aria-label="Rozpocznij trening"
            className="grid size-8 shrink-0 place-items-center rounded-lg bg-paper-mist text-steel outline-none transition-colors hover:bg-ash hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50"
          >
            <Compass className="size-4" strokeWidth={1.75} aria-hidden />
          </Link>
          <ChevronRight className="size-4 shrink-0 text-silver" strokeWidth={2} aria-hidden />
          <span className="truncate">{single?.label ?? "Odkrywaj"}</span>
        </span>
      }
    >
      <div className="@container flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {active ? <FilterCount count={active} onClear={clear} /> : null}
            <SortMenu value={sort} onChange={(next) => update({ sort: next === "recommended" ? null : next })} />
          </div>
          <SearchField label="Szukaj treningów" placeholder="Szukaj…" className="w-full sm:w-[19rem]" value={query} onChange={search} />
        </div>

        {results.length ? (
          <div>
            <ul className="grid min-h-[300px] content-start gap-4 @xl:grid-cols-2 @4xl:grid-cols-3 lg:gap-6">
              {shown.map((item) => {
                const outside = !inExam(item, profile);
                return (
                  <li key={item.id}>
                    <TrainingCard
                      title={item.title}
                      description={item.description}
                      mark={<CatalogMarkView mark={item.mark} />}
                      badge={outside ? <LevelBadge /> : null}
                      facts={factsOf(item, state)}
                      onOpen={() => setPicked({ title: item.title, description: item.description, spec: item, mark: <CatalogMarkView mark={item.mark} size="md" />, outside })}
                    />
                  </li>
                );
              })}
            </ul>
            <div className="sticky bottom-0 z-10 mt-4 bg-white">
              <ListFooter
                summary={
                  <>
                    Wyświetlasz{" "}
                    <span className="font-semibold">
                      {current * PAGE_SIZE + 1}–{current * PAGE_SIZE + shown.length}
                    </span>{" "}
                    z <span className="font-semibold">{results.length}</span> {pluralWord(results.length, "treningu", "treningów", "treningów")}
                  </>
                }
                page={current}
                pages={pages}
                onPage={(next) => update({ strona: next ? String(next + 1) : null })}
              />
            </div>
          </div>
        ) : (
          <EmptyState
            title="Brak treningów"
            description={filtered ? "Żaden trening nie pasuje do tych filtrów ani wyszukiwania." : "Tu pojawią się gotowe treningi dla Twoich przedmiotów."}
            card={() => <GhostCard icon={Compass} />}
            actions={
              filtered ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    window.clearTimeout(typed.current);
                    setQuery("");
                    update({ kategoria: null, poziom: null, tryb: null, q: null });
                  }}
                >
                  Wyczyść filtry
                </Button>
              ) : null
            }
          />
        )}
      </div>

      <TrainingPreview picked={picked} onClose={() => setPicked(null)} note={picked?.outside ? "Ten trening jest z innego poziomu niż Twój egzamin. Zadania przyjdą ze wszystkich jego tematów." : undefined} />
    </PageContent>
  );
}

/** dub's "Not eligible" badge, for a training from another exam level than the student's. */
function LevelBadge() {
  return (
    <span className="flex shrink-0 items-center gap-1 rounded-md bg-paper-mist px-1.5 py-0.5 text-xs font-medium text-steel">
      <Lock className="size-3" strokeWidth={2} aria-hidden />
      Inny poziom
    </span>
  );
}

/** dub's filter control: the filter mark with how many are on, then "Wyczyść", in one bordered pair. */
function FilterCount({ count, onClear }: { count: number; onClear: () => void }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.2, ease: [0.25, 0.1, 0.25, 1] }}
      className="flex h-10 shrink-0 items-stretch overflow-hidden rounded-lg border border-ash bg-white"
    >
      <span className="flex items-center gap-2 px-3" aria-label={`Filtry: ${count}`}>
        <ListFilter className="size-4 text-charcoal" strokeWidth={1.75} aria-hidden />
        <span className="grid size-4 place-items-center rounded-full bg-charcoal text-[11px] font-medium leading-none text-white">{count}</span>
      </span>
      <button type="button" onClick={onClear} className="border-l border-ash px-4 text-sm font-medium text-steel outline-none transition-colors hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/50">
        Wyczyść
      </button>
    </motion.div>
  );
}

/** dub's "Sort by Most popular ▾". */
function SortMenu({ value, onChange }: { value: CatalogSort; onChange: (value: CatalogSort) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label="Sortowanie"
      className="w-56 p-1"
      trigger={(props) => (
        <button type="button" {...props} className={buttonClass("secondary", "toolbar")}>
          <span className="text-charcoal">
            Sortuj: <strong className="font-semibold">{SORT_LABEL[value]}</strong>
          </span>
          <ChevronDown className={cn("size-4 text-fog transition-transform duration-150", open && "rotate-180")} strokeWidth={1.75} aria-hidden />
        </button>
      )}
    >
      <div role="menu" aria-label="Sortowanie">
        {(Object.keys(SORT_LABEL) as CatalogSort[]).map((sort) => (
          <MenuRow
            key={sort}
            option={{ value: sort, label: SORT_LABEL[sort] }}
            selected={sort === value}
            onPick={() => {
              onChange(sort);
              setOpen(false);
            }}
          />
        ))}
      </div>
    </Popover>
  );
}
