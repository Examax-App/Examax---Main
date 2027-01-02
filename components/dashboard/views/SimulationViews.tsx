"use client";

import { useStartPress } from "@/components/dashboard/useStarting";
import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { useOffline } from "@/lib/dashboard/connection";
import { NeedsConnection } from "@/components/dashboard/OfflineBanner";
import { DataErrorLine, PIECE, SKELETON_BAR, SectionSkeleton } from "@/components/dashboard/DashboardSkeleton";
import { dataSource } from "@/lib/dashboard/data/source";
import { preloadData, useData, type DataState } from "@/lib/dashboard/data/useData";
import { useSimulationUsage } from "@/lib/dashboard/data/simulationUsage";
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import NumberFlow, { NumberFlowGroup } from "@number-flow/react";
import { ChevronRight, Lock, LogOut, PencilRuler, Play, Ticket, Timer } from "lucide-react";
import { Badge, LockedPanel, StatFigure, StatStrip, StatTabs, UpgradeLink } from "@/components/dashboard/kit";
import { WashPanel, useStartPractice, useStudy, washOf } from "@/components/dashboard/pieces";
import { ExamMark, PANE, PaperCard, PaperFacts, PaperName, PaperThumb, PaperTiles, PaperBadge, SIM_TINT, nextPaper, STATUS, cleared, formatSpent, paperPoints, spentMs, standingOf, type Sitting } from "@/components/dashboard/simulation/shared";
import { LineChart } from "@/components/dashboard/simulation/Report";
import { Button, ButtonLink, Card, EmptyState, GhostCard, ListFooter, PageContent, ToggleGroup } from "@/components/dashboard/ui";
import { Sheet } from "@/components/ui/Sheet";
import { SUBJECT_IDS } from "@/lib/dashboard/curriculum";
import { formatClock, formatDate, formatDateLong, formatMinutes, handedInSittings, satPapers, simulationsLeft } from "@/lib/dashboard/engine";
import { PAPER_BY_ID, paperName, paperQuestionIds, paperTaskCount, passMark, trainingOnly, type Paper } from "@/lib/dashboard/papers";
import { PLAN_LIMITS } from "@/lib/dashboard/plans";
import { OPEN_SIMULATION, startSimulation } from "@/lib/dashboard/store";
import { handInExpiredSittings } from "@/lib/dashboard/data/source";
import type { DashboardState, SimulationAttempt } from "@/lib/dashboard/types";
import type { PaperDTO, SimulationUsageDTO } from "@/lib/dashboard/data/contract";
import { cn } from "@/lib/cn";
import { ofTasks, tasks as taskCount } from "@/lib/dashboard/content";
import { BANK_MODE } from "@/lib/dashboard/bankMode";
import { restoreRunningSitting } from "@/lib/dashboard/data/source";
import { isRunning } from "@/lib/dashboard/papers";

/*
 * Symulacje — official exam conditions, separate from practice
 * (fullPlatform.md §48–55), laid out after dub's bounties and their claim sheet:
 *
 *   Symulacje   under the section's heading (the Start greeting's frosted
 *               card, in lavender, with the next paper on its glass),
 *               dub's bounties page: the two tab cards ("Active / Expired"
 *               → to sit / sat) over the grid of bounty cards — one per
 *               paper, its picture the exam's mark beside the subject's
 *               chip, its progress row the best result. The exam is
 *               switched in the header.
 *   A paper     opens dub's claim sheet from the right: the paper, the
 *               best result, the rules of the sitting where dub lists the
 *               submission requirements, the sittings so far as its
 *               submissions table, and the way in at the foot; then
 *               3·2·1 over frosted glass.
 *   The sitting components/dashboard/simulation/Sitting.tsx.
 *   Raport      components/dashboard/simulation/Report.tsx.
 *   Historia    every sitting side by side (Pro and Max; lib/pricing.ts).
 *
 * PLACEHOLDER: papers are assembled from the dashboard's sample questions
 * (lib/dashboard/papers.ts) and say so; the platform will serve CKE's own.
 */

/** The plan's "Arkusze": the bank's count when it is the source (`simulation_usage`, the server wins), else the local sittings. */
type Allowance = { left: number | null; limit: number | null; per: "total" | "month" };

function allowanceOf(state: DashboardState, usage: SimulationUsageDTO | null | undefined): Allowance {
  if (usage) return { left: usage.limit === null ? null : Math.max(0, usage.limit - usage.used), limit: usage.limit, per: usage.per };
  const limits = PLAN_LIMITS[state.plan];
  return { left: simulationsLeft(state), limit: limits.simulations, per: limits.simulationsPer };
}

/** The plan's allowance, as the sheet's last rule. */
function allowance({ left, limit, per }: Allowance) {
  if (left === null) return "Bez limitu w planie Max.";
  if (per === "total") return left ? "To Twoja próbna symulacja w planie Free." : "Próbna symulacja jest już wykorzystana.";
  return left ? `Po starcie zostanie ${left - 1} z ${limit} arkuszy w tym miesiącu.` : `Wszystkie ${limit} arkusze w tym miesiącu są wykorzystane.`;
}



/** "Brudnopis, notatki, karta wzorów CKE i kalkulator prosty." — what the paper lets the student use. */
function toolsLine(paper: Paper) {
  const tools = ["brudnopis", "notatki", ...(paper.formulaSheet ? ["karta wzorów CKE"] : []), ...(paper.calculator ? ["kalkulator prosty"] : [])];
  const line = tools.length > 1 ? `${tools.slice(0, -1).join(", ")} i ${tools[tools.length - 1]}` : tools[0];
  return `${line.charAt(0).toUpperCase()}${line.slice(1)}.`;
}

