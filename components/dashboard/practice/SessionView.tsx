"use client";

import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Lightbulb, PenLine, Sigma, Sparkles } from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { GlassSurface, Popover } from "@/components/dashboard/Floating";
import { FORMULA_SECTION, FormulaSheet } from "@/components/dashboard/practice/FormulaSheet";
import { AnswerInput, Assessment, CkeOptionNotes, Explanation, GapInput, QuestionBody, QuestionHeader, SolutionFold, Verdict } from "@/components/dashboard/practice/Question";
import { TrainingReport } from "@/components/dashboard/practice/Report";
import { DiagnosticFinish } from "@/components/dashboard/practice/Finish";
import { TutorCard } from "@/components/dashboard/practice/Tutor";
import { TaskReport } from "@/components/dashboard/practice/TaskReport";
import { ProtectedContent } from "@/components/dashboard/practice/Protected";
import { AnswerLine, KeyLine, PROOF_VALUE, SelfMark, Workings, workPage, workingsOf } from "@/components/dashboard/practice/Workings";
import { Scratchpad, ScratchTools, useScratch, type EraserSize, type PenColor, type ScratchTool } from "@/components/dashboard/simulation/Scratchpad";
import { ConfirmDialog } from "@/components/dashboard/kit";
import { Button, EmptyState, GhostCard, buttonClass } from "@/components/dashboard/ui";
import { PageGlow, PageGrid } from "@/components/dashboard/PageGlow";
import { SUBJECT_HUE } from "@/components/dashboard/pieces";
import { LaterButton } from "@/components/dashboard/views/OnboardingView";
import { Logo } from "@/components/ui/Logo";
import { Sheet } from "@/components/ui/Sheet";
import { canSubmit, formulasFor, questionOf, type Question } from "@/lib/dashboard/bank";
import { sessionDrawn } from "@/lib/dashboard/drawn";
import { useSolutions } from "@/lib/dashboard/solutions";
import { SolutionsLine } from "@/components/dashboard/practice/SolutionsLine";
import { useSessionById } from "@/lib/dashboard/history";
import { formatClock } from "@/lib/dashboard/engine";
import { plural } from "@/lib/dashboard/content";
import { DataErrorLine, FocusSkeleton, QuestionSkeleton } from "@/components/dashboard/DashboardSkeleton";
import { normalizeAnswer, sessionTaskIdOf } from "@/lib/dashboard/data/map";
import { BANK_ON, addBankSimilar, dataSource, fetchAfterAnswer } from "@/lib/dashboard/data/source";
import { DataError } from "@/lib/dashboard/data/contract";
import { awaitingFetch } from "@/lib/dashboard/bank/cke";
import { LimitLine } from "@/components/dashboard/PracticeLimit";
import { ckeRenderText, figureUrls } from "@/components/dashboard/practice/ckeText";
import { warmFigures } from "@/lib/cke/InlineFigure";
import { useData } from "@/lib/dashboard/data/useData";
import { useOffline } from "@/lib/dashboard/connection";
import { NeedsConnection } from "@/components/dashboard/OfflineBanner";
import { practiceRefusal, refusalFromError } from "@/lib/dashboard/limits";
import { getState, addPracticeTime, addSimilarQuestion, insertQuestionAfter, answerPractice, closeSession, completePractice, markExplained, revealHint, savePracticeDraft, selfMarkPractice, setPracticeCurrent, useDashboardState } from "@/lib/dashboard/store";
import type { Practice } from "@/lib/dashboard/types";
import { useMediaQuery } from "@/lib/hooks";
import { cn } from "@/lib/cn";
import { refreshPracticeUsage } from "@/lib/dashboard/data/practiceUsage";

/*
 * A practice session (fullPlatform.md §16–29) on dub's own "one thing per
 * screen" templates, so it reads as a focus flow rather than a quiz app:
 *
 *   Header      a setup wizard's header: the
 *               wordmark, the flow's name, then on the right only the
 *               progress — a circle (the answered share) and
 *               "Pytanie 3 z 10", with the clock in Test mode — and
 *               "Zapisz i wyjdź".
 *   The task    dub's onboarding step page: one centred column, a muted
 *               line of context, the task, the answer on its frost (the
 *               page's one frost), hints as quiet lines under it; once
 *               checked, one verdict line and the solution as a grey note,
 *               where "Wyjaśnij inaczej" (§22) and "Podobne zadanie" (§24)
 *               live; dub's full-width action at the foot.
 *   One try     the first "Sprawdź" is final in every mode (the user,
 *               2026-11-13; replaces D-4's second try). A miss opens the
 *               Explanation card under the answer — where it went wrong, the
 *               steps, a similar worked example, "Następnym razem" — and the
 *               button reads "Rozumiem, dalej". A right answer keeps its
 *               green line, the same card folded behind "Zobacz rozwiązanie".
 *   Hints       "Poproś o podpowiedź" adds them one by one as quiet lines
 *               under the answer, before the check.
 *   Korepetytor a bonus, under the action: one collapsed row ("Masz pytanie?
 *               Zapytaj Korepetytora") that says nothing by itself and
 *               answers only what the student types or a chip they tap
 *               (practice/Tutor.tsx), about this question only.
 *   Brudnopis   folded behind its switch on the question's line; open by
 *               itself on a question that already has writing on it.
 *   Formulas    open from the question's line. Test mode has no tutor: it
 *               waits for the end (§13).
 *   Pomoc AI    the builder's switches (`practice.assist`) take the hints,
 *               "Wyjaśnij inaczej" or "Podobne zadanie" away one by one.
 *
 * Everything saves as it happens (§25): the answer on submit, the current
 * question on every move, the clock every few seconds while the page is in
 * view. "Zapisz i wyjdź" is the pause (§29).
 */

