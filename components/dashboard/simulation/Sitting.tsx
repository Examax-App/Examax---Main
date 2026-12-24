"use client";

import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { connectionDown, onReconnect, useOffline } from "@/lib/dashboard/connection";
import { NeedsConnection } from "@/components/dashboard/OfflineBanner";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Calculator as CalculatorIcon, Check, Clock, EllipsisVertical, Flag, LogOut, Maximize2, Minus, NotebookPen, PanelLeft, PanelRight, Plus, SquareFunction, X } from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { FLOATING_GLASS, Popover } from "@/components/dashboard/Floating";
import { PageGlow, PageGrid } from "@/components/dashboard/PageGlow";
import { MenuItem, SUBJECT_HUE } from "@/components/dashboard/pieces";
import { Badge, ConfirmDialog, Dialog } from "@/components/dashboard/kit";
import { PaperSheets, paginate, tasksOn, useZoom } from "@/components/dashboard/simulation/PaperView";
import { AnnotationDock, PAPER_TOOLS, type PaperTool } from "@/components/dashboard/simulation/PaperTools";
import { FORMULA_SECTION, FormulaSheet as CkeFormulaSheet } from "@/components/dashboard/practice/FormulaSheet";
import { Button, EmptyState, GhostCard, buttonClass } from "@/components/dashboard/ui";
import { Calculator } from "@/components/dashboard/simulation/Calculator";
import { AnimatePresence } from "motion/react";
import { Countdown, StartCountdown } from "@/components/dashboard/simulation/shared";
import { BrandMark } from "@/components/ui/BrandMark";
import { Sheet } from "@/components/ui/Sheet";
import { getQuestion, questionOf, type Question } from "@/lib/dashboard/bank";
import { PAPER_BY_ID, paperName, type Paper } from "@/lib/dashboard/papers";
import { formatClock, timeAgo } from "@/lib/dashboard/engine";
import { addPaperMark, addSimulationNote, addSimulationTime, answerSimulation, finishSimulation, openSimulation, startSimulation, removePaperMark, removeSimulationNote, setSimulationCurrent, toggleFlag, useDashboardState } from "@/lib/dashboard/store";
import type { SimulationAttempt, SimulationNote } from "@/lib/dashboard/types";
import { refreshSimulationUsage } from "@/lib/dashboard/data/simulationUsage";
import { endBankSitting, handInBankSitting, restoreRunningSitting, resumeBankSitting, runningBankSitting, saveSittingAnswer, startBankPaper, type RunningSitting } from "@/lib/dashboard/data/source";
import { DataError } from "@/lib/dashboard/data/contract";
import type { IconComponent } from "@/lib/icon";
import { cn } from "@/lib/cn";
import { ofTasks } from "@/lib/dashboard/content";
import { BANK_MODE } from "@/lib/dashboard/bankMode";
import { sessionHolding } from "@/lib/dashboard/bank/cke";
import { FocusSkeleton } from "@/components/dashboard/DashboardSkeleton";

/*
 * The sitting (fullPlatform.md §50–53) as a real CKE paper opened in a PDF
 * viewer: A4 sheets on a faintly frosted canvas (the practice's grid and
 * aurora in the subject's colour — the screen's one frost), scrolled (practice/PaperView.tsx —
 * the cover, the task pages, the scratch page), answers written straight
 * onto the sheet. Over it a thin viewer bar: the paper on the left, the
 * page counter and the zoom in the middle, the tools, the clock and the
 * one black "Oddaj arkusz" on the right; a strip of page thumbnails folds
 * out on the left.
 *
 * Exam rules: no Korepetytor AI (focus pages carry no assistant), no
 * hints and no feedback, no pause. The clock is the official one and
 * hands the paper in when it runs out; leaving ends the attempt and keeps
 * the answers. Answers save as they are given. The task on the page in view
 * is the one being timed (§54).
 */

type Tool = "notes" | "formulas" | "calculator" | "flagged";

const TOOLS: Record<Tool, { label: string; icon: IconComponent }> = {
  notes: { label: "Notatki", icon: NotebookPen },
  formulas: { label: "Karta wzorów", icon: SquareFunction },
  calculator: { label: "Kalkulator", icon: CalculatorIcon },
  flagged: { label: "Do sprawdzenia", icon: Flag },
};

/** The tools this paper allows, in the panel's order: the formula sheet and calculator only where CKE allows them. */
function toolsFor(paper: Paper): Tool[] {
  return ["notes", ...(paper.formulaSheet ? (["formulas"] as const) : []), ...(paper.calculator ? (["calculator"] as const) : []), "flagged"];
}

/** Ticks the time of day every second, for the progress line and the hand-in's time left. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** Whether any of a started sitting's tasks can't be drawn here. */
const lacksTasks = (attempt: SimulationAttempt) => !attempt.questionIds.length || attempt.questionIds.some((questionId) => !questionOf(attempt, questionId));