/* ── Symulacje ───────────────────────────────────────────────────────────── */

type Tab = "open" | "done";

/** One exam's papers. The Matura's read is both levels (PP and PR). */
const readPapers = (exam: Paper["exam"]) => dataSource.getPapers({ exam, level: exam === "matura" ? "extended" : undefined });

export function SimulationsView({ paperId }: { paperId?: string }) {
  const router = useDashboardRouter();
  const { state, profile } = useStudy();
  // A linked paper (`?paper=`, an old start link, a subject page): a bank paper is only known once the list has loaded
  // (registerBankPapers), so its exam comes from the slug and the dialog opens when the rows arrive (the effect below).
  const linked = paperId ? (PAPER_BY_ID[paperId] ?? null) : null;
  const linkedExam: Paper["exam"] | null = linked?.exam ?? (paperId?.startsWith("e8-") ? "e8" : paperId?.startsWith("matura-") ? "matura" : null);
  const [exam, setExam] = useState<Paper["exam"]>(linkedExam ?? (profile.exam === "e8" ? "e8" : "matura"));
  const [tab, setTab] = useState<Tab>("open");
  const [picked, setPicked] = useState<Paper | null>(linked);
  const [open, setOpen] = useState(!!linked);
  const [linkPending, setLinkPending] = useState(!!paperId && !linked);

  const attempts = useMemo(() => state.simulations.filter((attempt) => attempt.profileId === profile.id), [state.simulations, profile.id]);
  // Running means started: a paper still sealed on its cover isn't a sitting yet.
  const running = attempts.find(isRunning);
  // A sitting still open on the bank (another device, a new or cleared browser) comes back here at once (B5).
  useEffect(() => {
    if (!BANK_MODE) return;
    // Its time ran out while away: handed in, and the report opens.
    void restoreRunningSitting()
      .then((restored) => restored?.expired && router.push(`/dashboard/simulations/attempt/${restored.attemptId}/report`))
      .catch(() => undefined);
  }, [router]);

  // The exam's published papers from the data source (`papers`); each is drawn from its local record until the views render PaperDTOs.
  // One read per exam: the Matura's is both levels (PP and PR), so its two segments switch without another read.
  const paperRows = useData(() => readPapers(exam), [exam], "papers");
  // The plan's "Arkusze" as the bank counts them: read again on each visit, shared with the sidebar's usage.
  const usage = useSimulationUsage({ fresh: true });
  const allowed = allowanceOf(state, usage.data);
  // The switcher moves on the click itself; what is below follows in a deferred render, which never blocks the slide (SWITCH).
  const current = useMemo(() => ({ exam, rows: paperRows }), [exam, paperRows]);
  const deferred = useDeferredValue(current);
  // The first read has no earlier content to keep: deferred, it drew the cards' own skeleton for a moment after the section's (D1).
  const below = deferred.rows.initial ? current : deferred;
  // Once this exam's papers are in, the other exam's are read quietly, so the first switch is normally instant.
  const offline = useOffline();
  const ready = paperRows.status === "ready";
  useEffect(() => {
    if (!ready || offline) return;
    const other = exam === "e8" ? "matura" : "e8";
    const timer = window.setTimeout(() => void preloadData(() => readPapers(other), [other], "papers"), 600);
    return () => window.clearTimeout(timer);
  }, [ready, offline, exam]);

  const openPaper = useCallback((paper: Paper) => {
    setPicked(paper);
    setOpen(true);
    window.history.replaceState(null, "", `/dashboard/simulations?paper=${encodeURIComponent(paper.id)}`);
  }, []);
  const close = useCallback(() => {
    setOpen(false);
    window.history.replaceState(null, "", "/dashboard/simulations");
  }, []);

  // "Zezwól" on a simulation the tutor proposed in the panel beside this page.
  useEffect(() => {
    const show = (event: Event) => {
      const slug = (event as CustomEvent<string>).detail;
      const known = () => {
        const paper = PAPER_BY_ID[slug];
        if (!paper) return false;
        setExam(paper.exam);
        openPaper(paper);
        return true;
      };
      if (!known()) void dataSource.getPapers({}).then(known, () => undefined);
    };
    window.addEventListener(OPEN_SIMULATION, show);
    return () => window.removeEventListener(OPEN_SIMULATION, show);
  }, [openPaper]);

  // The linked paper, once the exam's papers are in: its dialog opens; a slug the list doesn't hold leaves the list as it is.
  const [linkMissing, setLinkMissing] = useState(false);
  if (linkPending && paperRows.status === "ready") {
    setLinkPending(false);
    const paper = paperId ? PAPER_BY_ID[paperId] : undefined;
    if (paper && paperRows.data?.some((row) => row.slug === paper.id)) {
      setPicked(paper);
      setOpen(true);
    } else setLinkMissing(true);
  }
  useEffect(() => {
    if (linkMissing) window.history.replaceState(null, "", "/dashboard/simulations");
  }, [linkMissing]);
  // D1: the first read shows the section's loading screen, the same as this segment's loading.tsx, so the route's skeleton never hands over to another shape.
  if (paperRows.initial || usage.status === "loading" || linkPending) return <SectionSkeleton shape="cards" />;
  const begin = (paper: Paper) => {
    if (allowed.left === 0) return;
    const id = startSimulation(paper.id);
    if (id) router.push(`/dashboard/simulations/attempt/${id}`);
  };

  return (
    <PageContent
      title="Symulacje"
      controls={
        <ToggleGroup
          label="Egzamin"
          value={exam}
          onChange={setExam}
          options={[
            { value: "matura", label: "Matura" },
            { value: "e8", label: "Ósmoklasisty" },
          ]}
        />
      }
      wide
    >
      <ExamPapers exam={below.exam} rows={below.rows} attempts={attempts} running={running} left={allowed.left} tab={tab} onTab={setTab} onOpen={openPaper} />

      <PaperSheet
        // As the list has it now: what this browser kept can be from before the paper stopped being a simulation.
        paper={picked && (PAPER_BY_ID[picked.id] ?? picked)}
        open={open}
        attempts={attempts}
        running={running}
        allowed={allowed}
        onClose={close}
        onStart={() => {
          if (!picked) return;
          close();
          // One start (B1, 2026-11-20): the dialog only opens the sealed paper; its cover's "Rozpocznij egzamin" runs the countdown and starts the clock.
          begin(picked);
        }}
      />
    </PageContent>
  );
}