function NoSuchTraining() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24">
      <EmptyState
        title="Nie ma takiego treningu"
        description="Mógł zostać usunięty z historii."
        card={() => <GhostCard icon={Sparkles} />}
        actions={
          <Link href="/dashboard/training" className={buttonClass("primary")}>
            Wróć do treningów
          </Link>
        }
      />
    </div>
  );
}

export function SessionView({ id }: { id: string }) {
  const state = useDashboardState();
  const { here: practice, loading } = useSessionById(id, state.practices);

  if (loading) return <FocusSkeleton />;
  if (!practice) return <NoSuchTraining />;
  return practice.status === "completed" ? <Completed practice={practice} /> : <Runner practice={practice} />;
}

/** The flow's name in the header, as dub's says "Create partner program": what is happening, not the set's own title. */
const flowName = (practice: Practice) => (practice.origin === "diagnostic" ? "Quiz diagnostyczny" : practice.mode === "review" ? "Powtórka" : "Trening");

/** dub's program-setup header: the wordmark and the flow's name on the left, the way out on the right. */
function SessionHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-ash bg-white px-4">
      <div className="flex min-w-0 items-center gap-5">
        <Link href="/dashboard" aria-label="Panel Examax" className="flex shrink-0 items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-black/50">
          {/* The wordmark is the logo, not text: never selected or copied. */}
          <span role="img" aria-label="Examax" className="select-none [-webkit-touch-callout:none]">
            <Logo className="[&>span]:text-[18px] [&>svg]:h-[18px]" />
          </span>
        </Link>
        <h1 className="hidden min-w-0 truncate text-base font-semibold text-slate sm:block">{title}</h1>
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </header>
  );
}

/** A hairline track and the done share in ink, from twelve o'clock. */
function ProgressCircle({ progress, className }: { progress: number; className?: string }) {
  // Its length counts as 1, so the share is the dash; the whole drawing is turned to start at the top.
  const circle = { cx: 9, cy: 9, r: 7.2, pathLength: 1, fill: "none", strokeWidth: 3.6 };
  return (
    <svg viewBox="0 0 18 18" aria-hidden className={cn("size-[18px] shrink-0 -rotate-90", className)}>
      <circle {...circle} className="stroke-smoke" />
      {progress > 0 ? <circle {...circle} strokeLinecap="round" strokeDasharray={`${Math.min(progress, 1)} 1`} className="stroke-charcoal transition-[stroke-dasharray] duration-500 ease-out" /> : null}
    </svg>
  );
}

/** A question's conversation before anything is asked. */
const NO_CHAT = { id: null, draft: "" };

/* ── Running ─────────────────────────────────────────────────────────────── */