export function AttemptView({ id }: { id: string }) {
  const router = useDashboardRouter();
  const { notify } = useDashboard();
  const state = useDashboardState();
  const attempt = state.simulations.find((candidate) => candidate.id === id);
  const paper = attempt ? PAPER_BY_ID[attempt.paperId] : undefined;
  const [tool, setTool] = useState<Tool>("notes");
  const [tools, setTools] = useState(false);
  const [confirm, setConfirm] = useState<"finish" | "exit" | null>(null);
  // Set as the paper is handed in: the cover takes the "ODDANO" stamp for a beat before the report opens.
  const [handedAt, setHandedAt] = useState<string | undefined>();
  const [stacking, setStacking] = useState(false);
  const leaving = useRef(false);
  // A hand-in pressed offline (E8): said once, then sent when the connection is back. The clock never waits for it.
  const [waiting, setWaiting] = useState<"completed" | "ended" | null>(null);
  const running = attempt?.status === "in_progress";
  // A link to a sitting this browser doesn't have (another device, a new or cleared browser): the sitting still open on
  // the bank is restored here and opened (B5), or its report when its time ran out while away.
  // The same when its tasks are gone from this browser.
  const lacking = useMemo(() => !attempt || lacksTasks(attempt), [attempt]);
  const missing = !attempt || (running && !attempt.sealed && lacking);
  const [restoring, setRestoring] = useState(missing && BANK_MODE);
  useEffect(() => {
    if (!missing || !BANK_MODE) return;
    let live = true;
    restoreRunningSitting()
      .then((restored) => {
        if (!live) return;
        if (restored && restored.attemptId !== id) router.replace(`/dashboard/simulations/attempt/${restored.attemptId}${restored.expired ? "/report" : ""}`);
        else if (restored?.expired) router.replace(`/dashboard/simulations/attempt/${id}/report`);
        setRestoring(false);
      })
      .catch(() => live && setRestoring(false));
    return () => {
      live = false;
    };
  }, [missing, id, router]);

  // A reload or a closed tab asks first; the clock keeps running regardless.
  useEffect(() => {
    if (!running) return;
    const onLeave = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [running]);

  const end = useCallback(
    (how: "completed" | "ended") => {
      if (leaving.current) return;
      if (connectionDown()) {
        setConfirm(null);
        setWaiting((current) => {
          if (!current) notify("Wyślemy arkusz, gdy wrócisz do sieci.");
          return how;
        });
        return;
      }
      leaving.current = true;
      const close = async () => {
        // A bank sitting: the last answers saved and the paper handed in on the bank, which returns CKE's keys.
        try {
          await handInBankSitting(id);
        } catch {
          leaving.current = false;
          setStacking(false);
          setHandedAt(undefined);
          notify("Nie udało się oddać arkusza. Spróbuj ponownie.", "error");
          return;
        }
        finishSimulation(id, how);
        router.replace(`/dashboard/simulations/attempt/${id}/report${how === "completed" ? "?marking=1" : ""}`);
      };
      if (how === "ended") return void close();
      // Handed in: the sheets stack under the cover, the "ODDANO" stamp lands on it, then the report.
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const time = new Date().toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
      setConfirm(null);
      setTools(false);
      document.getElementById("page-1")?.scrollIntoView({ block: "start" });
      if (reduce) {
        setHandedAt(time);
        window.setTimeout(() => void close(), 500);
        return;
      }
      setStacking(true);
      window.setTimeout(() => setHandedAt(time), 420);
      window.setTimeout(() => void close(), 1500);
    },
    [id, router, notify],
  );
  // After the answers kept offline went (source.ts's reconnect handler runs first), the paper is handed in.
  useEffect(() => {
    if (!waiting) return;
    return onReconnect(() => {
      setWaiting(null);
      end(waiting);
    });
  }, [waiting, end]);
  const timeUp = useCallback(() => {
    notify("Czas minął — arkusz został oddany.");
    end("completed");
  }, [end, notify]);
  const closeTools = useCallback(() => setTools(false), []);

  if (restoring) return <FocusSkeleton />;
  if (!attempt || !paper) {
    return (
      <div className="mx-auto max-w-xl px-4 py-24">
        <EmptyState title="Nie ma takiej symulacji" description="Mogła zostać usunięta razem z historią." card={() => <GhostCard icon={Clock} />} actions={<Link href="/dashboard/simulations" className={buttonClass("primary")}>Symulacje</Link>} />
      </div>
    );
  }
  if (!running) {
    return (
      <div className="mx-auto max-w-xl px-4 py-24">
        <EmptyState title="Ta symulacja jest zakończona" description="Arkusz jest oddany. Wynik czeka w raporcie." card={() => <GhostCard icon={Check} />} actions={<Link href={`/dashboard/simulations/attempt/${id}/report`} className={buttonClass("primary")}>Zobacz wynik</Link>} />
      </div>
    );
  }

  return <Viewer attempt={attempt} paper={paper} tool={tool} setTool={setTool} tools={tools} setTools={setTools} closeTools={closeTools} confirm={confirm} setConfirm={setConfirm} end={end} timeUp={timeUp} handedAt={handedAt} stacking={stacking} />;
}

/** The viewer around the sheets: the bar, the thumbnails, the canvas, the annotation dock and the formula sheet beside it — and the tools, the hand-in and the exit. */
function Viewer({ attempt, paper, tool, setTool, tools, setTools, closeTools, confirm, setConfirm, end, timeUp, handedAt, stacking }: { attempt: SimulationAttempt; paper: Paper; tool: Tool; setTool: (tool: Tool) => void; tools: boolean; setTools: (open: boolean) => void; closeTools: () => void; confirm: "finish" | "exit" | null; setConfirm: (value: "finish" | "exit" | null) => void; end: (how: "completed" | "ended") => void; timeUp: () => void; handedAt?: string; stacking: boolean }) {
  const { notify } = useDashboard();
  const router = useDashboardRouter();
  const { plan } = useDashboardState();
  // A sitting already open on the bank when this one starts (another tab or device): offered back, never failed silently.
  const [clash, setClash] = useState<RunningSitting | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const pages = useMemo(() => paginate(attempt.questionIds), [attempt.questionIds]);
  const { zoom, fitting, zoomIn, zoomOut, toFit } = useZoom(canvas, "sitting");
  const [page, setPage] = useState(1);
  const [thumbs, setThumbs] = useState(false);
  const [pen, setPen] = useState<PaperTool>("cursor");
  const [formulas, setFormulas] = useState(false);
  const [breaking, setBreaking] = useState(false);
  const [counting, setCounting] = useState(false);
  const sealed = Boolean(attempt.sealed);
  // The task in view is the one timed and the one the tools speak about.
  const current = tasksOn(pages, page)[0]?.questionId;
  const index = current ? attempt.questionIds.indexOf(current) : Math.min(attempt.current, attempt.questionIds.length - 1);
  useQuestionClock(attempt.id, current);
  const stored = attempt.current;
  const ids = attempt.questionIds;
  const attemptId = attempt.id;
  useEffect(() => {
    if (current && ids.indexOf(current) !== stored) setSimulationCurrent(attemptId, ids.indexOf(current));
  }, [current, attemptId, stored, ids]);
  const goToPage = (number: number) => document.getElementById(`page-${number}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const goToTask = (position: number) => {
    const number = pages.findIndex((entry) => entry.kind === "tasks" && entry.tasks.some((task) => task.number === position + 1)) + 1;
    if (number > 0) goToPage(number);
  };
  const openTool = (next: Tool) => {
    setTool(next);
    setTools(true);
  };

  // "Rozpocznij egzamin" (the one start, B1 2026-11-20): the seal splits along its perforation and the 5 s countdown
  // runs; "Anuluj" puts the seal back. When it ends the clock starts and the first task comes up. A bank paper starts
  // its session on the bank only then (exam mode, once), so the official time starts on both sides together.
  const start = () => {
    if (paper?.bank && connectionDown()) return;
    setBreaking(true);
    setCounting(true);
  };
  const cancelStart = () => {
    setCounting(false);
    setBreaking(false);
  };
  // The clock and the first page, once the bank (if any) has the sitting.
  const launch = (bank?: { questionIds: string[]; deadline: string; startedAt?: string; sessionId?: string; notes?: SimulationNote[]; flagged?: string[] }, answers: Array<{ questionId: string; value: string }> = []) => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(
      () => {
        openSimulation(attempt.id, bank && { ...bank, sessionId: bank.sessionId ?? sessionHolding(bank.questionIds)?.bankSessionId });
        for (const answer of answers) answerSimulation(attempt.id, answer.questionId, answer.value);
        setBreaking(false);
        window.requestAnimationFrame(() => document.getElementById("page-2")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }));
      },
      reduce ? 0 : 320,
    );
  };
  // A paper over the plan's "Arkusze" (the bank's limit decides): the upgrade page, as the limit buttons lead.
  const refused = (error: unknown) => {
    if (error instanceof DataError && error.message.endsWith("simulation_limit")) {
      router.push(`/dashboard/settings/upgrade?plan=${plan === "free" ? "pro" : "max"}`);
      return true;
    }
    return false;
  };
  const begin = async () => {
    setCounting(false);
    if (!paper.bank) return launch();
    // One sitting at a time, on every device: a sitting still open on the bank is offered first, never failed silently.
    const open = await runningBankSitting().catch(() => null);
    if (open) {
      setBreaking(false);
      setClash(open);
      return;
    }
    const deadline = new Date(Date.now() + paper.minutes * 60_000).toISOString();
    try {
      launch({ questionIds: await startBankPaper(paper.id, paper.subject, "simulation"), deadline });
      // The sitting counts from now: the sidebar's Arkusze reads the bank again.
      void refreshSimulationUsage();
    } catch (error) {
      setBreaking(false);
      if (refused(error)) return;
      const again = error instanceof DataError && error.code === "EX409" ? await runningBankSitting().catch(() => null) : null;
      if (again) setClash(again);
      else notify("Nie udało się rozpocząć egzaminu. Spróbuj ponownie.", "error");
    }
  };
  // "Wróć do arkusza": the open sitting taken up here, with its own start, deadline and saved answers.
  const resume = async () => {
    if (!clash) return;
    const running = clash;
    const other = PAPER_BY_ID[running.paperSlug];
    setClash(null);
    if (!other) return notify("Nie udało się wrócić do arkusza. Spróbuj ponownie.", "error");
    try {
      const { questionIds, answers, notes, flagged } = await resumeBankSitting(running.sessionId, other.subject);
      const bank = { questionIds, notes, flagged, deadline: running.deadline ?? new Date(Date.parse(running.startedAt) + other.minutes * 60_000).toISOString(), startedAt: running.startedAt, sessionId: running.sessionId };
      if (other.id === paper.id) return launch(bank, answers);
      // Another paper: its own sitting in this browser, opened at once (the bank's clock is already running).
      const id = startSimulation(other.id);
      if (!id) return notify("Nie udało się wrócić do arkusza. Spróbuj ponownie.", "error");
      openSimulation(id, bank);
      for (const answer of answers) answerSimulation(id, answer.questionId, answer.value);
      router.push(`/dashboard/simulations/attempt/${id}`);
    } catch {
      notify("Nie udało się wrócić do arkusza. Spróbuj ponownie.", "error");
    }
  };
  // "Zakończ i zacznij nowy": the open sitting handed in as it stands, then this paper starts (the plan's limit still applies).
  const endAndStart = async () => {
    if (!clash) return;
    const running = clash;
    setClash(null);
    try {
      await endBankSitting(running.sessionId);
    } catch {
      return notify("Nie udało się zakończyć poprzedniego arkusza. Spróbuj ponownie.", "error");
    }
    setBreaking(true);
    await begin();
  };

  // The PDF reader's keys: V, H, P and E pick the tool; Esc puts the formula sheet away.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key === "Escape") return setFormulas(false);
      if (event.metaKey || event.ctrlKey || event.altKey || target?.closest("input, textarea, [contenteditable=true]")) return;
      const picked = PAPER_TOOLS.find((entry) => entry.key === event.key.toUpperCase());
      if (picked) setPen(picked.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const answered = attempt.questionIds.filter((questionId) => attempt.answers[questionId]).length;

  return (
    <div className="relative isolate min-h-dvh bg-[#f5f5f5] text-charcoal [html[data-dashboard-theme=dark]_&]:bg-[#161616]">
      {/* The canvas: the practice's fading grid and aurora in the subject's colour, held still behind the scrolling sheets, and a breath of the same colour across it. */}
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <PageGrid className="top-12" />
        <PageGlow tint={SUBJECT_HUE[paper.subject]} className="top-12" />
        <div className="absolute inset-0 opacity-[0.14] [html[data-dashboard-theme=dark]_&]:opacity-[0.08]" style={{ backgroundImage: `radial-gradient(60% 50% at 50% 0%, ${SUBJECT_HUE[paper.subject]}, transparent), radial-gradient(40% 40% at 100% 100%, ${SUBJECT_HUE[paper.subject]}99, transparent)` }} />
      </div>
      <ViewerBar attempt={attempt} paper={paper} page={page} pageCount={sealed ? 1 : pages.length} zoom={zoom} fitting={fitting} onZoomIn={zoomIn} onZoomOut={zoomOut} onFit={toFit} thumbs={thumbs} onThumbs={() => setThumbs(!thumbs)} onTools={() => openTool(tool)} onFinish={() => setConfirm("finish")} onExit={() => setConfirm("exit")} onTimeUp={timeUp} sealed={sealed} onStart={start} starting={breaking} />
      <AnimatePresence>{counting ? <StartCountdown key="countdown" paper={paper} onDone={() => void begin()} onCancel={cancelStart} /> : null}</AnimatePresence>

      <div className="flex">
        {thumbs && !sealed ? (
          <nav aria-label="Strony" className={cn("sticky top-12 hidden h-[calc(100dvh-3rem)] w-40 shrink-0 overflow-y-auto border-y-0 border-l-0 bg-white/50 px-4 pb-5 lg:block [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.03)]", FLOATING_GLASS)}>
            <p className="sticky top-0 z-10 -mx-4 mb-3 px-4 py-3 text-xs font-medium tabular-nums text-steel backdrop-blur-md">
              <span className="text-charcoal">{answered}</span> / {ofTasks(attempt.questionIds.length)}
            </p>
            <ol className="flex flex-col gap-4">
              {pages.map((entry, at) => (
                <li key={at}>
                  <button type="button" onClick={() => goToPage(at + 1)} aria-current={page === at + 1 ? "page" : undefined} className="group flex w-full flex-col items-center gap-1.5 outline-none">
                    <span className={cn("relative grid aspect-[210/297] w-full place-items-center bg-[#ffffff] text-[9px] text-[#9a9a9a] shadow-[0_1px_2px_rgb(0_0_0/0.15)] ring-2 transition-[box-shadow]", page === at + 1 ? "ring-[#1d4ed8]" : "ring-transparent group-hover:ring-[#9a9a9a] group-focus-visible:ring-[#9a9a9a]")}>
                      {entry.kind === "cover" ? "Okładka" : entry.kind === "scratch" ? "Brudnopis" : entry.kind === "card" ? "Karta odpowiedzi" : `Zad. ${entry.tasks.map((task) => task.number).join(", ")}`}
                      {/* The page's tasks at a glance: answered, marked to check, still empty. */}
                      {entry.kind === "tasks" ? (
                        <span className="absolute inset-x-0 bottom-2 flex items-center justify-center gap-1">
                          {entry.tasks.map((task) =>
                            attempt.flagged.includes(task.questionId) ? (
                              <Flag key={task.questionId} className="size-2.5 text-[#c2410c]" fill="currentColor" strokeWidth={2} aria-label={`Zadanie ${task.number}: do sprawdzenia`} />
                            ) : (
                              <span key={task.questionId} aria-label={`Zadanie ${task.number}: ${attempt.answers[task.questionId] ? "rozwiązane" : "bez odpowiedzi"}`} className={cn("size-2 rounded-full", attempt.answers[task.questionId] ? "bg-[#1d4ed8]" : "border border-[#9a9a9a]")} />
                            ),
                          )}
                        </span>
                      ) : null}
                    </span>
                    <span className="text-[11px] tabular-nums text-steel">{at + 1}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
        <section ref={canvas} aria-label="Arkusz" className="min-w-0 flex-1 overflow-x-auto py-8 pl-20 pr-6 max-sm:px-2 max-sm:pb-8 max-sm:pt-14">
          <PaperSheets
            attempt={attempt}
            paper={paper}
            zoom={zoom}
            handedAt={handedAt}
            onAnswer={(questionId, value) => {
              answerSimulation(attempt.id, questionId, value);
              const question = questionOf(attempt, questionId);
              if (question) saveSittingAnswer(attempt.id, question, value, attempt.timeMs[questionId] ?? 0, () => notify("Nie udało się zapisać odpowiedzi. Spróbuj ponownie.", "error"));
            }}
            onFlag={(questionId) => toggleFlag(attempt.id, questionId)}
            onPage={setPage}
            tool={pen}
            onMark={(number, mark) => addPaperMark(attempt.id, number, mark)}
            onUnmark={(number, at) => removePaperMark(attempt.id, number, at)}
            sealed={sealed}
            breaking={breaking}
            stacking={stacking}
            onGoTask={(number) => goToTask(number - 1)}
          />
        </section>
        {formulas && paper.formulaSheet ? <FormulaPane onClose={() => setFormulas(false)} /> : null}
      </div>

      {sealed || stacking ? null : <AnnotationDock tool={pen} onTool={setPen} onFormulas={paper.formulaSheet ? () => setFormulas(!formulas) : undefined} formulasOpen={formulas} glass={FLOATING_GLASS} shifted={thumbs} />}

      <Sheet open={tools} onClose={closeTools} title="Narzędzia" bar>
        <ToolPanel attempt={attempt} paper={paper} index={index} tool={tool} onTool={setTool} onGo={(next) => {
            goToTask(next);
            closeTools();
          }} />
      </Sheet>

      <Dialog
        open={!!clash}
        onClose={() => setClash(null)}
        title="Masz rozpoczęty arkusz"
        description={clash ? `${PAPER_BY_ID[clash.paperSlug] ? paperName(PAPER_BY_ID[clash.paperSlug]) : "Arkusz"} · zaczęty ${timeAgo(clash.startedAt)}` : ""}
        footer={
          <>
            <Button variant="secondary" onClick={() => void endAndStart()}>
              Zakończ i zacznij nowy
            </Button>
            <Button onClick={() => void resume()}>Wróć do arkusza</Button>
          </>
        }
      />
      <HandIn attempt={attempt} open={confirm === "finish"} onClose={() => setConfirm(null)} onConfirm={() => end("completed")} />
      <ConfirmDialog
        open={confirm === "exit"}
        onClose={() => setConfirm(null)}
        onConfirm={() => end("ended")}
        title="Wyjść z symulacji?"
        description="Symulacji nie da się wstrzymać — wyjście kończy to podejście. Odpowiedzi udzielone do tej pory zostaną ocenione w raporcie."
        confirmLabel="Zakończ podejście"
        danger
      />
    </div>
  );
}

/**
 * "Wybrane wzory matematyczne" beside the paper, as a second document: its
 * own grey canvas and A4 sheet, fitted to the pane, which a glass divider
 * widens or narrows. Esc or ✕ puts it away.
 */
function FormulaPane({ onClose }: { onClose: () => void }) {
  // It opens at 46% of the window (never under 520px), so the sheet is at full reading size.
  const [width, setWidth] = useState(() => Math.max(520, Math.round(window.innerWidth * 0.46)));
  const drag = useRef<{ x: number; width: number } | null>(null);
  return (
    <aside aria-label="Wybrane wzory matematyczne" className="sticky top-12 flex h-[calc(100dvh-3rem)] shrink-0 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-40 max-sm:h-auto max-sm:!w-full" style={{ width }}>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Zmień szerokość karty wzorów"
        tabIndex={0}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, width };
        }}
        onPointerMove={(event) => {
          if (drag.current) setWidth(Math.min(900, Math.max(420, drag.current.width + drag.current.x - event.clientX)));
        }}
        onPointerUp={() => (drag.current = null)}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") setWidth((value) => Math.min(900, value + 24));
          if (event.key === "ArrowRight") setWidth((value) => Math.max(420, value - 24));
        }}
        className={cn("group grid w-3 shrink-0 cursor-col-resize max-sm:hidden place-items-center border-y-0 bg-white/50 outline-none focus-visible:ring-2 focus-visible:ring-electric-blue/50 [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.04)]", FLOATING_GLASS)}
      >
        <span className="h-8 w-[3px] rounded-full bg-black/15 transition-colors group-hover:bg-electric-blue/60 [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.2)]" />
      </div>
      <div className="relative min-w-0 flex-1 overflow-y-auto bg-[#ececec]/80 px-4 py-6 backdrop-blur-md [html[data-dashboard-theme=dark]_&]:bg-[#111111]/80">
        <button type="button" onClick={onClose} aria-label="Zamknij kartę wzorów" className="sticky top-0 z-10 float-right grid size-8 place-items-center rounded-full bg-white/90 text-graphite shadow-[0_2px_8px_-2px_rgb(0_0_0/0.2)] outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-electric-blue/50">
          <X className="size-4" strokeWidth={1.75} aria-hidden />
        </button>
        <CkeFormulaSheet paper className="clear-both" />
      </div>
    </aside>
  );
}

/* ── The viewer's bar ────────────────────────────────────────────────────── */

/** When the proctor speaks up, in minutes left, and what they say. */
const ANNOUNCEMENTS: Array<[number, string]> = [
  [30, "Zostało 30 minut."],
  [15, "Zostało 15 minut."],
  [5, "Zostało 5 minut. Sprawdź zadania oznaczone do sprawdzenia."],
];

/**
 * A PDF viewer's thin bar of glass: the pages strip and the paper on the
 * left; the page counter and the zoom in the middle; the tools, the clock,
 * "Wyjdź" and the one black button on the right — "Rozpocznij egzamin"
 * while the paper is sealed, "Oddaj arkusz" after. A hairline under it
 * fills as the time runs; like a proctor, it announces 30, 15 and 5
 * minutes left in a banner that slides from under it, and the clock turns
 * amber, then red.
 */
function ViewerBar({ attempt, paper, page, pageCount, zoom, fitting, onZoomIn, onZoomOut, onFit, thumbs, onThumbs, onTools, onFinish, onExit, onTimeUp, sealed, onStart, starting }: { attempt: SimulationAttempt; paper: Paper; page: number; pageCount: number; zoom: number; fitting: boolean; onZoomIn: () => void; onZoomOut: () => void; onFit: () => void; thumbs: boolean; onThumbs: () => void; onTools: () => void; onFinish: () => void; onExit: () => void; onTimeUp: () => void; sealed: boolean; onStart: () => void; starting: boolean }) {
  const now = useNow();
  const offline = useOffline();
  const start = new Date(attempt.startedAt).getTime();
  const deadline = new Date(attempt.deadline).getTime();
  const share = sealed ? 0 : Math.min(1, Math.max(0, (now - start) / (deadline - start)));
  const left = deadline - now;
  const told = useRef<number[]>([]);
  const [banner, setBanner] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (sealed) return;
    for (const [minutes, line] of ANNOUNCEMENTS) {
      if (left > 0 && left <= minutes * 60_000 && left > (minutes - 1) * 60_000 && !told.current.includes(minutes)) {
        told.current.push(minutes);
        setBanner(line);
      }
    }
  }, [left, sealed]);
  useEffect(() => {
    if (!banner) return;
    const timer = window.setTimeout(() => setBanner(null), 4000);
    return () => window.clearTimeout(timer);
  }, [banner]);
  const tool = "grid size-8 place-items-center rounded-md text-graphite outline-none transition-colors hover:bg-black/[0.04] focus-visible:ring-2 focus-visible:ring-electric-blue/50 disabled:opacity-40 [html[data-dashboard-theme=dark]_&]:hover:bg-[rgb(255_255_255/0.06)]";
  const urgency = sealed ? null : left < 5 * 60_000 ? "red" : left < 15 * 60_000 ? "amber" : null;

  return (
    <header className={cn("sticky top-0 z-30 grid h-12 grid-cols-[1fr_auto_1fr] items-center gap-3 max-sm:grid-cols-[auto_minmax(0,1fr)] border-x-0 border-t-0 bg-white/70 px-3 [html[data-dashboard-theme=dark]_&]:bg-[rgb(23_23_23/0.88)]", FLOATING_GLASS)}>
      <div className="flex min-w-0 items-center gap-2">
        <button type="button" onClick={onThumbs} disabled={sealed} aria-pressed={thumbs} aria-label="Miniatury stron" title="Miniatury stron" className={cn(tool, "hidden lg:grid", thumbs && "bg-black/[0.05]")}>
          <PanelLeft className="size-4" strokeWidth={1.75} aria-hidden />
        </button>
        <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-md bg-[#171717]">
          <BrandMark className="h-2.5 text-[#ffffff]" />
        </span>
        {/* On phones the bar holds the mark, the menu, the clock and the one action: the clock must always read. */}
        <Popover
          open={menu}
          onOpenChange={setMenu}
          label="Widok i narzędzia"
          className="w-56 p-1"
          trigger={(props) => (
            <button type="button" {...props} aria-label="Widok i narzędzia" className={cn(tool, "sm:hidden")}>
              <EllipsisVertical className="size-4" strokeWidth={1.75} aria-hidden />
            </button>
          )}
        >
          <div role="menu">
            <MenuItem icon={Plus} onClick={onZoomIn}>
              Powiększ
            </MenuItem>
            <MenuItem icon={Minus} onClick={onZoomOut}>
              Pomniejsz
            </MenuItem>
            <MenuItem
              icon={Maximize2}
              onClick={() => {
                onFit();
                setMenu(false);
              }}
            >
              Dopasuj do szerokości
            </MenuItem>
            {sealed ? null : (
              <MenuItem
                icon={PanelRight}
                onClick={() => {
                  setMenu(false);
                  onTools();
                }}
              >
                Notatki i kalkulator
              </MenuItem>
            )}
            <MenuItem
              icon={LogOut}
              onClick={() => {
                setMenu(false);
                onExit();
              }}
            >
              Wyjdź
            </MenuItem>
          </div>
        </Popover>
        <h1 className="min-w-0 truncate text-sm font-medium text-charcoal max-sm:sr-only">
          {paperName(paper)}
        </h1>
      </div>

      <div className="flex items-center gap-1 text-sm max-sm:hidden">
        <span className="hidden whitespace-nowrap tabular-nums text-steel sm:inline">
          Strona <span className="text-charcoal">{page}</span> / {pageCount}
        </span>
        <span aria-hidden className="mx-2 hidden h-4 w-px bg-ash sm:block" />
        <button type="button" onClick={onZoomOut} aria-label="Pomniejsz" className={tool}>
          <Minus className="size-4" strokeWidth={1.75} aria-hidden />
        </button>
        <button type="button" onClick={onFit} aria-pressed={fitting} title="Dopasuj do szerokości" className="h-8 min-w-14 rounded-md px-1.5 text-center tabular-nums text-charcoal outline-none transition-colors hover:bg-black/[0.04] focus-visible:ring-2 focus-visible:ring-electric-blue/50">
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" onClick={onZoomIn} aria-label="Powiększ" className={tool}>
          <Plus className="size-4" strokeWidth={1.75} aria-hidden />
        </button>
      </div>

      <div className="flex min-w-0 items-center justify-end gap-1.5">
        <button type="button" onClick={onTools} disabled={sealed} aria-label="Narzędzia" title="Notatki, kalkulator, do sprawdzenia" className={cn(tool, "max-sm:hidden")}>
          <PanelRight className="size-4" strokeWidth={1.75} aria-hidden />
        </button>
        <span role="timer" aria-label="Pozostały czas" className={cn("flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium tabular-nums transition-colors duration-500", urgency === "red" ? "bg-[#fef2f2] text-alert-red [html[data-dashboard-theme=dark]_&]:bg-[#dc2626]/15" : urgency === "amber" ? "bg-[#fffbeb] text-[#b45309] [html[data-dashboard-theme=dark]_&]:bg-[#f59e0b]/15 [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]" : "bg-black/[0.04] text-charcoal [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.06)]")}>
          <Clock className="size-3.5 opacity-70" strokeWidth={2} aria-hidden />
          {sealed ? <span>{formatClock(paper.minutes * 60_000)}</span> : <Countdown deadline={attempt.deadline} onEnd={onTimeUp} />}
        </span>
        <button type="button" onClick={onExit} className="hidden h-8 items-center rounded-md px-2.5 text-sm text-graphite outline-none transition-colors hover:bg-black/[0.04] focus-visible:ring-2 focus-visible:ring-electric-blue/50 sm:inline-flex [html[data-dashboard-theme=dark]_&]:hover:bg-[rgb(255_255_255/0.06)]">
          Wyjdź
        </button>
        {sealed ? (
          // A bank paper starts on the server (E8): offline it waits, with "Wymaga połączenia".
          <NeedsConnection needed={!!paper.bank}>
            <Button size="sm" onClick={onStart} busy={starting} disabled={starting || (offline && !!paper.bank)}>
              <span>
                Rozpocznij<span className="hidden sm:inline"> egzamin</span>
              </span>
            </Button>
          </NeedsConnection>
        ) : (
          <Button size="sm" onClick={onFinish}>
            <span>
              Oddaj<span className="hidden sm:inline"> arkusz</span>
            </span>
          </Button>
        )}
      </div>
      <span aria-hidden className="absolute -bottom-px left-0 h-px bg-electric-blue/80 transition-[width] duration-1000 ease-linear" style={{ width: `${share * 100}%` }} />
      {/* The proctor's announcement: a glass banner sliding from under the bar, gone after a few seconds. */}
      <div aria-live="polite" className="pointer-events-none absolute inset-x-0 top-full flex justify-center pt-3">
        <p className={cn("flex h-9 items-center gap-2 rounded-full bg-white/85 px-4 text-sm font-medium text-charcoal shadow-[0_10px_30px_-12px_rgb(0_0_0/0.35)] transition-[opacity,transform] duration-300 motion-reduce:transition-opacity [html[data-dashboard-theme=dark]_&]:bg-[rgb(23_23_23/0.85)]", FLOATING_GLASS, banner ? "translate-y-0 opacity-100" : "-translate-y-2 opacity-0")}>
          <Clock className="size-3.5 text-[#b45309] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]" strokeWidth={2} aria-hidden />
          {banner}
        </p>
      </div>
    </header>
  );
}

/**
 * Times the task on screen (§54's time analysis): it adds up the seconds
 * and writes them every five, and on leaving the task.
 */
function useQuestionClock(attemptId: string, questionId: string | undefined) {
  useEffect(() => {
    if (!questionId) return;
    let pending = 0;
    let last = Date.now();
    const write = () => {
      if (pending > 0) addSimulationTime(attemptId, questionId, pending);
      pending = 0;
    };
    const timer = window.setInterval(() => {
      const now = Date.now();
      pending += now - last;
      last = now;
      if (pending >= 5000) write();
    }, 1000);
    return () => {
      window.clearInterval(timer);
      pending += Date.now() - last;
      write();
    };
  }, [attemptId, questionId]);
}

/* ── Tools ───────────────────────────────────────────────────────────────── */

/**
 * The tools, on the panel's second grey from xl and in a sheet below it:
 * the open tool's name with a count beside it, the switch between the tools
 * the paper allows, and the tool under them.
 */
function ToolPanel({ attempt, paper, index, tool, onTool, onGo }: { attempt: SimulationAttempt; paper: Paper; index: number; tool: Tool; onTool: (tool: Tool) => void; onGo: (index: number) => void }) {
  const tools = toolsFor(paper);
  const shown = tools.includes(tool) ? tool : "notes";
  // A sealed bank sitting has no tasks yet: they come with the session at "Rozpocznij egzamin".
  const questionId = attempt.questionIds[index];
  const question = questionId ? questionOf(attempt, questionId) : undefined;
  const counts: Partial<Record<Tool, number>> = { notes: attempt.notes?.length ?? 0, flagged: attempt.flagged.length };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-ash px-4">
        <h2 className="truncate text-sm font-semibold text-charcoal">{TOOLS[shown].label}</h2>
        <div role="group" aria-label="Narzędzia" className="flex items-center gap-0.5 rounded-lg border border-ash bg-white p-0.5">
          {tools.map((key) => {
            const Icon = TOOLS[key].icon;
            const selected = key === shown;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={selected}
                aria-label={TOOLS[key].label}
                title={TOOLS[key].label}
                onClick={() => onTool(key)}
                className={cn("relative grid size-7 place-items-center rounded-md outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50", selected ? "bg-paper-mist text-charcoal" : "text-steel hover:text-charcoal")}
              >
                <Icon className="size-4" strokeWidth={1.75} aria-hidden />
                {counts[key] ? <span aria-hidden className="absolute -right-1 -top-1 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-midnight-ink px-1 text-[9px] font-semibold tabular-nums text-white">{counts[key]}</span> : null}
              </button>
            );
          })}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
        {shown === "notes" ? <Notes attempt={attempt} index={index} onGo={onGo} /> : null}
        {shown === "formulas" && question ? <FormulaSheet question={question} index={index} /> : null}
        {shown === "calculator" ? <Calculator /> : null}
        {shown === "flagged" ? <ToCheck attempt={attempt} onGo={onGo} /> : null}
      </div>
    </div>
  );
}

/** Notatki: a line for the open task, then every note, newest first, each with its task and the minute it was written in. */
function Notes({ attempt, index, onGo }: { attempt: SimulationAttempt; index: number; onGo: (index: number) => void }) {
  const [text, setText] = useState("");
  const questionId = attempt.questionIds[index];
  const notes = attempt.notes ?? [];
  const add = () => {
    if (!text.trim()) return;
    addSimulationNote(attempt.id, questionId, text);
    setText("");
  };
  const minute = (at: string) => Math.max(1, Math.ceil((new Date(at).getTime() - new Date(attempt.startedAt).getTime()) / 60_000));

  return (
    <div className="flex flex-col gap-2">
      {/* Before "Rozpocznij egzamin" no task is in view yet: nothing to attach a note to. */}
      {index < 0 ? null : (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
        className="rounded-lg border border-ash bg-white focus-within:border-smoke"
      >
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              add();
            }
          }}
          rows={2}
          aria-label={`Notatka do zadania ${index + 1}`}
          placeholder={`Notatka do zadania ${index + 1}…`}
          className="block w-full resize-none bg-transparent px-3 pt-2.5 text-sm text-charcoal outline-none placeholder:text-fog"
        />
        <div className="flex justify-end px-1.5 pb-1.5">
          <Button type="submit" size="xs" variant="secondary" disabled={!text.trim()}>
            Dodaj
          </Button>
        </div>
      </form>
      )}
      {notes.length ? (
        <ul className="flex flex-col gap-2">
          {notes.map((note) => {
            const position = attempt.questionIds.indexOf(note.questionId);
            return (
              <li key={note.id} className="group/note relative rounded-lg border border-ash bg-white p-3">
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => onGo(position)} className="rounded-sm text-[13px] font-semibold text-charcoal outline-none hover:underline focus-visible:ring-2 focus-visible:ring-black/50">
                    Zadanie {position + 1}
                  </button>
                  {attempt.flagged.includes(note.questionId) ? <Badge tone="amber">Do sprawdzenia</Badge> : null}
                </div>
                <p className="mt-1 whitespace-pre-line text-pretty text-[13px] leading-5 text-slate">{note.text}</p>
                <p className="mt-1.5 flex items-center gap-1 text-[11px] text-fog">
                  <Clock className="size-3" strokeWidth={2} aria-hidden />
                  {minute(note.at)}. minuta
                </p>
                <button type="button" onClick={() => removeSimulationNote(attempt.id, note.id)} aria-label="Usuń notatkę" className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-md text-fog opacity-100 outline-none transition-opacity hover:bg-paper-mist hover:text-charcoal focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-black/50 sm:opacity-0 sm:group-hover/note:opacity-100">
                  <X className="size-3.5" strokeWidth={2} aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="px-1 py-2 text-pretty text-[13px] text-fog">Notatka zostaje przy zadaniu, do którego ją dodasz.</p>
      )}
    </div>
  );
}

/**
 * Karta wzorów: the formula sheet's sections in its own order; the ones
 * the open task needs are marked "Do tego pytania", and the first of them is
 * brought into view.
 */
function FormulaSheet({ question }: { question: Question; index: number }) {
  return (
    <div className="-mx-1 bg-[#ececec] p-2 [html[data-dashboard-theme=dark]_&]:bg-[#1a1a1a]">
      <CkeFormulaSheet paper wanted={(question.formulas ?? []).map((id) => FORMULA_SECTION[id])} />
    </div>
  );
}

/** Do sprawdzenia: the tasks marked with the flag, then the ones still without an answer — what to look at before handing in. */
function ToCheck({ attempt, onGo }: { attempt: SimulationAttempt; onGo: (index: number) => void }) {
  const flagged = attempt.questionIds.map((questionId, position) => ({ questionId, position })).filter((entry) => attempt.flagged.includes(entry.questionId));
  const open = attempt.questionIds.map((questionId, position) => ({ questionId, position })).filter((entry) => !attempt.answers[entry.questionId]);
  const row = (entry: { questionId: string; position: number }) => (
    <li key={entry.questionId}>
      <button type="button" onClick={() => onGo(entry.position)} className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2 text-left text-sm outline-none transition-colors hover:bg-white focus-visible:ring-2 focus-visible:ring-black/50">
        <span className="w-6 shrink-0 text-xs tabular-nums text-fog">{entry.position + 1}.</span>
        <span className="min-w-0 flex-1 truncate text-charcoal">{getQuestion(entry.questionId)?.topicName}</span>
        <ArrowRight className="size-3.5 shrink-0 text-silver" strokeWidth={2} aria-hidden />
      </button>
    </li>
  );
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="px-2 text-xs font-medium text-fog">Oznaczone</p>
        {flagged.length ? <ul className="mt-1">{flagged.map(row)}</ul> : <p className="mt-1 px-2 text-pretty text-[13px] text-fog">Oznacz zadanie flagą, żeby wrócić do niego przed oddaniem.</p>}
      </div>
      <div>
        <p className="px-2 text-xs font-medium text-fog">Bez odpowiedzi</p>
        {open.length ? <ul className="mt-1">{open.map(row)}</ul> : <p className="mt-1 px-2 text-[13px] text-fog">Każde zadanie ma odpowiedź.</p>}
      </div>
    </div>
  );
}

/* ── Hand-in ─────────────────────────────────────────────────────────────── */

/** "Oddać arkusz?" with the sitting's state in a few rows — what is done, what is not, what was marked to check, the time left. */
function HandIn({ attempt, open, onClose, onConfirm }: { attempt: SimulationAttempt; open: boolean; onClose: () => void; onConfirm: () => void }) {
  const now = useNow();
  const total = attempt.questionIds.length;
  const missing = attempt.questionIds.map((questionId, position) => (attempt.answers[questionId] ? null : position + 1)).filter((value): value is number => value !== null);
  const flagged = attempt.questionIds.map((questionId, position) => (attempt.flagged.includes(questionId) ? position + 1 : null)).filter((value): value is number => value !== null);
  const list = (numbers: number[]) => `(${numbers.length === 1 ? "zadanie" : "zadania"} ${numbers.slice(0, 6).join(", ")}${numbers.length > 6 ? "…" : ""})`;
  const rows: Array<[string, string]> = [
    ["Rozwiązane zadania", `${total - missing.length} z ${total}`],
    ...(missing.length ? ([["Bez odpowiedzi", `${missing.length} ${list(missing)}`]] as Array<[string, string]>) : []),
    ...(flagged.length ? ([["Do sprawdzenia", `${flagged.length} ${list(flagged)}`]] as Array<[string, string]>) : []),
    ["Pozostały czas", `${Math.max(0, Math.floor((new Date(attempt.deadline).getTime() - now) / 60_000))} min`],
  ];

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Oddać arkusz?"
      description="Po oddaniu nie wrócisz do zadań — arkusz trafi do sprawdzenia."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Wróć do arkusza
          </Button>
          <Button onClick={onConfirm}>Oddaj arkusz</Button>
        </>
      }
    >
      <dl className="divide-y divide-ash overflow-hidden rounded-lg border border-ash">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-sm">
            <dt className="text-steel">{label}</dt>
            <dd className="text-right font-medium tabular-nums text-charcoal">{value}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