/**
 * The chosen exam's content: the heading's card, the strip and the cards. Memoised, so the switcher's own render never
 * carries it; while the papers load, each part keeps its place and size.
 */
const ExamPapers = memo(function ExamPapers({ exam, rows, attempts, running, left, tab, onTab, onOpen }: { exam: Paper["exam"]; rows: DataState<PaperDTO[]>; attempts: SimulationAttempt[]; running?: SimulationAttempt; left: number | null; tab: Tab; onTab: (tab: Tab) => void; onOpen: (paper: Paper) => void }) {
  const { state, profile } = useStudy();
  const loading = rows.status === "loading";
  // The student's own subjects first, in the curriculum's order; the newest session first; the basic level before the extended.
  const papers = useMemo(() => {
    const year = (paper: Paper) => Number(paper.session.split(" ").pop());
    const rank = (paper: Paper) => [profile.subjects.includes(paper.subject) ? 0 : 1, SUBJECT_IDS.indexOf(paper.subject), paper.level === "extended" ? 1 : 0, -year(paper)];
    // Only a whole exam paper is a simulation; a paper with a task still in review stays training-only. Every subject is
    // listed, and on the Matura both levels (PP and PR, the newest two of each: private.simulation_paper_ids).
    return (rows.data ?? []).filter((row) => row.simulation).map((row) => PAPER_BY_ID[row.slug]).filter((paper): paper is Paper => !!paper && paper.exam === exam).sort((a, b) => {
      const [left, right] = [rank(a), rank(b)];
      const at = left.findIndex((value, index) => value !== right[index]);
      return at < 0 ? 0 : left[at] - right[at];
    });
  }, [rows.data, profile, exam]);
  const sittings = useMemo(() => handedInSittings(state, profile.id, exam), [state, profile.id, exam]);
  const sat = (paper: Paper) => sittings.some((sitting) => sitting.paperId === paper.id);
  // A handed-in paper stays on the open list, marked done, with its result and a way to sit it again.
  const lists: Record<Tab, Paper[]> = { open: papers, done: papers.filter(sat) };
  const shown = lists[tab];

  return (
    <>
      {rows.status === "error" ? <DataErrorLine onRetry={rows.retry} /> : loading || papers.length ? <Desk exam={exam} papers={loading ? null : papers} attempts={attempts} running={running} left={left} onOpen={onOpen} /> : null}

      {rows.status !== "error" ? (
      <div className="mb-4 overflow-hidden rounded-cards border border-ash bg-white">
        <StatTabs
          label="Arkusze"
          columns={2}
          value={tab}
          onChange={onTab}
          tabs={[
            { value: "open" as const, label: "Do rozwiązania", figure: <StatFigure>{loading ? <FigureBar /> : lists.open.length}</StatFigure> },
            // Handed-in sittings for this exam: the same list Historia counts (engine `handedInSittings`).
            { value: "done" as const, label: "Rozwiązane", figure: <StatFigure>{loading ? <FigureBar /> : sittings.length}</StatFigure> },
          ]}
        />
      </div>
      ) : null}

      {rows.status === "error" ? null : loading ? (
        <CardsLoading />
      ) : !papers.length ? (
        <EmptyState title="Brak arkuszy" description={null} card={() => <GhostCard icon={Timer} />} />
      ) : shown.length ? (
        <ul className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((paper) => (
            <li key={paper.id} className="flex">
              <PaperCard paper={paper} attempts={attempts} sittings={sittings} onOpen={() => onOpen(paper)} done={tab === "open" && sat(paper) ? { onRepeat: () => onOpen(paper) } : undefined} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title={tab === "done" ? "Jeszcze żadnego arkusza" : "Wszystko rozwiązane"}
          description={tab === "done" ? "Oddany arkusz trafi tutaj razem z wynikiem i raportem." : "Każdy arkusz z tego egzaminu ma już wynik. Wróć do któregoś, żeby go poprawić."}
          card={() => <GhostCard icon={Timer} />}
          actions={
            <Button variant="secondary" onClick={() => onTab(tab === "done" ? "open" : "done")}>
              {tab === "done" ? "Do rozwiązania" : "Rozwiązane"}
            </Button>
          }
        />
      )}
    </>
  );
});

/** A strip's figure on its way. */
function FigureBar() {
  return <span aria-hidden className={cn(PIECE, "inline-block h-5 w-8 align-middle")} />;
}

/** A part drawn unseen for its exact size, under a loading bar. */
function Sized({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span aria-hidden className="relative block">
      <span className="invisible block">{children}</span>
      <span className={cn(PIECE, "absolute inset-0", className)} />
    </span>
  );
}

/** PaperCard's shape: the tray, the name's two lines, the facts and the foot. */
function CardsLoading() {
  const line = "flex h-5 items-center";
  return (
    <ul aria-busy="true" aria-label="Wczytywanie arkuszy" className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }, (_, index) => (
        <li key={index} aria-hidden className="flex">
          <div className="flex w-full flex-col overflow-hidden rounded-xl border border-ash bg-white">
            <div className="p-3 pb-0">
              <span className={cn(PIECE, "block h-[124px] rounded-lg")} />
            </div>
            <div className="flex flex-col gap-1 px-5 py-4">
              <div>
                <span className={line}><span className={cn(PIECE, "h-3.5 w-2/3")} /></span>
                <span className={line}><span className={cn(PIECE, "h-3.5 w-1/2")} /></span>
              </div>
              <span className={line}><span className={cn(PIECE, "h-3.5 w-3/5")} /></span>
            </div>
            <div className="mt-auto border-t border-ash px-5 py-4">
              <span className={line}><span className={cn(PIECE, "h-3.5 w-2/5")} /></span>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The time of day, ticking every second while `on`. */
function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [on]);
  return now;
}

/**
 * A duration as the invigilator's clock shows it — 3:00:00 — at display
 * size, each figure rolling to its next value (NumberFlow): a second at a
 * time while a sitting runs, or all at once when the paper changes.
 */
function ExamClock({ ms, counting, className }: { ms: number; counting: boolean; className?: string }) {
  // The clock is set once the page is up: it rolls from 0:00:00 to the paper's time.
  const [set, setSet] = useState(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setSet(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);
  const total = set ? Math.max(0, Math.floor(ms / 1000)) : 0;
  const two = { minimumIntegerDigits: 2 } as const;
  const trend = counting ? -1 : 1;
  return (
    <NumberFlowGroup>
      <span role="timer" aria-label={formatClock(ms)} className={cn("flex items-baseline font-satoshi font-medium leading-none tabular-nums [--number-flow-char-height:0.9em]", className)}>
        <NumberFlow value={Math.floor(total / 3600)} trend={trend} aria-hidden />
        <NumberFlow value={Math.floor((total % 3600) / 60)} prefix=":" format={two} digits={{ 1: { max: 5 } }} trend={trend} aria-hidden />
        <NumberFlow value={total % 60} prefix=":" format={two} digits={{ 1: { max: 5 } }} trend={trend} aria-hidden />
      </span>
    </NumberFlowGroup>
  );
}

/**
 * The section's heading, on dub's referral card as the Start greeting
 * sets it, in Symulacja's lavender: the exam it rehearses at display size,
 * one line of what a sitting is, and the facts that
 * matter — the exam's date, the best result, the time spent on papers.
 *
 * On the frost, a pane of glass with the paper to sit next: its tiles, its
 * name, and its official time as the invigilator's clock, with the way in.
 * While a sitting runs the pane is that sitting instead — the clock counts
 * down live over a line filling with the time used, and the button leads
 * back to the paper.
 */
function Desk({ exam, papers, attempts, running, left, onOpen }: { exam: Paper["exam"]; /** Null while they load: the pane keeps its size. */ papers: Paper[] | null; attempts: SimulationAttempt[]; running?: SimulationAttempt; left: number | null; onOpen: (paper: Paper) => void }) {
  const { state, profile } = useStudy();
  const now = useNow(!!running);

  // The paper to sit next: the one running; else the student's own subject at their level, not handed in yet.
  const live = papers && running && PAPER_BY_ID[running.paperId]?.exam === exam ? running : undefined;
  const paper = live ? PAPER_BY_ID[live.paperId] : papers ? nextPaper(papers, profile, satPapers(state, profile.id))! : null;

  const done = papers ? handedInSittings(state, profile.id, exam) : [];
  // Not marked yet while the papers load, but a handed-in one means these two facts are coming.
  const coming = !papers && attempts.some((attempt) => attempt.status !== "in_progress" && attempt.paperId.startsWith(`${exam}-`));
  const best = done.length ? Math.max(...done.map((sitting) => sitting.score.percent)) : null;
  const facts: Array<[string, string | null]> = [
    ...(profile.exam === exam ? ([["Egzamin", formatDateLong(profile.examDate)]] as Array<[string, string]>) : []),
    ...(best === null
      ? coming
        ? ([["Najlepszy wynik", null], ["Czas na arkuszach", null]] as Array<[string, null]>)
        : []
      : ([
          ["Najlepszy wynik", `${best}%`],
          ["Czas na arkuszach", formatMinutes(done.reduce((sum, sitting) => sum + sitting.score.ms, 0) / 60_000)],
        ] as Array<[string, string]>)),
  ];

  const start = new Date(live?.startedAt ?? 0).getTime();
  const deadline = new Date(live?.deadline ?? 0).getTime();
  const remaining = live ? deadline - now : (paper?.minutes ?? 0) * 60_000;
  const warn = live && remaining < 15 * 60_000;

  // The official time ran out while the student was here: the paper is handed in, as the sitting would have done.
  useEffect(() => {
    if (live && remaining <= 0) void handInExpiredSittings();
  }, [live, remaining]);

  return (
    <>
      <section aria-labelledby="desk" className="@container relative mb-6 overflow-hidden rounded-cards border border-ash bg-white">
        <WashPanel colors={washOf(SIM_TINT)} />
        <div className="relative flex flex-col gap-8 px-6 py-8 sm:px-8 @3xl:flex-row @3xl:items-center @3xl:justify-between @3xl:gap-10 @3xl:py-7">
          <div className="min-w-0">
            <h2 id="desk" className="text-balance font-satoshi text-4xl font-medium leading-none text-charcoal sm:text-display-sm">
              Arkusze egzaminacyjne
            </h2>
            <p className="mt-3 max-w-md text-pretty text-sm text-steel">Pełne arkusze w oficjalnym czasie CKE, bez Korepetytora AI i podpowiedzi. Wynik i raport dostajesz zaraz po oddaniu.</p>
            {facts.length ? (
              <dl className="mt-7 flex flex-wrap gap-x-8 gap-y-4">
                {facts.map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-steel">{label}</dt>
                    <dd className="mt-1 text-sm font-medium tabular-nums text-charcoal">{value ?? <span aria-hidden className={cn(PIECE, "inline-block h-3.5 w-12 align-middle")} />}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              // The other exam has no date of its own here: the row's space stays, so the heading doesn't move on a switch.
              <div aria-hidden className="mt-7 hidden h-10 @3xl:block" />
            )}
          </div>

          <div className={cn("w-full shrink-0 @3xl:w-[22rem]", PANE)}>
            {paper ? (
            <>
            <div className="flex items-center justify-between gap-3">
              <PaperTiles paper={paper} size="sm" />
              {live ? (
                <Badge tone="blue">
                  <span aria-hidden className="relative mr-0.5 flex size-1.5">
                    <span className="absolute inset-0 rounded-full bg-electric-blue motion-safe:animate-ping" />
                    <span className="relative size-1.5 rounded-full bg-electric-blue" />
                  </span>
                  W toku
                </Badge>
              ) : (
                <span className="text-xs font-medium text-steel">Następny arkusz</span>
              )}
            </div>
            <PaperName paper={paper} className="mt-4" />
            <p className="mt-0.5 truncate text-xs text-steel">
              {live ? `${Object.keys(live.answers).length} z ${ofTasks(live.questionIds.length)}` : `${taskCount(paperTaskCount(paper))} · ${paperPoints(paper)} pkt`}
            </p>
            <div className="mt-5 flex items-end justify-between gap-3">
              <ExamClock ms={remaining} counting={!!live} className={cn("text-[44px] tracking-[-0.02em]", warn ? (remaining < 5 * 60_000 ? "text-alert-red" : "text-[#b45309] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]") : "text-charcoal")} />
              <span className="pb-1 text-xs text-steel">{live ? "zostało" : "czas pracy"}</span>
            </div>
            {live ? (
              <span aria-hidden className="mt-3 block h-1 overflow-hidden rounded-full bg-[rgb(0_0_0/0.06)] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.08)]">
                <span className="block h-full rounded-full bg-lavender transition-[width] duration-1000 ease-linear" style={{ width: `${Math.min(100, Math.max(0, ((now - start) / (deadline - start)) * 100))}%` }} />
              </span>
            ) : null}
            <div className="mt-4">
              {live ? (
                <ButtonLink href={`/dashboard/simulations/attempt/${live.id}`} icon={Play} className="w-full">
                  Wróć do arkusza
                </ButtonLink>
              ) : left === 0 && !running ? (
                <UpgradeButton className="w-full" plan={state.plan} />
              ) : (
                <Button icon={Timer} className="w-full" onClick={() => onOpen(paper)}>
                  Rozpocznij
                </Button>
              )}
            </div>
            </>
            ) : (
              <PaneLoading />
            )}
          </div>
        </div>
      </section>
    </>
  );
}

/** The pane while the papers load: the tiles, the name, the facts, the clock and the button, each at its own size. */
function PaneLoading() {
  return (
    <div aria-hidden>
      <div className="flex h-9 items-center">
        <span className={cn(PIECE, "h-9 w-24 rounded-[11px]")} />
      </div>
      <div className="mt-4">
        <span className="flex h-5 items-center"><span className={cn(PIECE, "h-3.5 w-3/5")} /></span>
        <span className="flex h-5 items-center"><span className={cn(PIECE, "h-3.5 w-2/5")} /></span>
      </div>
      <span className="mt-0.5 flex h-4 items-center"><span className={cn(PIECE, "h-3 w-1/3")} /></span>
      <div className="mt-5 w-fit">
        <Sized>
          <ExamClock ms={0} counting={false} className="text-[44px] tracking-[-0.02em]" />
        </Sized>
      </div>
      <div className="mt-4">
        <Sized className="rounded-lg">
          <Button icon={Timer} className="w-full" tabIndex={-1}>
            Rozpocznij
          </Button>
        </Sized>
      </div>
    </div>
  );
}

/** "More simulations" when the allowance is used: dub's upsell look, leading to the next plan's upgrade page (Free → Pro, Pro → Max). */
function UpgradeButton({ className, plan }: { className?: string; plan: DashboardState["plan"] }) {
  return (
    <UpgradeLink href={`/dashboard/settings/upgrade?plan=${plan === "free" ? "pro" : "max"}`} className={className}>
      Więcej symulacji w wyższym planie
    </UpgradeLink>
  );
}

/* ── The paper's sheet ───────────────────────────────────────────────────── */

/**
 * dub's claim sheet for a paper: its picture and facts, the best result so
 * far as dub's progress card, the rules where dub lists a submission's
 * requirements — the clock, the tools CKE allows, the exam mode, leaving,
 * the plan's allowance — the sittings as its submissions table, and the
 * way in at the foot, with the paper as a practice beside it.
 */
function PaperSheet({ paper, open, attempts, running, allowed, onClose, onStart }: { paper: Paper | null; open: boolean; attempts: SimulationAttempt[]; running?: SimulationAttempt; allowed: Allowance; onClose: () => void; onStart: () => void }) {
  const { state, profile } = useStudy();
  const start = useStartPractice();
  const { press, busy } = useStartPress();
  const starting = busy("training");
  const offline = useOffline();
  if (!paper) return null;
  // Not one of the exam's simulations (a trial paper, an older session, reached by a link): a training is its one way in.
  // A sitting of it already under way is still gone back to.
  const onlyTraining = trainingOnly(paper) && running?.paperId !== paper.id;
  const standing = standingOf(paper, attempts, handedInSittings(state, profile.id, paper.exam));
  const left = allowed.left;
  const mark = passMark(paper);
  const ids = paperQuestionIds(paper);
  const sittings = rowsOf(standing.running, standing.done);
  const rules: Array<[typeof Timer, string]> = [
    [Timer, `${paper.minutes} minut. Zegar rusza od razu i nie da się go zatrzymać.`],
    [PencilRuler, toolsLine(paper)],
    [Lock, "Bez Korepetytora AI i podpowiedzi. Wynik zobaczysz po oddaniu."],
    [LogOut, "Wyjście kończy podejście. Gdy czas minie, arkusz odda się sam."],
    [Ticket, allowance(allowed)],
  ];

  const action = onlyTraining ? null : running ? (
    <ButtonLink href={`/dashboard/simulations/attempt/${running.id}`} icon={Play} size="lg">
      {running.paperId === paper.id ? "Wróć do arkusza" : "Najpierw dokończ trwającą"}
    </ButtonLink>
  ) : left === 0 ? (
    <UpgradeButton plan={state.plan} />
  ) : (
    <Button icon={Timer} size="lg" onClick={starting ? undefined : onStart}>
      Przejdź do arkusza
    </Button>
  );

  return (
    <>
      <Sheet
        open={open}
        onClose={starting ? () => undefined : onClose}
        title={paperName(paper)}
        bar
        footer={
          // On a phone the two don't fit side by side: one under the other, the exam's first.
          <div className="max-sm:flex max-sm:w-full max-sm:flex-col-reverse max-sm:gap-2 max-sm:[&>*]:w-full sm:contents">
            <NeedsConnection className={cn("inline-flex rounded-lg", onlyTraining && "sm:ml-auto")}>
              <Button
                variant={onlyTraining ? "primary" : "secondary"}
                size="lg"
                // Alone, it takes the main action's place on the right.
                className={onlyTraining ? "sm:ml-auto" : undefined}
                busy={starting}
                disabled={offline}
                onClick={() => void press("training", () =>
                  start({ title: paperName(paper), subject: paper.subject, topicIds: [], difficulty: "medium", mode: "test", count: paper.bank ? paper.bank.taskCount : ids.length }, "custom", "Arkusz jako trening — bez limitu czasu", paper.bank ? undefined : ids, paper.bank ? paper.id : undefined),
                )}
              >
                Rozwiąż jako trening
              </Button>
            </NeedsConnection>
            {action}
          </div>
        }
      >
        <div className="flex flex-col gap-6 p-5">
          <div className="flex flex-col gap-4">
            <PaperThumb paper={paper} size="lg" badge={<PaperBadge paper={paper} standing={standing} />} />
            <PaperFacts paper={paper} />
          </div>

          {standing.best ? (
            <section aria-labelledby="sheet-best">
              <h3 id="sheet-best" className="text-sm font-semibold text-charcoal">
                Twój wynik
              </h3>
              {/* One quiet line, no bar (the user's rule for Symulacje): the best result against the pass mark, its date in grey. */}
              <p className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-xl border border-ash px-5 py-4 text-sm tabular-nums text-charcoal">
                <span>
                  Najlepszy wynik: {standing.best.score.percent}%{mark === null ? null : cleared(paper, standing.best.score.percent) ? " · powyżej progu" : " · poniżej progu"}
                </span>
                <span className="text-[13px] text-fog">{formatDate(standing.best.finishedAt)}</span>
              </p>
            </section>
          ) : null}

          {onlyTraining ? null : (
            <section aria-labelledby="sheet-rules">
              <h3 id="sheet-rules" className="text-sm font-semibold text-charcoal">
                Zasady
              </h3>
              <ul className="mt-2 flex flex-col gap-2">
                {rules.map(([Icon, text]) => (
                  <li key={text} className="flex items-start gap-2.5 text-sm text-steel">
                    <Icon className="mt-0.5 size-3.5 shrink-0 text-graphite" strokeWidth={2} aria-hidden />
                    {text}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {sittings.length ? (
            <section aria-labelledby="sheet-sittings">
              <h3 id="sheet-sittings" className="text-sm font-semibold text-charcoal">
                Podejścia
              </h3>
              <div className="mt-2 overflow-hidden rounded-lg border border-ash">
                <div className="grid grid-cols-[minmax(0,1fr)_64px_104px_96px] border-b border-ash text-xs font-medium text-steel">
                  {["Data", "Wynik", "Czas", "Status"].map((column) => (
                    <span key={column} className="px-3 py-2">
                      {column}
                    </span>
                  ))}
                </div>
                {sittings.map((attempt) => {
                  const live = attempt.percent === null;
                  return (
                    <Link
                      key={attempt.id}
                      href={live ? `/dashboard/simulations/attempt/${attempt.id}` : `/dashboard/simulations/attempt/${attempt.id}/report`}
                      className="grid grid-cols-[minmax(0,1fr)_64px_104px_96px] items-center border-b border-ash/70 text-sm outline-none transition-colors last:border-b-0 hover:bg-canvas-muted focus-visible:bg-canvas-muted"
                    >
                      <span className="truncate px-3 py-2.5 text-charcoal">{formatDate(attempt.startedAt)}</span>
                      <span className="px-3 py-2.5 tabular-nums text-charcoal">{live ? "—" : `${attempt.percent}%`}</span>
                      <span className="whitespace-nowrap px-3 py-2.5 tabular-nums text-steel">{formatSpent(attempt.ms)}</span>
                      <span className="px-3 py-2.5">
                        <Badge tone={STATUS[attempt.status].tone}>{STATUS[attempt.status].label}</Badge>
                      </span>
                    </Link>
                  );
                })}
              </div>
            </section>
          ) : null}

        </div>
      </Sheet>
    </>
  );
}

/* ── Historia ────────────────────────────────────────────────────────────── */

const TABLE = "grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_0.6fr_0.6fr_0.7fr_24px]";

/** One sitting in a list: its result, or none while it runs. */
type SittingRow = { id: string; paperId: string; startedAt: string; status: SimulationAttempt["status"]; percent: number | null; ms: number };
const SITTINGS_PAGE = 20;

/** The running sitting first, then the finished ones as given. */
const rowsOf = (running: SimulationAttempt | undefined, done: Sitting[]): SittingRow[] => [
  ...(running ? [{ id: running.id, paperId: running.paperId, startedAt: running.startedAt, status: running.status, percent: null, ms: spentMs(running) }] : []),
  ...done.map((sitting) => ({ id: sitting.id, paperId: sitting.paperId, startedAt: sitting.startedAt, status: sitting.status, percent: sitting.score.percent, ms: sitting.score.ms })),
];

export function HistoryView() {
  const { state, profile } = useStudy();
  // The same exam switch as Symulacje, starting on the student's exam, and the same handed-in list (engine `handedInSittings`).
  const [exam, setExam] = useState<Paper["exam"]>(profile.exam === "e8" ? "e8" : "matura");
  const running = state.simulations.find((attempt) => attempt.profileId === profile.id && isRunning(attempt) && PAPER_BY_ID[attempt.paperId]?.exam === exam);
  const examSwitch = <ToggleGroup label="Egzamin" value={exam} onChange={setExam} options={[{ value: "matura", label: "Matura" }, { value: "e8", label: "Ósmoklasisty" }]} />;

  if (!PLAN_LIMITS[state.plan].simulationHistory) {
    return (
      <PageContent title="Historia" wide>
        <LockedPanel
          title="Historia symulacji jest w planie Pro"
          description="Wszystkie podejścia w jednym miejscu — wynik, czas i raport każdego arkusza, żeby widzieć, jak rośnie zapas nad progiem."
          preview={<SittingsPreview />}
        />
      </PageContent>
    );
  }

  const done = handedInSittings(state, profile.id, exam);
  const percents = done.map((sitting) => sitting.score.percent);
  const average = percents.length ? Math.round(percents.reduce((sum, value) => sum + value, 0) / percents.length) : null;

  return (
    <PageContent title="Historia" info="Każde podejście z wynikiem, czasem i raportem." controls={examSwitch} wide>
      <div className="flex flex-col gap-4">
        {done.length ? (
          <StatStrip
            items={[
              { label: "Podejścia", value: done.length },
              { label: "Średni wynik", value: `${average}%` },
              { label: "Najlepszy wynik", value: `${Math.max(...percents)}%` },
              { label: "Łączny czas", value: formatMinutes(done.reduce((sum, sitting) => sum + sitting.score.ms, 0) / 60_000) },
            ]}
          />
        ) : null}
        {done.length > 1 ? (
          <Card className="p-5" as="section">
            <h2 className="text-sm font-medium text-charcoal">Wyniki w kolejnych podejściach</h2>
            <div className="mt-4">
              <LineChart
                label="Wynik procentowy"
                color="#7c3aed"
                xMax={done.length - 1}
                yMax={100}
                yTicks={[100, 75, 50, 25, 0]}
                points={done.map((attempt, index) => ({ x: index, y: percents[index], tip: `${paperName(PAPER_BY_ID[attempt.paperId])} · ${formatDate(attempt.startedAt)}`, value: `${percents[index]}%` }))}
                xTicks={done.map((attempt, index) => ({ x: index, label: formatDate(attempt.startedAt) }))}
              />
            </div>
          </Card>
        ) : null}
        <SittingsTable key={exam} rows={rowsOf(running, [...done].reverse())} />
      </div>
    </PageContent>
  );
}

/**
 * dub's table for sittings: the paper, the result as its progress row, the
 * time, the day and the status; a row opens its report, or the sitting
 * while it runs. Empty, it is dub's faded rows over one line.
 */
function SittingsTable({ rows, className }: { rows: SittingRow[]; className?: string }) {
  const [page, setPage] = useState(0);
  const attempts = rows.slice(page * SITTINGS_PAGE, (page + 1) * SITTINGS_PAGE);
  return (
    <>
    <Card className={cn("overflow-hidden", className)}>
      {/* Below md the table's columns become rows, as on Historia, so nothing is cut off. */}
      {attempts.length ? (
        <ul className="divide-y divide-ash/70 md:hidden">
          {attempts.map((attempt) => {
            const paper = PAPER_BY_ID[attempt.paperId];
            const live = attempt.percent === null;
            return (
              <li key={attempt.id}>
                <Link href={live ? `/dashboard/simulations/attempt/${attempt.id}` : `/dashboard/simulations/attempt/${attempt.id}/report`} className="flex items-center gap-3 px-4 py-3 outline-none transition-colors hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/50">
                  <ExamMark exam={paper.exam} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-pretty text-sm font-medium text-charcoal">{paperName(paper)}</span>
                    <span className="block truncate text-xs tabular-nums text-fog">
                      {formatSpent(attempt.ms)} · {formatDate(attempt.startedAt)}
                      {attempt.percent !== null && passMark(paper) !== null ? (cleared(paper, attempt.percent) ? " · powyżej progu" : " · poniżej progu") : ""}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <Badge tone={STATUS[attempt.status].tone}>{STATUS[attempt.status].label}</Badge>
                    <span className="text-xs tabular-nums text-steel">{live ? "—" : `${attempt.percent}%`}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="hidden overflow-x-auto md:block">
        <div className="min-w-[720px]">
          <div className={cn("grid items-center border-b border-ash text-sm font-medium text-charcoal", TABLE)}>
            {["Arkusz", "Wynik", "Czas", "Data", "Status"].map((column) => (
              <span key={column} className="px-4 py-3">
                {column}
              </span>
            ))}
            <span />
          </div>
          {attempts.map((attempt) => {
            const paper = PAPER_BY_ID[attempt.paperId];
            const live = attempt.percent === null;
            return (
              <Link key={attempt.id} href={live ? `/dashboard/simulations/attempt/${attempt.id}` : `/dashboard/simulations/attempt/${attempt.id}/report`} className={cn("grid items-center border-b border-ash/70 text-sm outline-none transition-colors last:border-b-0 hover:bg-canvas-muted focus-visible:bg-canvas-muted", TABLE)}>
                <span className="flex min-w-0 items-center gap-3 px-4 py-3">
                  <ExamMark exam={paper.exam} size="sm" />
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-pretty font-medium text-charcoal">{paperName(paper)}</span>
                  </span>
                </span>
                <span className="px-4 py-3">
                  {attempt.percent === null ? (
                    <span className="text-fog">—</span>
                  ) : (
                    <span className="tabular-nums text-charcoal">
                      {attempt.percent}%{passMark(paper) === null ? null : <span className="text-fog">{cleared(paper, attempt.percent) ? " · powyżej progu" : " · poniżej progu"}</span>}
                    </span>
                  )}
                </span>
                <span className="px-4 py-3 tabular-nums text-steel">{formatSpent(attempt.ms)}</span>
                <span className="px-4 py-3 text-steel">{formatDate(attempt.startedAt)}</span>
                <span className="px-4 py-3">
                  <Badge tone={STATUS[attempt.status].tone}>{STATUS[attempt.status].label}</Badge>
                </span>
                <ChevronRight className="size-4 text-silver" aria-hidden />
              </Link>
            );
          })}
        </div>
      </div>
      {!attempts.length ? (
        <>
          <div aria-hidden className="pointer-events-none select-none overflow-hidden [mask-image:linear-gradient(black,transparent)]">
            {/* Neutral bars in the table's columns: no paper, score or date is made up. */}
            <SkeletonRows />
          </div>
          <p className="px-4 pb-10 pt-4 text-center text-pretty text-sm text-fog">Tu pojawi się każda Twoja symulacja: wynik, czas i raport.</p>
        </>
      ) : null}
    </Card>
    {rows.length > SITTINGS_PAGE ? (
      <ListFooter
        summary={
          <>
            Wyświetlasz{" "}
            <span className="font-semibold">
              {page * SITTINGS_PAGE + 1}–{page * SITTINGS_PAGE + attempts.length}
            </span>{" "}
            z <span className="font-semibold">{rows.length}</span>
          </>
        }
        page={page}
        pages={Math.ceil(rows.length / SITTINGS_PAGE)}
        onPage={setPage}
      />
    ) : null}
    </>
  );
}

/** The locked history's preview: the table's head and three faded rows. */
function SittingsPreview() {
  return (
    <div className="min-w-[720px]">
      <div className={cn("grid border-b border-ash text-sm font-medium text-charcoal", TABLE)}>
        {["Arkusz", "Wynik", "Czas", "Data", "Status"].map((column) => (
          <span key={column} className="px-4 py-3">
            {column}
          </span>
        ))}
        <span />
      </div>
      <SkeletonRows count={3} />
    </div>
  );
}

/** The sittings table's rows as skeleton bars at rest (DashboardSkeleton `SKELETON_BAR`), one per column. */
function SkeletonRows({ count = 2 }: { count?: number }) {
  const widths = [["w-3/4", "w-2/3", "w-1/2"], ["w-10"], ["w-12"], ["w-14"], ["w-16"]];
  return (
    <>
      {Array.from({ length: count }, (_, row) => (
        <div key={row} className={cn("grid min-w-[720px] items-center border-b border-ash/70", TABLE)}>
          {widths.map((options, column) => (
            <span key={column} className="px-4 py-3.5">
              <span className={cn(SKELETON_BAR, "block h-3", options[row % options.length])} />
            </span>
          ))}
          <span />
        </div>
      ))}
    </>
  );
}