function Runner({ practice }: { practice: Practice }) {
  const router = useDashboardRouter();
  const { notify, notifyLimit } = useDashboard();
  const state = useDashboardState();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [explained, setExplained] = useState<Record<string, boolean>>({});
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [formulasOpen, setFormulasOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  // The eighth-grade exam has no official formula sheet, so its practices offer none.
  const e8 = state.profiles.find((profile) => profile.id === practice.profileId)?.exam === "e8";
  // When each of the tutor's lines was first said, so they keep their place in the conversation and arrive only once.
  const [stamps] = useState(() => new Map<string, string>());
  // Brudnopis: the sitting's own paper and tools, a page per question for this practice, folded until asked for.
  const [pen, setPen] = useState<ScratchTool>("pen");
  const [eraserSize, setEraserSize] = useState<EraserSize>("m");
  const [penColor, setPenColor] = useState<PenColor>("ink");
  const [scratchShown, setScratchShown] = useState<Record<string, boolean>>({});
  const wideScratch = useMediaQuery("(min-width: 640px)");
  // Each question keeps its own conversation with the tutor, so going back to one brings its chat back.
  const [chats, setChats] = useState<Record<string, { id: string | null; draft: string }>>({});
  const [live, setLive] = useState(0);
  // Keyboard hints only where there is a keyboard.
  const keys = useMediaQuery("(hover: hover) and (pointer: fine)");

  const index = Math.min(practice.current, practice.questionIds.length - 1);
  const questionId = practice.questionIds[index];
  // A bank task not fetched yet is drawn only once it arrives: it is delivered, and counts, when reached (brief L).
  const question = awaitingFetch(questionId, practice.bankSessionId) ? null : questionOf(practice, questionId);
  const answer = practice.answers[questionId];
  const test = practice.mode === "test";
  // Taken up again in another browser: the solutions of what is already answered.
  const solutions = useSolutions(practice);
  // "Pomoc AI" chosen in the builder; older practices have it all on.
  const assist = practice.assist ?? { explain: true, hints: true, similar: true };
  const draft = drafts[questionId] ?? answer?.value ?? practice.drafts?.[questionId] ?? "";
  // A maths open task worked on paper (Obliczenia): its line is the answer; a proof's is its ink.
  const work = useScratch(practice.id, workPage(questionId));
  const workings = question ? workingsOf(question) : null;
  const value = workings === "proof" ? (work.strokes.length ? PROOF_VALUE : "") : draft;
  const canCheck = !!question && canSubmit(question, value);
  const shownHints = practice.hintsShown?.[questionId] ?? 0;
  // The training's own settings first (lib/dashboard/setup.ts), else the student's.
  const help = practice.setup?.help;
  const maxHints = Math.min(help && help.hints !== "off" ? Number(help.hints) : state.settings.hintLevel, question?.hints.length ?? 0);
  const pointsHidden = practice.setup?.points === "hidden" && (test || !answer);
  const answered = Object.keys(practice.answers).length;
  const total = practice.questionIds.length;
  const chat = chats[questionId] ?? NO_CHAT;
  const scratch = useScratch(practice.id, questionId);
  const scratchOpen = scratchShown[questionId] ?? scratch.strokes.length > 0;
  // The paper sits under the answer, so on a long task (a group text, a revealed solution) it opens far below the
  // switch; opening it brings it into view, or the click looks like it did nothing.
  const scratchPaper = useRef<HTMLDivElement>(null);
  const scratchAsked = useRef(false);
  useEffect(() => {
    if (!scratchOpen || !scratchAsked.current) return;
    scratchAsked.current = false;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scratchPaper.current?.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
  }, [scratchOpen]);
  const setChat = useCallback<React.Dispatch<React.SetStateAction<{ id: string | null; draft: string }>>>((next) => setChats((current) => ({ ...current, [questionId]: typeof next === "function" ? next(current[questionId] ?? NO_CHAT) : next })), [questionId]);
  // The question on screen, fetched when the student reaches it (`getTasks`; brief L, 9 Dec 2026): a bank task is
  // delivered, and counts, the first time. A map jump or a skip fetches only the task it lands on, never its
  // neighbours; the next one is fetched once this one has an answer (`record`). The question itself is drawn from
  // the local registry.
  // Offline (E8) nothing is fetched, so nothing counts: the question waits under "Wymaga połączenia" and loads by
  // itself once the connection is back (the read's key changes with it).
  const offline = useOffline();
  const tasks = useData(() => (offline ? Promise.resolve([]) : dataSource.getTasks(practice.id, [questionId])), [practice.id, questionId, offline], "session-tasks");
  // On screen, or saying why it can't be: "Nowy trening" above it can go (lib/dashboard/drawn.ts).
  const settled = !!question || tasks.status === "error" || offline;
  useEffect(() => {
    if (settled) sessionDrawn(practice.id);
  }, [settled, practice.id]);
  // An attempt, hint or hand-in on its way to the data source: the button waits, a second press does nothing.
  const [sending, setSending] = useState(false);
  const formulaIds = useMemo(() => formulasFor(practice.questionIds.map((qid) => questionOf(practice, qid)).filter((candidate): candidate is Question => !!candidate)), [practice]);

  // The clock: counted every second while the page is in view, written every five.
  const pending = useRef(0);
  const questionStart = useRef(0);
  const draftTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    questionStart.current = Date.now();
  }, [questionId]);
  const flush = useCallback(() => {
    if (pending.current > 0) {
      addPracticeTime(practice.id, pending.current);
      pending.current = 0;
    }
    setLive(0);
  }, [practice.id]);
  useEffect(() => {
    let last = Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now();
      if (document.visibilityState === "visible") pending.current += now - last;
      last = now;
      if (pending.current >= 5000) flush();
      setLive(pending.current);
    }, 1000);
    return () => {
      window.clearInterval(timer);
      flush();
    };
  }, [flush]);

  // Moving on ("Następne pytanie", "Rozumiem, dalej", the map, the arrows) leaves this question's study session: kept, read-only.
  const openChat = chats[questionId]?.id ?? null;
  const go = useCallback(
    (next: number) => {
      if (openChat) closeSession(openChat);
      setPracticeCurrent(practice.id, next);
    },
    [practice.id, openChat],
  );

  /** Why a press didn't go through: a training handed in elsewhere is over (its report takes this screen's place), else the line to try again. */
  const failed = useCallback(
    (line: string) => {
      if (getState().practices.find((candidate) => candidate.id === practice.id)?.status === "completed") notify("Ten trening jest już zakończony.");
      else notify(line, "error");
    },
    [practice.id, notify],
  );

  /** Sends an answer through the data source (`submit_attempt`), then records it here. Test mode doesn't wait: the answer is saved and the student moves on. */
  const record = useCallback(
    async (target: Question, value: string, hints: number) => {
      const ms = Date.now() - questionStart.current;
      try {
        await dataSource.submitAttempt({ sessionTaskId: sessionTaskIdOf(practice.id, target.id), answer: normalizeAnswer(target, value), answerRaw: value, timeMs: ms });
        answerPractice(practice.id, target.id, value, { hints, ai: false, ms });
        // Answered: the next task is fetched now (the director's rule, 12 Dec 2026); after the last one, nothing.
        const nextId = practice.questionIds[practice.questionIds.indexOf(target.id) + 1];
        // And its figures with it, so they are there when the student goes on.
        void fetchAfterAnswer(practice, nextId).then(() => warmFigures(figureUrls(nextId ? questionOf(practice, nextId) : null)));
        return true;
      } catch {
        failed("Nie udało się zapisać odpowiedzi. Spróbuj ponownie.");
        return false;
      }
    },
    [practice, failed],
  );

  const submit = useCallback(() => {
    // An answer is checked (or kept, in a test) on the server: offline it stays in the field (E8).
    if (offline) return;
    // Test mode: "Dalej" keeps a new or changed answer and moves on; an untouched one just moves on.
    if (test && question) {
      if (canSubmit(question, value) && value !== answer?.value) void record(question, value, 0);
      if (index < total - 1) go(index + 1);
      return;
    }
    // One try: the first check is the answer.
    if (!question || answer || sending || !canSubmit(question, value)) return;
    setSending(true);
    void record(question, value, shownHints).finally(() => setSending(false));
  }, [question, answer, value, shownHints, test, index, total, go, record, sending, offline]);

  const finish = useCallback(() => {
    if (offline) return;
    if (openChat) closeSession(openChat);
    flush();
    // `finish_session` grades what was saved and returns every result; the store keeps its own copy until the report reads them.
    dataSource.finishSession(practice.id).then(
      () => completePractice(practice.id),
      () => failed("Nie udało się oddać treningu. Spróbuj ponownie."),
    );
  }, [flush, practice.id, openChat, failed, offline]);

  // Enter checks or moves on; the arrows move between questions.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = !!target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable);
      if (document.querySelector("[aria-modal=true]")) return;
      // A focused tool (Brudnopis, Wzory, Zgłoś, a menu row) takes its own Enter.
      if (event.key === "Enter" && target?.closest("[aria-haspopup], [aria-pressed], [role=menuitem]")) return;
      if (event.key === "Enter" && !typing && !event.shiftKey) {
        event.preventDefault();
        if (!answer || test) submit();
        else if (index < total - 1) go(index + 1);
      }
      if (typing) return;
      if (event.key === "ArrowRight" && index < total - 1) go(index + 1);
      if (event.key === "ArrowLeft" && index > 0) go(index - 1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [answer, submit, index, total, go, test]);

  // The header with the question map and the way out, also while a task is on its way.
  const header = (
  <SessionHeader title={flowName(practice)}>
    {/* The ring opens the question map (§16): every question as a number — answered, the current one ringed — and a click goes there. */}
    <GlassSurface.Provider value>
      <Popover
        open={mapOpen}
        onOpenChange={setMapOpen}
        label="Pytania"
        className="w-64 p-3"
        trigger={(props) => (
          <button type="button" {...props} aria-label={`Pytanie ${index + 1} z ${total}, odpowiedzi: ${answered}. Przejdź do pytania`} className="mr-1 flex items-center gap-2 rounded-md px-1.5 py-1 text-sm tabular-nums text-steel outline-none transition-colors hover:bg-black/[0.04] focus-visible:ring-2 focus-visible:ring-electric-blue/50">
            <ProgressCircle progress={answered / total} />
            <span>
              <span className="hidden sm:inline">Pytanie </span>
              <span className="text-charcoal">{index + 1}</span> z {total}
              {test ? <span className="hidden sm:inline"> · {formatClock(practice.elapsedMs + live)}</span> : null}
            </span>
          </button>
        )}
      >
        <ol className="grid grid-cols-5 gap-1.5">
          {practice.questionIds.map((questionId, at) => {
            const given = practice.answers[questionId];
            return (
              <li key={questionId}>
                <button
                  type="button"
                  aria-current={at === index ? "step" : undefined}
                  aria-label={`Pytanie ${at + 1}${given ? ", odpowiedziane" : ""}`}
                  onClick={() => {
                    go(at);
                    setMapOpen(false);
                  }}
                  className={cn(
                    "grid h-9 w-full place-items-center rounded-lg text-sm font-medium tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-electric-blue/50",
                    given ? "bg-soft-blue text-electric-blue [html[data-dashboard-theme=dark]_&]:bg-[#60a5fa]/15 [html[data-dashboard-theme=dark]_&]:text-[#93c5fd]" : "text-steel hover:bg-black/[0.04]",
                    at === index && "ring-2 ring-electric-blue/60",
                  )}
                >
                  {at + 1}
                </button>
              </li>
            );
          })}
        </ol>
        <p className="mt-3 flex items-center gap-3 text-xs text-fog">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-sm bg-soft-blue ring-1 ring-electric-blue/30" />
            z odpowiedzią
          </span>
          <span className="tabular-nums">
            {answered} z {total}
          </span>
        </p>
      </Popover>
    </GlassSurface.Provider>
    <Button
      variant="secondary"
      size="sm"
      onClick={() => {
        flush();
        if (openChat) closeSession(openChat);
        router.push("/dashboard/training/history");
      }}
    >
      <span>
        Zapisz<span className="hidden sm:inline"> i wyjdź</span>
      </span>
    </Button>
  </SessionHeader>
  );

  // D1: the first read shows the section's loading screen, the same as this segment's loading.tsx, so the route's skeleton never hands over to another shape.
  if (tasks.initial && !question) return <FocusSkeleton />;
  // The server has no such practice any more: trying again can't bring it.
  if (!question && tasks.status === "error" && tasks.error instanceof DataError && tasks.error.code === "EX404") return <NoSuchTraining />;
  if (!question) {
    // The task on its way (a map jump, a skip, a reload): the question's skeleton under the header. Refused (the
    // day's limit with several quizzes open at once): the limit line, and what was answered can still be handed in.
    const refusal = tasks.status === "error" ? refusalFromError(tasks.error, state.plan) : null;
    return (
      <div className="relative min-h-dvh bg-white">
        {header}
        <div className="relative px-4 pb-16 pt-10 sm:px-6 sm:pt-14">
          <div className="mx-auto flex w-full max-w-[600px] flex-col items-start gap-4">
            {offline ? <p className="text-sm text-steel">Wymaga połączenia</p> : null}
            {tasks.status !== "error" ? <QuestionSkeleton /> : refusal ? <LimitLine refusal={refusal} /> : <DataErrorLine onRetry={tasks.retry} />}
            {refusal && answered ? <Button onClick={finish}>Zakończ trening</Button> : null}
          </div>
        </div>
      </div>
    );
  }

  const explain = () => {
    // The task's stored explanation, as the tutor card's own line: no AI call and no study session (E6 decision (a)).
    markExplained(practice.id, question.id);
    setExplained((current) => ({ ...current, [question.id]: true }));
  };
  const another = () => {
    // One more question today, in a review too: the plan's daily limit first (lib/dashboard/limits.ts).
    if (offline) return;
    const local = practiceRefusal(getState(), { count: 1, added: true });
    if (local) return notifyLimit(local);
    // A CKE task: the bank's next official task on the same concept or topic (add_session_task), never an invented one.
    if (question.cke && BANK_ON) {
      addBankSimilar(practice, question.id)
        .then((next) => {
          if (!next) return notify("Na ten temat nie mam już innego przykładu.", "error");
          insertQuestionAfter(practice.id, question.id, next.id, next.sessionTaskId);
          void refreshPracticeUsage();
          notify("Dodałem podobne zadanie — będzie następne.");
        })
        .catch((error: unknown) => {
          // The server's daily limit (add_session_task): the calm line, and the practice goes on.
          const refusal = refusalFromError(error, getState().plan);
          if (refusal) notifyLimit(refusal);
          else failed("Nie udało się wczytać zadań. Spróbuj ponownie.");
        });
      return;
    }
    if (addSimilarQuestion(practice.id, question.id)) notify("Dodałem podobne zadanie — będzie następne.");
    else notify("Na ten temat nie mam już innego przykładu.", "error");
  };
  const hint = () => {
    const n = shownHints + 1;
    if (n > 3 || sending || offline) return;
    setSending(true);
    dataSource
      .getHint({ sessionTaskId: sessionTaskIdOf(practice.id, question.id), n: n as 1 | 2 | 3 })
      .then(
        () => revealHint(practice.id, question.id, n),
        () => failed("Nie udało się wczytać podpowiedzi."),
      )
      .finally(() => setSending(false));
  };

  const isExplained = !!(explained[question.id] || answer?.ai);
  const canHint = !test && !answer && assist.hints && maxHints > 0;
  const thread = chat.id ? state.chats.find((candidate) => candidate.id === chat.id) : undefined;
  // A CKE task draws its Markdown, maths and figures; a sample task keeps its plain text.
  const changeDraft = (value: string) => {
    setDrafts((current) => ({ ...current, [question.id]: value }));
    window.clearTimeout(draftTimer.current);
    draftTimer.current = window.setTimeout(() => savePracticeDraft(practice.id, question.id, value), 400);
  };
  // A CKE answer written into the printed blanks: one line per blank, in the answer form's order.
  const gaps = question.cke?.gaps;
  const gapValues = draft.split("\n");
  const render = ckeRenderText(
    question,
    gaps
      ? (at) => (
          <GapInput
            label={gaps.labels[at] ?? null}
            value={gapValues[at] ?? ""}
            locked={!!answer && !test}
            onChange={(text) => changeDraft(gaps.labels.map((_, index) => (index === at ? text.replace(/\n/g, " ") : (gapValues[index] ?? ""))).join("\n"))}
          />
        )
      : undefined,
  );
  const wanted = question.formulas ?? [];

  const prev = (
    <button type="button" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Poprzednie pytanie" title="Poprzednie pytanie" className="-ml-1.5 mr-0.5 grid size-7 shrink-0 place-items-center rounded-md text-steel outline-none transition-colors hover:bg-paper-mist hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50 disabled:pointer-events-none disabled:opacity-40">
      <ArrowLeft className="size-4" strokeWidth={2} aria-hidden />
    </button>
  );
  const finishTest = async () => {
    // The last answer is saved before the test is handed in: finish_session grades what the server holds, and a save
    // still in flight was graded as unanswered (5b, 14 Dec 2026).
    if (canSubmit(question, value) && value !== answer?.value && !(await record(question, value, 0))) return;
    const left = practice.questionIds.filter((id) => !practice.answers[id] && !(id === question.id && canSubmit(question, value))).length;
    if (left) setConfirmFinish(true);
    else finish();
  };
  // dub's Continue: the step's one black button, right under what it acts on.
  const action = test ? (
    index < total - 1 ? (
      <NeedsConnection className="flex w-full rounded-lg">
        <Button size="lg" className="w-full" shortcut={keys ? "↵" : undefined} onClick={submit} disabled={offline}>
          Dalej
        </Button>
      </NeedsConnection>
    ) : (
      <NeedsConnection className="flex w-full rounded-lg">
        <Button size="lg" className="w-full" onClick={finishTest} disabled={offline}>
          Zakończ test
        </Button>
      </NeedsConnection>
    )
  ) : !answer ? (
    <NeedsConnection className="flex w-full rounded-lg">
      <Button size="lg" className="w-full" shortcut={keys && canCheck && !offline ? "↵" : undefined} onClick={submit} disabled={!canCheck || offline}>
        Sprawdź
      </Button>
    </NeedsConnection>
  ) : index < total - 1 ? (
    <Button size="lg" className="w-full" shortcut={keys ? "↵" : undefined} onClick={() => go(index + 1)}>
      {answer.correct ? "Następne pytanie" : "Rozumiem, dalej"}
    </Button>
  ) : (
    <NeedsConnection className="flex w-full rounded-lg">
      <Button size="lg" className="w-full" shortcut={keys ? "↵" : undefined} onClick={() => (answered < total ? setConfirmFinish(true) : finish())} disabled={offline}>
        Zakończ trening
      </Button>
    </NeedsConnection>
  );

  return (
    <div className="relative min-h-dvh bg-white">
      {header}

      {/* dub's onboarding backdrop under the header — the fading grid and the aurora, in the subject's colour alone: the screen's one frost. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 top-14 isolate overflow-hidden">
        <PageGrid />
        {/* The dark theme keeps the grid alone: no coloured glow on black. */}
        <PageGlow tint={SUBJECT_HUE[question.subject]} className="[html[data-dashboard-theme=dark]_&]:hidden" />
      </div>

      <div className="relative px-4 pb-16 pt-10 sm:px-6 sm:pt-14">
        {/* One narrow column on the page — the line of context, the task as the step's heading, the answer, the one black button and the quiet one under it. */}
        <section key={question.id} aria-label={`Pytanie ${index + 1}`} className="mx-auto flex w-full max-w-[600px] flex-col motion-safe:animate-rise [--offset:10px] [animation-duration:300ms]">
          <QuestionHeader
            pointsHidden={pointsHidden}
            question={question}
            lead={prev}
            extra={
              <>
                <button type="button" onClick={() => {
                    scratchAsked.current = !scratchOpen;
                    setScratchShown((current) => ({ ...current, [questionId]: !scratchOpen }));
                  }} aria-pressed={scratchOpen} className={cn("inline-flex items-center gap-1.5 rounded-md outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50", scratchOpen ? "text-charcoal" : "text-steel")}>
                  <PenLine className="size-3.5" strokeWidth={1.75} aria-hidden />
                  <span className="sr-only sm:not-sr-only">Brudnopis</span>
                </button>
                <TaskReport question={question} sessionId={practice.id} />
                {formulaIds.length && !e8 && practice.setup?.formulas !== "hidden" ? (
                  <>
                    <button type="button" onClick={() => setFormulasOpen(true)} aria-haspopup="dialog" aria-expanded={formulasOpen} className="inline-flex items-center gap-1.5 rounded-md text-steel outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
                      <Sigma className="size-3.5" strokeWidth={1.75} aria-hidden />
                      <span className="sr-only sm:not-sr-only">Wzory</span>
                    </button>
                    {/* The CKE sheet in the side panel, this question's sections first. */}
                    <Sheet open={formulasOpen} onClose={() => setFormulasOpen(false)} title="Wybrane wzory matematyczne" bar>
                      <FormulaSheet wanted={[...new Set(wanted.map((id) => FORMULA_SECTION[id]))]} />
                    </Sheet>
                  </>
                ) : null}
              </>
            }
          />

          <ProtectedContent className="mt-5">
            <QuestionBody question={question} heading pointsHidden={pointsHidden} renderText={render} />
          </ProtectedContent>
          {workings ? (
            <div className="mt-6">
              <Workings ownerId={practice.id} question={question} scratch={work} locked={!!answer && !test} />
              {workings === "work" ? answer && !test ? <ProtectedContent><KeyLine question={question} value={answer.value} renderText={render} /></ProtectedContent> : <AnswerLine value={draft} onChange={changeDraft} onEnter={submit} locked={!!answer && !test} /> : null}
            </div>
          ) : (
            <ProtectedContent className="mt-6">
              <AnswerInput
                question={question}
                practice
                value={draft}
                onChange={changeDraft}
                onSubmit={submit}
                result={test || !answer ? undefined : answer}
                locked={!!answer && !test}
                renderText={render}
              />
              <CkeOptionNotes question={question} renderText={render} />
            </ProtectedContent>
          )}
          {scratchOpen ? (
            <div ref={scratchPaper} className="relative mt-4 scroll-mt-4 motion-safe:animate-rise [--offset:6px] [animation-duration:250ms]">
              {/* On a phone the tools sit in a row of their own above the paper (label left, tools right); from 640px they float over its top right corner. */}
              <div className="mb-2 flex items-center gap-3 sm:contents">
                <span className="shrink-0 text-[11px] text-steel sm:hidden">Brudnopis</span>
                <span className="scrollbar-hide ml-auto flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-lg border border-ash bg-white p-0.5 shadow-sm sm:absolute sm:right-2 sm:top-2 sm:z-10 [html[data-dashboard-theme=dark]_&]:bg-[#1c1c1c]">
                  <ScratchTools tool={pen} onTool={setPen} size={eraserSize} onSize={setEraserSize} color={penColor} onColor={setPenColor} scratch={scratch} />
                </span>
              </div>
              <Scratchpad strokes={scratch.strokes} write={scratch.write} tool={pen} size={eraserSize} color={penColor} height={wideScratch ? 280 : 220} phoneLabel={false} />
            </div>
          ) : null}

          {/* The hints asked for, as quiet lines under the answer — before the check only. */}
          {!test && !answer && shownHints ? (
            <ol aria-label="Podpowiedzi" className="mt-4 flex flex-col gap-2 select-none" onCopy={(event) => event.preventDefault()}>
              {question.hints.slice(0, shownHints).map((line, at) => (
                <li key={at} className="flex items-start gap-2 text-pretty text-sm text-steel motion-safe:animate-rise [--offset:4px]">
                  <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-fog" strokeWidth={1.75} aria-hidden />
                  {render ? <span className="min-w-0">{render(line)}</span> : line}
                </li>
              ))}
            </ol>
          ) : null}

          {answer && !test ? <SolutionsLine solutions={solutions} className="mt-6" /> : null}
          {/* Once checked: after a miss the explanation, directly under the answer; after a right answer the green line and the same card folded. */}
          {answer && !test && workings ? (
            // Obliczenia: the student marks the work against the task's CKE levels; the explanation stays open under it, whatever they pick.
            <ProtectedContent className="mt-6 flex flex-col gap-4">
              <SelfMark question={question} answer={answer} onMark={(points, parts) => selfMarkPractice(practice.id, question.id, points, parts)} renderText={render} />
              <Explanation question={question} result={{ ...answer, pending: true }} renderText={render} criteria={false} />
            </ProtectedContent>
          ) : answer && !test && question.cke && question.kind === "open" && (answer.pending || answer.self) ? (
            // Any other CKE open answer (an essay, a short written answer): marked against CKE's criteria, the explanation under it.
            <ProtectedContent className="mt-6 flex flex-col gap-4">
              <SelfMark question={question} answer={answer} onMark={(points, parts) => selfMarkPractice(practice.id, question.id, points, parts)} renderText={render} />
              <Explanation question={question} result={answer} renderText={render} criteria={false} />
            </ProtectedContent>
          ) : answer && !test ? (
            <ProtectedContent className="mt-6 flex flex-col gap-4">
              {answer.correct ? <Verdict question={question} result={answer} /> : <Explanation question={question} result={answer} renderText={render} />}
              {/* An open answer, marked criterion by criterion (Pro); on Free the same card behind the one gating pattern — the score above stays. */}
              {question.kind === "open" ? <Assessment question={question} value={answer.value} locked={state.plan === "free"} /> : null}
              {answer.correct ? <SolutionFold question={question} result={answer} renderText={render} /> : null}
            </ProtectedContent>
          ) : null}
          {test ? (
            <p className="mt-5 flex items-center gap-2 text-sm tabular-nums text-steel">
              {answer ? <Check className="size-4 text-charcoal" strokeWidth={2} aria-hidden /> : null}
              {answer ? "Odpowiedź zapisana" : `${total - answered} bez odpowiedzi`}
            </p>
          ) : null}

          {/* On a phone the button rides the bottom of the screen, as dub's mobile steps do. */}
          <div className="sticky bottom-0 z-20 -mx-4 mt-6 bg-gradient-to-t from-white from-70% to-transparent px-4 pb-4 pt-3 sm:static sm:mx-0 sm:bg-none sm:p-0 [html[data-dashboard-theme=dark]_&]:from-[#111111]">{action}</div>
          {canHint ? (
            <NeedsConnection className="mt-4 flex w-full rounded-lg">
              <LaterButton className={offline ? undefined : "mt-4"} onClick={hint} disabled={shownHints >= maxHints || offline}>
                {shownHints ? (shownHints >= maxHints ? `Podpowiedź ${maxHints} z ${maxHints}` : `Podpowiedź ${shownHints + 1} z ${maxHints}`) : "Poproś o podpowiedź"}
              </LaterButton>
            </NeedsConnection>
          ) : null}
          {answered === total && index < total - 1 ? (
            <NeedsConnection className="mt-4 flex w-full rounded-lg">
              <LaterButton className={offline ? undefined : "mt-4"} onClick={finish} disabled={offline}>
                Zakończ trening
              </LaterButton>
            </NeedsConnection>
          ) : null}

          {test ? null : (
            <TutorCard
              practiceId={practice.id}
              question={question}
              answer={answer}
              explained={isExplained}
              talk={help?.chat === "off" ? "off" : help?.chat === "after" && !answer ? "later" : "on"}
              onExplain={assist.explain ? explain : undefined}
              onSimilar={assist.similar ? another : undefined}
              thread={thread}
              chat={chat}
              setChat={setChat}
              stamps={stamps}
            />
          )}
        </section>
      </div>

      <ConfirmDialog
        open={confirmFinish}
        onClose={() => setConfirmFinish(false)}
        onConfirm={() => {
          setConfirmFinish(false);
          finish();
        }}
        title={test ? "Zakończyć test?" : "Zakończyć trening?"}
        description={`${plural(total - answered, "pytanie zostanie", "pytania zostaną", "pytań zostanie")} bez odpowiedzi i ${total - answered === 1 ? "będzie liczone" : "będą liczone"} jako błędne.`}
        confirmLabel="Zakończ"
      />
    </div>
  );
}

/* ── Finished ────────────────────────────────────────────────────────────── */

/** The finished training: the session's frame, then its report (practice/Report.tsx) — or, for the diagnostic quiz, a finish page (practice/Finish.tsx). */
function Completed({ practice }: { practice: Practice }) {
  return (
    <div className="min-h-dvh bg-white">
      <SessionHeader title={flowName(practice)}>
        <Link href="/dashboard" className={buttonClass("secondary", "sm")}>
          Zamknij
        </Link>
      </SessionHeader>
      {practice.origin === "diagnostic" ? <DiagnosticFinish practice={practice} /> : <TrainingReport practice={practice} />}
    </div>
  );
}
