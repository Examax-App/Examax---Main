"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { History, ListFilter } from "lucide-react";
import { MiniTrend } from "@/components/dashboard/charts";
import { RecentWork, useStudy } from "@/components/dashboard/pieces";
import { Card, EmptyState, FilterMenu, GhostCard, ListFooter, PageContent, SearchField } from "@/components/dashboard/ui";
import { useServerActivity } from "@/lib/dashboard/activity";
import { sessionLog, windowStart } from "@/lib/dashboard/engine";
import { loadMoreHistory, useHistoryPaging } from "@/lib/dashboard/history";
import type { ActivityEvent } from "@/lib/dashboard/types";
import { cn } from "@/lib/cn";

/*
 * Ostatnia praca — every practice, simulation and roadmap change, newest
 * first (fullPlatform.md §10, "Recent Work"), on dub's Events page
 * (screenshot 05): the toolbar, then dub's three event cards — each the
 * last 30 days of one kind with its trend, and pressed it narrows the list
 * to that kind, as dub's Clicks / Leads / Sales do — then the customer
 * activity timeline (screenshot 06) with its pager.
 */

/** The three cards, in dub's Clicks / Leads / Sales order. */
const CARDS = [
  { key: "practice", label: "Treningi" },
  { key: "simulation", label: "Symulacje" },
  { key: "roadmap", label: "Zmiany w roadmapie" },
] as const;

const KINDS: Record<string, ActivityEvent["kind"][]> = {
  practice: ["practice_started", "practice_completed"],
  simulation: ["simulation_completed", "simulation_ended"],
  roadmap: ["topic_status", "roadmap_change"],
  other: ["profile", "routine_run", "memory"],
};

const FILTERS = [
  {
    label: "Rodzaj",
    options: [
      { value: "practice", label: "Treningi" },
      { value: "simulation", label: "Symulacje" },
      { value: "roadmap", label: "Zmiany w roadmapie" },
      { value: "other", label: "Pozostałe" },
    ],
  },
];

const PAGE = 20;

/**
 * The end of the list (H1): while the server holds older sessions, reaching it reads the next page of them
 * (lib/dashboard/history.ts). Nothing is drawn; the list and its count simply grow.
 */
export function OlderSessions() {
  const { next, loading } = useHistoryPaging();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || !next || loading) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void loadMoreHistory();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [next, loading]);
  return next ? <div ref={ref} aria-hidden className="h-px" /> : null;
}

export function RecentView() {
  const { state, profile } = useStudy();
  const [filters, setFilters] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);

  const kinds = useMemo(() => filters.flatMap((key) => KINDS[key.split(":")[1]] ?? []), [filters]);
  // The whole history a page at a time from the server; this browser's own list without it.
  const server = useServerActivity({ profileId: profile.id, kinds, search: query, page, pageSize: PAGE });
  const events = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return state.activity.filter((event) => event.profileId === profile.id && (!kinds.length || kinds.includes(event.kind)) && (!needle || event.title.toLowerCase().includes(needle)));
  }, [state.activity, profile.id, kinds, query]);
  const total = server?.total ?? events.length;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const at = server?.page ?? page;

  // Ten three-day steps over the last 30 days, per card: daily points are mostly zeros and read as spikes.
  const cards = useMemo(() => {
    const since = windowStart(30);
    const mine = state.activity.filter((event) => event.profileId === profile.id && new Date(event.at).getTime() >= since);
    // Trainings and sittings from the answers' own source: the list below holds only the pages read so far.
    const finished = sessionLog(state, profile.id).filter((session) => new Date(session.finishedAt).getTime() >= since);
    // A training counts once it is finished, as on Aktywność: the list still shows the one in progress.
    return CARDS.map((card) => {
      const own = card.key === "roadmap" ? mine.filter((event) => KINDS.roadmap.includes(event.kind)).map((event) => event.at) : finished.filter((session) => session.kind === card.key).map((session) => session.finishedAt);
      const trend = Array.from({ length: 10 }, () => 0);
      for (const at of own) trend[Math.min(9, Math.floor((new Date(at).getTime() - since) / (3 * 86_400_000)))]++;
      return { ...card, count: own.length, trend };
    });
  }, [state, profile.id]);
  const pressed = filters.length === 1 ? filters[0].split(":")[1] : null;
  const shown = server?.events ?? events.slice(page * PAGE, page * PAGE + PAGE);

  return (
    <PageContent title="Ostatnia praca" info="Twoje treningi, symulacje i zmiany w roadmapie, od najnowszych." wide>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <FilterMenu
          icon={ListFilter}
          groups={FILTERS}
          value={filters}
          onChange={(value) => {
            setFilters(value);
            setPage(0);
          }}
        />
        <SearchField
          label="Szukaj w historii"
          placeholder="Szukaj…"
          className="w-full sm:w-72"
          value={query}
          onChange={(value) => {
            setQuery(value);
            setPage(0);
          }}
        />
      </div>
      {/* No activity yet: the tiles would only count zeros, so the empty state stands alone. */}
      {cards.some((card) => card.count > 0) ? (
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {cards.map((card) => {
          const on = pressed === card.key;
          return (
            <button
              key={card.key}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setFilters(on ? [] : [`Rodzaj:${card.key}`]);
                setPage(0);
              }}
              className={cn(
                "flex items-end justify-between gap-4 rounded-cards border bg-white px-5 py-4 text-left outline-none transition-[border-color,box-shadow] focus-visible:ring-2 focus-visible:ring-black/50",
                on ? "border-graphite ring-1 ring-graphite" : "border-ash hover:border-smoke",
              )}
            >
              <span className="min-w-0">
                <span className="block truncate text-sm text-steel">{card.label} · 30 dni</span>
                <span className="mt-2 block text-2xl font-medium tabular-nums text-charcoal">{card.count}</span>
              </span>
              <MiniTrend values={card.trend} color="#16a34a" className="h-10 min-w-0 max-w-32 flex-1" />
            </button>
          );
        })}
      </div>
      ) : null}

      {total ? (
        <Card className="mt-4 overflow-hidden">
          <div className="px-4 py-3">
            <RecentWork events={shown} />
          </div>
          {shown.length ? <ListFooter summary={<>Wyświetlasz {at * PAGE + 1}–{at * PAGE + shown.length} z <span className="font-semibold">{total}</span></>} page={at} pages={pages} busy={server?.loading} onPage={setPage} /> : null}
          {!server && page === pages - 1 ? <OlderSessions /> : null}
        </Card>
      ) : (
        <EmptyState className="mt-4" title={query || filters.length ? "Nic nie pasuje do filtrów" : "Brak historii"} description={query || filters.length ? "Zmień filtry albo wyszukiwaną frazę." : "Gdy rozwiążesz pierwszy trening albo symulację, pojawią się tutaj."} card={() => <GhostCard icon={History} />} />
      )}
    </PageContent>
  );
}
