"use client";

import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { BorderBeam } from "border-beam";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, ArrowUp, Check, ChevronLeft, ChevronRight, CircleSlash, Copy, Hash, ListChecks, LoaderCircle, Plus, Square, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { useDashboard, useDashboardDark } from "@/components/dashboard/DashboardShell";
import { keepReport, keptReports } from "@/components/dashboard/HelpDialogs";
import { FLOATING_GLASS, Popover } from "@/components/dashboard/Floating";
import { FEEDBACK_CONTROL, ReportFlag, ROW, Thanks, useFold, useThanks } from "@/components/dashboard/ReportFlag";
import { Chip, EXAM_TILE, UpgradeLink } from "@/components/dashboard/kit";
import { ContextMeter } from "@/components/dashboard/ai/ContextMeter";
import { NavIcon, type NavIconName } from "@/components/dashboard/NavIcon";
import { practiceAttachment, sittingAttachment } from "@/components/dashboard/ai/ask";
import { MenuItem, SubjectMark, buildProposal, useStudy } from "@/components/dashboard/pieces";
import { NO_MISTAKES } from "@/lib/dashboard/mistakes";
import { Button, buttonClass } from "@/components/dashboard/ui";
import { AgentFace } from "@/components/dashboard/ai/faces";
import { E8Icon } from "@/components/ui/E8Icon";
import { MaturaIcon } from "@/components/ui/MaturaIcon";
import { TextShimmer } from "@/components/ui/TextShimmer";
import { tasks, topicsCount } from "@/lib/dashboard/content";
import { SUBJECT_DATA, TOPICS } from "@/lib/dashboard/curriculum";
import { DIFFICULTY_LABEL, MODE_LABEL, limitMessage, runningSitting, SITTING_LINE, sessionOf, sessionsLeft, strengths, stepsStopped } from "@/lib/dashboard/engine";
import { PAPER_BY_ID, paperShortName } from "@/lib/dashboard/papers";
import { rowOf } from "@/lib/dashboard/bank/cke";
import { getQuestion, questionOf } from "@/lib/dashboard/bank";
import { restoreRunningSitting } from "@/lib/dashboard/data/source";
import { sendReport } from "@/lib/dashboard/report";
import { OPEN_SIMULATION, answerAsk, buildAllowed, createChat, getState, openStep, rateMessage, reportMessage, retryMessage, sendMessage, settleProposal, stopReply, tutorNote, useDashboardState } from "@/lib/dashboard/store";
import { DataErrorLine, ThreadSkeleton } from "@/components/dashboard/DashboardSkeleton";
import { useChatThread } from "@/lib/dashboard/chats";
import { keepLostDraft, NEXT_CHAT, takeLostDraft, tutorAnswering } from "@/lib/dashboard/ai/remote";
import { askTitle, pendingAsk, type PendingAsk } from "@/lib/dashboard/ai/asks";
import { isBareYes } from "@/lib/ai/permission";
import { tagsFor, testModeOn, type Tag } from "@/lib/ai/testTags";
import { CourseSteps, StepTasks } from "@/components/dashboard/ai/Course";
import { ReplyText } from "@/components/dashboard/ai/ReplyText";
import { stepOf } from "@/lib/dashboard/courses";
import { readableReply } from "@/lib/ai/replyMarkdown";
import { BANK_MODE } from "@/lib/dashboard/bankMode";
import type { Agent, Chat, ChatAttachment, ChatAttachmentKind, ChatMessage, ChatRequest, DashboardState, PracticeConfig, TutorAction } from "@/lib/dashboard/types";
import { cn } from "@/lib/cn";
import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { useOffline } from "@/lib/dashboard/connection";
import { NeedsConnection } from "@/components/dashboard/OfflineBanner";

/** Why the composer closed, in one short line: the session's messages used (the plan's cap), its context spent, or left. */
const ENDED_LINE = { asked: "To była ostatnia wiadomość w tej sesji.", full: "Kontekst rozmowy wykorzystany w 100%.", closed: "Ta sesja jest zakończona." } as const;
/*
 * A conversation with Korepetytor AI or one of the student's agents, drawn
 * as the landing page's agent window draws it (components/mockups/
 * AgentShowcase.tsx, after Grok Bot): the student's words in ink on the
 * right, the answers as plain prose on the page — as Claude and ChatGPT set
 * theirs — "cards" for what it did, and the rounded composer with the beam
 * riding it. The tutor's face stands once, beside its latest answer, rather
 * than repeated down the thread.
 *
 * An answer arrives the way an agent works: its steps tick off one by one
 * ("Czytam Twoje wyniki" → "Układam trening"), the face hops while it
 * works, then the text comes a few words at a time. Answers from before
 * this visit show whole, their steps folded into one line.
 *
 * A practice it built carries "Rozpocznij". Whatever the tutor wants to do
 * waits for "Zezwól" in the one pane over the composer (AI-core item 0); the
 * card in the thread only shows the details. A conversation is a study session: its first message
 * takes one of the day's sessions, and every message adds to its context
 * (the composer's ring); once full, the composer says so and offers a new one.
 */

/** An answer's type: body copy on the page, one step up from the UI around it. */
const PROSE = { full: "text-[15px] leading-[26px]", compact: "text-[14px] leading-[22px]" };

const STEP_MS = 520;

/**
 * Where a fresh answer is in its arrival: how many steps are done, and how
 * many words of the text are out. Answers already read come whole.
 */
function useArrival(message: ChatMessage, recent: boolean) {
  // Still being written as it appears is arriving too, however long the page took to open after the click ("Omów").
  const [fresh] = useState(recent || !!message.streaming);
  const steps = message.steps?.length ?? 0;
  // An empty reply (one still streaming, C13) has no words yet, so it waits in its "Myśli…" state.
  const words = useMemo(() => (message.text ? message.text.split(/(\s+)/) : []), [message.text]);
  const [stepsOut, setStepsDone] = useState(0);
  const [wordsOut, setShown] = useState(0);
  // An answer already read is whole whenever its words come (another tab's reply arrives after it is drawn).
  const stepsDone = fresh ? stepsOut : steps;
  const shown = fresh ? wordsOut : words.length;
  // A reply still streaming (C13) is never done: its words keep arriving, so the card and the row wait for the end.
  // Only a reply that arrived while this page was open: one cut off by a reload is left as saved, never "writing" forever.
  const streaming = !!message.streaming && fresh;
  // Stopped by the student: what came in shows at once, with nothing more typed out after the click.
  const stopped = !!message.stopped;
  useEffect(() => {
    if (!fresh || stopped) return;
    if (stepsDone < steps) {
      const timer = window.setTimeout(() => setStepsDone((value) => value + 1), STEP_MS);
      return () => window.clearTimeout(timer);
    }
    if (shown < words.length) {
      // A streamed reply's first words go out at once: each new chunk re-runs this effect, so a longer first pause would never end.
      const timer = window.setTimeout(() => setShown((value) => Math.min(words.length, value + 3)), shown === 0 && !streaming ? (steps ? 260 : 600) : 26);
      return () => window.clearTimeout(timer);
    }
  }, [fresh, stepsDone, steps, shown, words.length, streaming, stopped]);
  if (stopped) return { fresh, stepsDone: steps, text: message.text, writing: false, waiting: streaming && !message.text, done: !streaming };
  return { fresh, stepsDone, text: words.slice(0, shown).join(""), writing: (shown > 0 && shown < words.length) || (streaming && shown > 0), waiting: shown === 0 && (words.length > 0 || streaming || stepsDone < steps), done: shown >= words.length && stepsDone >= steps && !streaming };
}

/** What the tutor is doing while a tool runs, in the place of "Myśli…". */
const TOOL_LINE: Record<string, string> = {
  get_topic_guide: "Sprawdzam wymagania CKE",
  get_student_summary: "Czytam Twoje wyniki",
  request_history: "Czytam Twoją historię nauki",
  get_task_help: "Czytam zadanie",
  propose_training: "Dobieram zadania CKE",
  propose_course: "Układam kurs",
  propose_roadmap_change: "Przeglądam roadmapę",
  save_memory: "Przygotowuję notatkę",
};

/**
 * The agent's steps: live while it works, folded into one line once read.
 * Unfolded they are a quiet record, not controls — a hairline down the
 * left, a grey tick per step, the words in the page's secondary grey — and
 * nothing in them answers the pointer or can be selected.
 */
function Steps({ steps, done, live }: { steps: string[]; done: number; live: boolean }) {
  const [open, setOpen] = useState(false);
  if (!steps.length) return null;
  const shown = steps.slice(0, Math.min(steps.length, done + 1));
  const list = (
    <ol className="relative flex cursor-default select-none flex-col gap-1.5">
      {shown.length > 1 ? <span aria-hidden className="absolute bottom-2.5 left-2 top-2.5 w-px bg-ash" /> : null}
      {shown.map((step, index) => {
        const current = index === done && live;
        return (
          <li key={step} className="relative flex animate-nudge-in items-center gap-2 text-[13px] leading-5 [--nudge-y:3px]">
            {/* A 16px circle on a 1.5px smoke edge; done, it fills soft blue with an electric-blue tick (token twins in dark). */}
            <span aria-hidden className={cn("grid size-4 shrink-0 place-items-center rounded-full border-[1.5px]", current ? "border-smoke bg-white" : "border-transparent bg-soft-blue")}>
              {current ? <span className="size-1.5 animate-pulse rounded-full bg-silver" /> : <Check className="size-2.5 text-electric-blue" strokeWidth={3} />}
            </span>
            {current ? <TextShimmer className="font-normal">{step}…</TextShimmer> : <span className="text-fog">{step}</span>}
          </li>
        );
      })}
    </ol>
  );
  if (live || done < steps.length) return <div className="mb-2.5">{list}</div>;
  return (
    <div className="mb-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="inline-flex select-none items-center gap-1.5 rounded-md text-[12.5px] text-fog outline-none transition-colors hover:text-steel focus-visible:ring-2 focus-visible:ring-black/50">
        <ListChecks className="size-3.5" strokeWidth={1.75} aria-hidden />
        {steps.length === 1 ? steps[0] : `${steps.length} ${steps.length < 5 ? "kroki" : "kroków"}`}
        <ChevronRight className={cn("size-3 transition-transform duration-150", open && "rotate-90")} aria-hidden />
      </button>
      {open ? <div className="mt-2 motion-safe:animate-nudge-in [--nudge-y:-2px]">{list}</div> : null}
    </div>
  );
}

/**
 * Copy, as ChatGPT and Claude do it: no toast — the glyph itself turns into
 * a tick where it stands, and turns back once the pointer (or focus) leaves.
 */
function CopyButton({ text }: { text: string }) {
  const { notify } = useDashboard();
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const reset = () => {
    window.clearTimeout(timer.current);
    setCopied(false);
  };
  return (
    <button
      type="button"
      aria-label={copied ? "Skopiowano" : "Kopiuj odpowiedź"}
      onPointerLeave={reset}
      onBlur={reset}
      onClick={async (event) => {
        const touch = (event.nativeEvent as PointerEvent).pointerType === "touch";
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          // A finger never "leaves", so on touch the tick goes back by itself.
          if (touch) timer.current = window.setTimeout(() => setCopied(false), 1600);
        } catch {
          notify("Nie udało się skopiować.", "error");
        }
      }}
      className="relative grid size-6 place-items-center rounded-md text-fog outline-none transition-colors hover:bg-paper-mist hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50"
    >
      {/* The two glyphs cross over slowly, the arriving one a beat behind the leaving one, so it reads as one mark changing. */}
      <Copy className={cn("absolute size-3.5 transition-[opacity,transform,filter] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none", copied ? "scale-[0.6] opacity-0 blur-[3px]" : "scale-100 opacity-100 blur-0 delay-[80ms]")} strokeWidth={1.75} aria-hidden />
      <Check className={cn("absolute size-3.5 text-charcoal transition-[opacity,transform,filter] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none", copied ? "scale-100 opacity-100 blur-0 delay-[80ms]" : "scale-[0.6] opacity-0 blur-[3px]")} strokeWidth={2} aria-hidden />
      <span aria-live="polite" className="sr-only">
        {copied ? "Skopiowano odpowiedź" : ""}
      </span>
    </button>
  );
}


/** For useSyncExternalStore reads of this browser's storage, which nothing here changes from outside. */
function subscribeToNothing() {
  return () => {};
}

/** A report about an answer, by the server's ids for its conversation and itself. */
const sendAnswerReport = (chatId: string, message: ChatMessage, reason: string) =>
  sendReport({ kind: "answer", reason, page: window.location.pathname, chatId: getState().chats.find((chat) => chat.id === chatId)?.remoteId ?? null, messageId: message.serverId ?? null });

/**
 * A reply's feedback beside Copy, as ChatGPT and Claude set theirs: thumbs
 * up and down, and a flag to report a problem — one click on why. Nothing
 * else opens behind them. Whichever is used folds away, a short thank-you
 * takes its place and fades, so a reply keeps its thumbs and flag only
 * until they have been used.
 */
function ReplyFeedback({ chatId, message }: { chatId: string; message: ChatMessage }) {
  const fold = useFold();
  const [thanks, setThanks] = useThanks();

  return (
    <AnimatePresence initial={false}>
      {message.feedback ? null : (
        <motion.span key="thumbs" exit={fold} transition={{ duration: 0.16 }} className="flex items-center gap-1">
          {(["up", "down"] as const).map((value) => {
            const Icon = value === "up" ? ThumbsUp : ThumbsDown;
            return (
              <button
                key={value}
                type="button"
                aria-label={value === "up" ? "Dobra odpowiedź" : "Słaba odpowiedź"}
                onClick={() => {
                  rateMessage(chatId, message.id, value);
                  setThanks("Dziękujemy za ocenę");
                }}
                className={FEEDBACK_CONTROL}
              >
                <Icon className="size-3.5" strokeWidth={1.75} aria-hidden />
              </button>
            );
          })}
        </motion.span>
      )}
      {message.reported ? null : (
        <motion.span key="report" exit={fold} transition={{ duration: 0.16 }} className="flex">
          <ReportFlag
            id={message.id}
            onReport={async (reason) => {
              const failed = await sendAnswerReport(chatId, message, reason);
              if (failed) return failed;
              reportMessage(chatId, message.id, reason);
              setThanks("Dziękujemy za zgłoszenie");
              return null;
            }}
          />
        </motion.span>
      )}
      {thanks ? <Thanks>{thanks}</Thanks> : null}
    </AnimatePresence>
  );
}

/**
 * A practice's tutor line keeps only the flag, at the line's right edge: it
 * shows on hover or focus as the thread's row does (always on touch) and
 * reserves no height, so the lines keep their even rhythm. A line from the
 * thread is reported into it; the practice's own lines (hints, warnings) are
 * kept with the help reports. Once reported, the flag folds into the same
 * thank-you and doesn't come back.
 */
function LineReport({ chatId, message }: { chatId: string; message: ChatMessage }) {
  const fold = useFold();
  const [thanks, setThanks] = useThanks();
  // A local line's report lives in this browser's help reports: read on the client only (none on the server), and marked at once when sent here.
  const stored = useSyncExternalStore(subscribeToNothing, () => !!message.local && keptReports().some((report) => report.messageId === message.id), () => false);
  const [kept, setKept] = useState(false);
  const reported = message.local ? stored || kept : !!message.reported;
  return (
    <span className="relative flex w-6 shrink-0 justify-end opacity-100 transition-opacity sm:opacity-0 sm:group-hover/message:opacity-100 sm:focus-within:opacity-100 sm:has-[[data-state=open]]:opacity-100 sm:has-[[role=status]]:opacity-100">
      <AnimatePresence initial={false}>
        {reported ? null : (
          <motion.span key="report" exit={fold} transition={{ duration: 0.16 }} className="flex">
            <ReportFlag
              id={message.id}
              onReport={async (reason) => {
                const failed = await sendAnswerReport(chatId, message, reason);
                if (failed) return failed;
                if (message.local) {
                  keepReport({ category: "ai-answer", text: reason, page: window.location.pathname, messageId: message.id });
                  setKept(true);
                } else reportMessage(chatId, message.id, reason);
                setThanks("Dziękujemy za zgłoszenie");
                return null;
              }}
            />
          </motion.span>
        )}
        {thanks ? <Thanks className="absolute right-0 top-0 h-6 whitespace-nowrap rounded-md bg-white shadow-subtle ring-1 ring-ash">{thanks}</Thanks> : null}
      </AnimatePresence>
    </span>
  );
}

/** A card in the thread, the landing window's "Computer" block: a title over its white body. */
function ThreadCard({ title, children, footer }: { title: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="mt-2 w-full max-w-[460px] rounded-2xl bg-paper-mist p-2.5">
      <p className="px-1.5 pb-2 pt-0.5 text-[13px] font-semibold text-charcoal">{title}</p>
      <div className="overflow-hidden rounded-xl border border-ash bg-white">
        {children}
        {footer ? <div className="flex items-center justify-end gap-2 border-t border-ash bg-canvas-muted/60 px-3 py-2">{footer}</div> : null}
      </div>
    </div>
  );
}

function Verdict({ state }: { state: ChatRequest["state"] }) {
  return state === "done" ? (
    <span className="mr-auto inline-flex items-center gap-1.5 text-xs font-medium text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]">
      <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
      Zatwierdzone
    </span>
  ) : (
    <span className="mr-auto inline-flex items-center gap-1.5 text-xs font-medium text-fog">
      <CircleSlash className="size-3.5" strokeWidth={2} aria-hidden />
      Odrzucone
    </span>
  );
}

/** One line of a proposed change, as a diff reads: + adds, − removes, → moves or marks. */
function ChangeLine({ sign, children }: { sign: "+" | "−" | "→"; children: React.ReactNode }) {
  return (
    <div className={cn("flex items-start gap-2.5 px-3 py-2.5 font-geist-mono text-[12.5px] leading-5", sign === "+" ? "bg-[#f0fdf4] [html[data-dashboard-theme=dark]_&]:bg-[#22c55e]/10 text-[#166534] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]" : sign === "−" ? "bg-[#fef2f2] [html[data-dashboard-theme=dark]_&]:bg-[#ef4444]/10 text-[#991b1b] [html[data-dashboard-theme=dark]_&]:text-[#f87171]" : "text-charcoal")}>
      {/* Wide enough for "→" too, so it never runs into the text (C6, 2026-11-20). */}
      <span aria-hidden className="w-3.5 shrink-0 text-center font-semibold">
        {sign}
      </span>
      <span className="min-w-0 flex-1 font-sans text-[13px]">{children}</span>
    </div>
  );
}

/** A plan change in words, as its card's line reads it — and as Copy writes it out. */
function changeOf(action: TutorAction): { sign: "+" | "−" | "→"; text: string } {
  const name = (topicId: string) => TOPICS[topicId]?.name ?? topicId;
  switch (action.type) {
    case "mark_topic":
      return { sign: "→", text: `„${name(action.topicId)}” — opanowany` };
    case "add_topic":
      return { sign: "+", text: `„${name(action.topicId)}” na roadmapie` };
    case "remove_topic":
      return { sign: "−", text: `„${name(action.topicId)}” z roadmapy` };
    case "remove_chapter":
      return { sign: "−", text: `Cały dział (${topicsCount(action.topicIds.length)})` };
    case "prioritize":
      return { sign: "→", text: `„${action.topicIds.map(name).join(", ")}” na początek kolejki` };
    default:
      return { sign: "→", text: "Inny profil egzaminu" };
  }
}

/**
 * The whole reply as plain text, for Copy: its words (formulas as typed by
 * hand, no marks), then what its card shows — the training with its facts, or the
 * change with the verdict once given, or the memory note — so nothing the
 * tutor answered is left behind.
 */
function replyText(message: ChatMessage) {
  const parts = message.text ? [readableReply(message.text)] : [];
  for (const request of message.actions ?? []) {
    const { action, state } = request;
    if (action.type === "remember") parts.push(`Notatka: ${action.text}`, ...(state === "declined" ? ["Odrzucone"] : state === "done" && !action.failed ? ["Zapisano w pamięci"] : []));
    else if (action.type === "course") parts.push([`Kurs: ${action.course.title}`, ...action.course.steps.map((step, index) => `${index + 1}. ${step.title}`)].join("\n"), ...(state === "declined" ? ["Odrzucone"] : []));
    else if (action.type === "simulation") parts.push(`Symulacja: ${action.paper.title}`, ...(state === "declined" ? ["Odrzucone"] : []));
    else if (action.type === "create_practice") {
      const { config } = action;
      parts.push(`Trening: ${config.title}\n${[tasks(config.count), DIFFICULTY_LABEL[config.difficulty], MODE_LABEL[config.mode]].join(" · ")}`);
      if (state === "declined") parts.push("Odrzucone");
    } else {
      const change = changeOf(action);
      parts.push(`${action.type === "switch_profile" ? "Profil egzaminu" : "Zmiana w roadmapie"}:\n${change.sign} ${change.text}`);
      if (state === "done") parts.push("Zatwierdzone");
      else if (state === "declined") parts.push("Odrzucone");
    }
  }
  return parts.join("\n\n");
}

/**
 * Where a thread is set into the training builder (Nowy trening › Korepetytor
 * AI), allowing a proposed training is the builder's: the pane takes its
 * label ("Rozpocznij trening") and its action (start the practice now).
 * Everywhere else there is no provider and the card builds it once allowed.
 */
export const ProposalContext = createContext<{ label: string; onAccept: (config: PracticeConfig, chatId: string) => void | Promise<void>; /** The accepted practice is being started. */ busy?: boolean } | null>(null);

/** A paper's start dialog. */
const simulationHref = (slug: string) => `/dashboard/simulations?paper=${encodeURIComponent(slug)}`;

/** Proposals being built through the bank right now, so a remount or a second click never builds one twice. */
const building = new Set<string>();

function ActionCard({ chat, message, request }: { chat: Chat; message: ChatMessage; request: ChatRequest }) {
  const chatId = chat.id;
  const asked = request.action;
  const { practices } = useDashboardState();
  // Allowed and built on another device: the training itself came with the history, so the card opens it, never builds a second one.
  const elsewhere =
    asked.type === "create_practice" && !asked.practiceId && asked.autoStart === undefined && request.state === "done"
      ? practices.findLast((practice) => practice.origin === "ai" && practice.subject === asked.config.subject && practice.title === asked.config.title && Date.parse(practice.createdAt) >= Date.parse(message.at))?.id
      : undefined;
  const action: TutorAction = elsewhere && asked.type === "create_practice" ? { ...asked, practiceId: elsewhere } : asked;
  const { state } = request;
  const { notify, notifyLimit } = useDashboard();
  const proposal = useContext(ProposalContext);
  const builder = proposal && action.type === "create_practice" ? proposal : null;
  const bankBuild = async () => {
    if (action.type !== "create_practice" || building.has(message.id)) return;
    building.add(message.id);
    const built = await buildProposal(action.config, "ai", "Z rozmowy");
    building.delete(message.id);
    if (built.outcome === "started") {
      settleProposal(chatId, message.id, built.id);
      notify("Trening czeka w Materiałach.");
      return;
    }
    settleProposal(chatId, message.id, null);
    if (built.outcome === "no_tasks") tutorNote(chatId, "Nie mam jeszcze zadań dla tych ustawień. Spróbuj innego tematu.");
    else if (built.outcome === "no_mistakes") tutorNote(chatId, NO_MISTAKES);
    else if (built.outcome === "limit") notifyLimit(built.refusal);
    else notify("Nie udało się wczytać zadań. Spróbuj ponownie.", "error");
  };
  // Allowed: built through start_session (pieces `buildProposal`), never by the store's local picker, and never started on
  // its own. It waits in Materiały (and on this card) until the student opens it.
  const autoStart = BANK_MODE && action.type === "create_practice" && !!action.autoStart && !action.practiceId && state === "done";
  useEffect(() => {
    if (autoStart) void bankBuild();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per proposal; `building` guards repeats
  }, [autoStart]);

  if (action.type === "course")
    return (
      <ThreadCard title={`Kurs: ${action.course.title}`} footer={state === "declined" ? <Verdict state={state} /> : null}>
        <CourseSteps chat={chat} message={message} course={action.course} allowed={state === "done"} />
      </ThreadCard>
    );

  if (action.type === "remember") {
    if (state !== "done" || action.failed)
      return (
        <ThreadCard title="Notatka do Pamięci AI" footer={state === "pending" ? null : state === "declined" ? <Verdict state={state} /> : <span className="mr-auto text-xs font-medium text-fog">Pamięć AI jest pełna</span>}>
          <p className="px-3 py-2.5 text-pretty text-[13px] leading-5 text-charcoal">{action.text}</p>
        </ThreadCard>
      );
    return (
      <Link href="/dashboard/tutor/memory" className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-ash bg-white py-1 pl-2 pr-2.5 text-xs text-steel outline-none transition-colors hover:border-smoke hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
        <Check className="size-3.5 text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]" strokeWidth={2.5} aria-hidden />
        Zapisano w pamięci
        <ArrowRight className="size-3" aria-hidden />
      </Link>
    );
  }

  if (action.type === "simulation")
    return (
      <ThreadCard
        title="Symulacja"
        footer={
          state === "pending" ? null : state === "declined" ? (
            <Verdict state={state} />
          ) : action.failed ? (
            <span className="mr-auto text-xs font-medium text-fog">Niedostępna</span>
          ) : (
            <Link href={simulationHref(action.paper.slug)} className={buttonClass("secondary", "xs")}>
              Otwórz arkusz
            </Link>
          )
        }
      >
        <div className="flex items-center gap-3 px-3 py-3">
          <SubjectMark subject={action.paper.subject} size="lg" />
          <span className="min-w-0 flex-1">
            <span className="block text-pretty text-[14px] font-medium text-charcoal">{action.paper.title}</span>
            <span className="mt-1.5 flex flex-wrap gap-1">
              <Chip>{action.paper.minutes} min</Chip>
              <Chip>{action.paper.points} pkt</Chip>
            </span>
          </span>
        </div>
      </ThreadCard>
    );

  if (action.type === "create_practice") {
    const { config } = action;
    return (
      <ThreadCard
        title="Trening"
        footer={
          action.practiceId ? (
            <>
              <Link href={`/dashboard/training/${action.practiceId}`} className={buttonClass("ghost", "xs")}>
                Szczegóły
              </Link>
              <Link href={`/dashboard/training/session/${action.practiceId}`} className={buttonClass("primary", "xs")}>
                Rozpocznij
              </Link>
            </>
          ) : state === "declined" ? (
            <Verdict state={state} />
          ) : state === "pending" ? null : autoStart ? (
            <TextShimmer className="mr-auto text-xs font-medium">Układam trening…</TextShimmer>
          ) : (
            // Allowed, but not built (the bank didn't answer, or had no tasks): the permission stands.
            <button type="button" onClick={() => (builder && action.type === "create_practice" ? void builder.onAccept(action.config, chatId) : buildAllowed(chatId, message.id))} disabled={builder?.busy} aria-busy={builder?.busy} className={buttonClass("secondary", "xs")}>
              {builder?.busy ? <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
              {builder ? builder.label : "Ułóż trening"}
            </button>
          )
        }
      >
        <div className="flex items-center gap-3 px-3 py-3">
          <SubjectMark subject={config.subject} size="lg" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-medium text-charcoal">{config.title}</span>
            <span className="mt-1.5 flex flex-wrap gap-1">
              <Chip>{tasks(config.count)}</Chip>
              <Chip>{DIFFICULTY_LABEL[config.difficulty]}</Chip>
              <Chip>{MODE_LABEL[config.mode]}</Chip>
            </span>
          </span>
        </div>
      </ThreadCard>
    );
  }

  const change = changeOf(action);
  const line = <ChangeLine sign={change.sign}>{change.text}</ChangeLine>;

  return (
    <ThreadCard title={action.type === "switch_profile" ? "Profil egzaminu" : "Zmiana w roadmapie"} footer={state === "pending" ? null : <Verdict state={state} />}>
      {line}
    </ThreadCard>
  );
}

function AssistantMessage({ chat, message, agent, fresh: recent, last, face, faceless = false, onSuggest, compact, bubble }: { chat: Chat; message: ChatMessage; agent: Agent | null; fresh: boolean; last: boolean; face: boolean; faceless?: boolean; onSuggest: (text: string) => void; compact: boolean; bubble: boolean }) {
  const { fresh, stepsDone, text, waiting, writing, done } = useArrival(message, recent);
  const working = fresh && !done;
  const offline = useOffline();
  const state = useDashboardState();
  const steps = message.steps ?? [];
  const tool = message.tool ? TOOL_LINE[message.tool] : undefined;
  const step = done && !faceless ? stepOf(chat, message) : null;
  const rated = !bubble && !faceless && !message.local;
  return (
    <li id={`message-${message.id}`} className={cn("group/message flex scroll-mt-6 items-start", compact ? "gap-2.5" : "gap-3.5")}>
      {bubble || faceless ? null : <span className={cn("flex shrink-0 justify-center", compact ? "w-6" : "w-7")}>{face ? <AgentFace agent={agent} size={compact ? 24 : 28} state={working ? "working" : "default"} /> : null}</span>}
      <div className={cn("min-w-0 flex-1", compact ? "pt-px" : "pt-0.5")}>
        {bubble ? null : <Steps steps={steps} done={stepsDone} live={fresh && stepsDone < steps.length} />}
        {waiting ? (
          stepsDone >= steps.length ? (
            <div className="py-1">
              <TextShimmer className="text-[13px] font-normal">{tool ? `${tool}…` : steps.length ? "Piszę odpowiedź…" : "Myśli…"}</TextShimmer>
            </div>
          ) : null
        ) : (
          !text && !faceless ? null : <div className={cn(faceless && done && "flex items-start gap-2")}>
            <div className={cn("text-charcoal", faceless && done && "min-w-0 flex-1", compact ? PROSE.compact : PROSE.full, bubble && "w-fit max-w-full rounded-xl rounded-tl-[4px] bg-paper-mist px-3.5 py-2.5")}>
              <ReplyText text={text} arriving={!done} />
              {writing && !tool ? <span aria-hidden className="ml-0.5 inline-block h-3.5 w-1.5 translate-y-0.5 animate-pulse rounded-[1px] bg-silver" /> : null}
            </div>
            {/* A practice's line keeps only the flag, beside it (LineReport). */}
            {faceless && done ? <LineReport chatId={chat.id} message={message} /> : null}
          </div>
        )}
        {step ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <StepTasks course={step.course} at={step.at} n={step.n} primary />
            {/* Stopped or broken off: the step is written again, in this one's place. */}
            {step.whole || chat.messages.some((candidate) => candidate.streaming) ? null : (
              <button type="button" disabled={offline || stepsStopped(chat, state)} onClick={() => openStep(chat.id, step.serverId, step.n)} className={buttonClass("secondary", "xs")}>
                Napisz w całości
              </button>
            )}
          </div>
        ) : null}
        {done ? message.actions?.map((request) => <ActionCard key={request.id} chat={chat} message={message} request={request} />) : null}
        {/* Not in a practice's thread (faceless), where the row's reserved height would break the lines' even rhythm. */}
        {rated && !done && !waiting ? (
          // The row's place is kept while the words arrive, so nothing moves when it comes; a tool at work speaks in it.
          <div className="mt-1.5 flex h-6 items-center">{tool ? <TextShimmer className="text-[13px] font-normal">{`${tool}…`}</TextShimmer> : null}</div>
        ) : null}
        {done && rated ? (
          // The row shows on hover, and stays while its menu is open or a thank-you is being said.
          <div className="mt-1.5 flex h-6 items-center gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover/message:opacity-100 sm:focus-within:opacity-100 sm:has-[[data-state=open]]:opacity-100 sm:has-[[role=status]]:opacity-100">
            <CopyButton text={replyText(message)} />
            <ReplyFeedback chatId={chat.id} message={message} />
            <span className="cursor-default select-none text-[11px] tabular-nums text-silver">{new Date(message.at).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })}</span>
          </div>
        ) : null}
        {done && last && message.retry ? (
          <NeedsConnection className="mt-2 inline-flex">
            <Button variant="secondary" size="sm" disabled={offline} onClick={() => retryMessage(chat.id, message.id)}>
              Spróbuj ponownie
            </Button>
          </NeedsConnection>
        ) : null}
        {done && last && !bubble && message.suggestions?.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {message.suggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => onSuggest(suggestion)}
                className="rounded-full border border-ash bg-white px-3 py-1 text-[12.5px] text-slate outline-none transition-[border-color,background-color,color] duration-150 hover:border-smoke hover:bg-canvas-muted hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50"
              >
                {suggestion}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </li>
  );
}

const DAY = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long" });
const TIME = new Intl.DateTimeFormat("pl-PL", { hour: "2-digit", minute: "2-digit" });

/** "Dziś, 18:42" over the first message, as the landing window labels its thread. */
function dayLabel(iso: string) {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const day = date.toDateString() === today.toDateString() ? "Dziś" : date.toDateString() === yesterday.toDateString() ? "Wczoraj" : DAY.format(date);
  return `${day}, ${TIME.format(date)}`;
}

/**
 * The thread. Messages sent in this visit arrive; older ones show whole.
 * `scroller` is the element that scrolls it — the workspace's pane, or
 * the floating panel's body; without one the thread scrolls itself into
 * view. `bubbles` sets the replies in grey bubbles too, as dub's messages
 * do, for a thread that follows the tutor's own bubbles (a practice).
 */
export function MessageList({ chat, compact = false, bubbles = false, onSuggest, scroller, follow = "always", dated = true, faces = true }: { chat: Chat; compact?: boolean; bubbles?: boolean; onSuggest: (text: string) => void; scroller?: React.RefObject<HTMLElement | null>; /** "new": scroll only for a message arriving now, not on opening — for a thread set into a page (a practice). */ follow?: "always" | "new"; /** The day over the first message; off for a thread about one question. */ dated?: boolean; /** The tutor's face beside its latest reply, and the copy/feedback row under each; off where the face already heads the thread (a practice's tutor row). */ faces?: boolean }) {
  const state = useDashboardState();
  const agent = state.agents.find((candidate) => candidate.id === chat.agentId) ?? null;
  const [mountedAt] = useState(() => Date.now());
  const endRef = useRef<HTMLLIElement>(null);
  const count = chat.messages.length;
  const { failed, retry } = useChatThread(chat);
  const latest = chat.messages.findLastIndex((message) => message.role === "assistant");

  const seen = useRef(count);
  // Whether the thread keeps to its end: until the student scrolls up, and again once they are back at the end.
  const pinned = useRef(true);
  useEffect(() => {
    if (follow === "new" && count <= seen.current) return;
    seen.current = count;
    pinned.current = true;
    const node = scroller?.current;
    if (node) node.scrollTo({ top: node.scrollHeight, behavior: "smooth" });
    else endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [count, scroller, follow]);

  // A request's pane takes room from the thread: the reply it is about comes into view above it, wherever the student was.
  const ask = pendingAsk(chat);
  const asking = ask ? askKey(ask) : null;
  useEffect(() => {
    const node = scroller?.current;
    if (!node || !asking) return;
    pinned.current = true;
    node.scrollTo({ top: node.scrollHeight });
  }, [asking, scroller]);

  // Keeps the newest line in view while an answer is still arriving, and when the room under the thread changes (the
  // pane, a taller composer). Only an upward scroll lets go, so a smooth scroll on its way down still counts.
  useEffect(() => {
    const node = scroller?.current;
    const list = node?.querySelector("ol");
    if (!node || !list) return;
    let last = node.scrollTop;
    const onScroll = () => {
      const left = node.scrollHeight - node.scrollTop - node.clientHeight;
      if (left < 24) pinned.current = true;
      else if (node.scrollTop < last) pinned.current = false;
      last = node.scrollTop;
    };
    const observer = new ResizeObserver(() => {
      if (pinned.current) node.scrollTop = node.scrollHeight;
    });
    observer.observe(node);
    observer.observe(list);
    // The padding that keeps the thread clear of the dock is on the list's parent.
    if (list.parentElement && list.parentElement !== node) observer.observe(list.parentElement, { box: "border-box" });
    node.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", onScroll);
    };
  }, [scroller, count]);

  if (chat.unread && !count) return failed ? <DataErrorLine onRetry={retry} /> : <ThreadSkeleton />;
  return (
    <ol data-arrow-off="" className={cn("flex flex-col", compact ? "gap-5" : "gap-7")}>
      {compact ? null : (
        <li className="flex flex-col items-center pb-2 text-center">
          <AgentFace agent={agent} size={44} still />
          <p className="mt-3 text-[15px] font-semibold text-charcoal">{agent?.name ?? "Korepetytor AI"}</p>
        </li>
      )}
      {count && !bubbles && dated ? <li className={cn("self-center text-[12px] text-fog", compact ? "pb-1" : "-mt-3 pb-1")}>{dayLabel(chat.messages[0].at)}</li> : null}
      {chat.messages.map((message, index) =>
        message.role === "user" ? (
          <li key={message.id} className="flex flex-col items-end gap-1.5">
            {/* A course's step says which one in its words. */}
            {message.attachments?.some((attachment) => attachment.kind !== "step") ? (
              <span className="flex max-w-[80%] flex-wrap justify-end gap-1.5">
                {message.attachments.map((attachment) => (
                  <AttachmentChip key={`${attachment.kind}${attachment.ref}`} attachment={attachment} />
                ))}
              </span>
            ) : null}
            <p className={cn("w-fit max-w-[80%] whitespace-pre-line bg-[#171717] px-4 py-2.5 text-white", bubbles ? "rounded-xl rounded-tr-[4px]" : "rounded-[20px]", "[html[data-dashboard-theme=dark]_&]:bg-[#2f2f2f] [html[data-dashboard-theme=dark]_&]:text-[#ececec]", compact ? PROSE.compact : PROSE.full)}>{message.text}</p>
          </li>
        ) : (
          <AssistantMessage key={message.id} chat={chat} message={message} agent={agent} fresh={new Date(message.at).getTime() > mountedAt - 1500} last={index === count - 1} face={index === latest} faceless={!faces} onSuggest={onSuggest} compact={compact} bubble={bubbles} />
        ),
      )}
      <li ref={endRef} aria-hidden />
    </ol>
  );
}

/* ── Attachments ─────────────────────────────────────────────────────────── */

/** Each kind of attachment wears its section's mark from the rail: Trening's pencil, Symulacje's timer, Roadmapa's route, Postępy's bars. */
const KIND_ICON: Record<ChatAttachmentKind, NavIconName> = { subject: "book", practice: "pencil", simulation: "timer", topic: "route", progress: "bars", task: "pencil", step: "book" };

/** The exam a simulation attachment was sat for — its paper's, read from the attempt. */
function useSimulationExam(attachment: ChatAttachment) {
  const state = useDashboardState();
  if (attachment.kind !== "simulation") return null;
  const attempt = state.simulations.find((entry) => entry.id === attachment.ref);
  return attempt ? (PAPER_BY_ID[attempt.paperId]?.exam ?? null) : null;
}

/** The official exam mark itself, on white, as the landing page shows it (never redrawn, never tinted). */
export function ExamMark({ exam, className }: { exam: "matura" | "e8"; className?: string }) {
  return exam === "e8" ? <E8Icon className={className} /> : <MaturaIcon className={className} />;
}

/**
 * An attachment as a small card: its mark in a tile, its name, a short fact —
 * and, in the composer, a way to take it off. It reads as one object, not as
 * text: nothing in it can be selected, and on a sent message it does not
 * answer the pointer at all.
 */
export function AttachmentChip({ attachment, onRemove }: { attachment: ChatAttachment; onRemove?: () => void }) {
  const exam = useSimulationExam(attachment);
  return (
    <span className={cn("inline-flex h-8 max-w-[16rem] cursor-default animate-nudge-in select-none items-center gap-2 rounded-[10px] border border-ash bg-white pl-1 pr-2 text-[12.5px] shadow-[0_1px_2px_rgba(0,0,0,0.04)] [--nudge-y:2px]", !onRemove && "pointer-events-none")}>
      <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-md", exam ? cn("border border-transparent", EXAM_TILE) : "bg-paper-mist")}>
        {exam ? <ExamMark exam={exam} className="size-5" /> : attachment.kind === "subject" ? <SubjectMark subject={attachment.ref as keyof typeof SUBJECT_DATA} size="xs" /> : <NavIcon name={KIND_ICON[attachment.kind]} className="size-3.5 text-graphite" />}
      </span>
      <span className="min-w-0 truncate font-medium text-charcoal">{attachment.label}</span>
      {attachment.detail ? <span className="shrink-0 tabular-nums text-fog">{attachment.detail}</span> : null}
      {onRemove ? (
        <button type="button" onClick={onRemove} aria-label={`Usuń: ${attachment.label}`} className="-mr-1 grid size-5 shrink-0 place-items-center rounded text-fog outline-none transition-colors hover:bg-paper-mist hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
          <X className="size-3" strokeWidth={2} aria-hidden />
        </button>
      ) : null}
    </span>
  );
}

const same = (a: ChatAttachment, b: ChatAttachment) => a.kind === b.kind && a.ref === b.ref;

/** What can be attached, read from the student's own records — the "+" menu's lists, and the new conversation's options. */
export function useAttachables() {
  const { state, profile, stats } = useStudy();
  return useMemo(() => {
    const subjects: ChatAttachment[] = profile.subjects.map((subject) => ({ kind: "subject", ref: subject, label: SUBJECT_DATA[subject].name }));
    const practices: ChatAttachment[] = state.practices
      .filter((practice) => practice.profileId === profile.id)
      .slice()
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 6)
      .map(practiceAttachment);
    const simulations: ChatAttachment[] = state.simulations
      .filter((attempt) => attempt.profileId === profile.id && attempt.status !== "in_progress")
      .slice()
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, 5)
      .map(sittingAttachment);
    const topics: ChatAttachment[] = strengths(stats)
      .weak.slice(0, 6)
      .filter((entry) => TOPICS[entry.topicId])
      .map((entry) => ({ kind: "topic", ref: entry.topicId, label: TOPICS[entry.topicId].name, detail: `${Math.round(entry.accuracy * 100)}%` }));
    // The CKE tasks answered last, newest first: the server sends the model only the one picked, by its session task (C3).
    const answered: ChatAttachment[] = [];
    for (const practice of state.practices.filter((entry) => entry.profileId === profile.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
      for (const id of [...practice.questionIds].reverse()) {
        if (answered.length >= 8) break;
        const cke = id in practice.answers ? questionOf(practice, id)?.cke : undefined;
        if (!cke || answered.some((entry) => entry.ref === id)) continue;
        // Two papers can both have a 12.2: the paper names it, the topic trails in fog.
        const paper = cke.source ? paperShortName(cke.source.paperSlug, cke.source.year) : null;
        answered.push({ kind: "task", ref: id, label: [`Zadanie ${cke.number}`, paper].filter(Boolean).join(" · "), detail: getQuestion(id)?.topicName || undefined, ...(cke.sessionTaskId ? { bank: rowOf(practice, id)?.sessionTaskId ?? cke.sessionTaskId } : {}) });
      }
    }
    const progress: ChatAttachment = { kind: "progress", ref: "", label: "Moje postępy", detail: "30 dni" };
    return { subjects, practices, simulations, topics, answered, progress };
  }, [state, profile, stats]);
}

type AttachView = "root" | "subjects" | "practices" | "answered" | "simulations" | "topics";


/** A simulation's row in the "+" menu: the exam's own mark, bare on white; the timer only when the paper is unknown. */
function SimulationMark({ attachment, hovered }: { attachment: ChatAttachment; hovered: boolean }) {
  const exam = useSimulationExam(attachment);
  if (!exam) return <KindTile icon="timer" hovered={hovered} />;
  return (
    <span aria-hidden className="grid size-7 shrink-0 place-items-center">
      <ExamMark exam={exam} className="size-6" />
    </span>
  );
}

/** A row's mark: the rail's own icon in a hairline tile, moving as the rail's do when the row is hovered. */
function KindTile({ icon, hovered = false }: { icon: NavIconName; hovered?: boolean }) {
  return (
    <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-md border border-ash bg-white shadow-[0_1px_1px_rgba(0,0,0,0.03)]">
      <NavIcon name={icon} hovered={hovered} className="size-4 text-graphite" />
    </span>
  );
}

/** A row of the "+" menu; it tells its mark when the pointer is on it. */
function AttachRow({ children, ...props }: Omit<React.ComponentProps<"button">, "children" | "className" | "type"> & { children: (hovered: boolean) => React.ReactNode }) {
  const [hovered, setHovered] = useState(false);
  return (
    <button type="button" {...props} onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)} className={ROW}>
      {children(hovered)}
    </button>
  );
}

/**
 * "+" — attach the work a question is about, as Claude's "+" adds files and
 * connectors: a subject, a practice, a simulation, a roadmap topic or the
 * progress itself, each under its section's mark; the first four open a
 * short list of the student's own. Picking adds a chip to the composer.
 */
export function AttachMenu({ attached, onToggle, disabled, compact, plain = false }: { attached: ChatAttachment[]; onToggle: (attachment: ChatAttachment) => void; disabled: boolean; compact: boolean; plain?: boolean }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<AttachView>("root");
  const [pops, setPops] = useState(0);
  const lists = useAttachables();
  const has = (attachment: ChatAttachment) => attached.some((entry) => same(entry, attachment));
  const pick = (attachment: ChatAttachment) => {
    onToggle(attachment);
    setOpen(false);
  };

  const groups: Array<{ view: Exclude<AttachView, "root">; label: string; icon: NavIconName; items: ChatAttachment[]; empty: string }> = [
    { view: "subjects", label: "Przedmiot", icon: "book", items: lists.subjects, empty: "Brak przedmiotów w profilu." },
    { view: "practices", label: "Trening", icon: "pencil", items: lists.practices, empty: "Nie masz jeszcze treningów." },
    { view: "answered", label: "Zadanie", icon: "pencil", items: lists.answered, empty: "Tu pojawią się zadania, które rozwiążesz." },
    { view: "simulations", label: "Symulacja", icon: "timer", items: lists.simulations, empty: "Nie masz jeszcze ukończonej symulacji." },
    { view: "topics", label: "Temat z roadmapy", icon: "route", items: lists.topics, empty: "Słabe tematy pojawią się po kilku treningach." },
  ];
  const group = groups.find((entry) => entry.view === view);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setView("root");
          setPops((value) => value + 1);
        }
      }}
      side="top"
      label="Dołącz do pytania"
      className="w-72 p-1"
      trigger={(props) => (
        <button type="button" {...props} aria-label="Dołącz" disabled={disabled} className={cn("grid shrink-0 place-items-center rounded-lg outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50 disabled:opacity-50", plain ? cn("size-8 text-steel hover:bg-paper-mist hover:text-charcoal", open && "bg-paper-mist") : cn("hover:bg-black/5 hover:text-charcoal", open ? "bg-black/5 text-charcoal" : "text-steel", compact ? "size-8" : "size-9"))}>
          <motion.span key={pops} initial={pops ? { scale: 0.72 } : false} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 700, damping: 14 }} className="grid place-items-center">
            <Plus className="size-4" strokeWidth={2} aria-hidden />
          </motion.span>
        </button>
      )}
    >
      {group ? (
        <div role="menu" aria-label={group.label}>
          <div className="flex items-center gap-1 px-1 pb-1 pt-0.5">
            <button type="button" onClick={() => setView("root")} aria-label="Wróć" className="grid size-7 place-items-center rounded-md text-steel outline-none transition-colors hover:bg-ash/50 hover:text-charcoal focus-visible:bg-ash/50">
              <ChevronLeft className="size-4" strokeWidth={1.75} aria-hidden />
            </button>
            <span className="text-[13px] font-medium text-charcoal">{group.label}</span>
          </div>
          <div className="max-h-64 overflow-y-auto border-t border-ash pt-1">
            {group.items.length ? (
              group.items.map((item) => (
                <AttachRow key={item.ref} role="menuitemcheckbox" aria-checked={has(item)} onClick={() => pick(item)}>
                  {(hovered) => (
                    <>
                      {item.kind === "subject" ? <SubjectMark subject={item.ref as keyof typeof SUBJECT_DATA} size="sm" /> : item.kind === "topic" && TOPICS[item.ref] ? <SubjectMark subject={TOPICS[item.ref].subject} size="sm" /> : item.kind === "simulation" ? <SimulationMark attachment={item} hovered={hovered} /> : <KindTile icon={group.icon} hovered={hovered} />}
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {has(item) ? <Check className="size-4 shrink-0 text-charcoal" strokeWidth={2} aria-hidden /> : item.detail ? <span className="shrink-0 text-xs tabular-nums text-fog">{item.detail}</span> : null}
                    </>
                  )}
                </AttachRow>
              ))
            ) : (
              <p className="px-2.5 py-3 text-[13px] text-fog">{group.empty}</p>
            )}
          </div>
        </div>
      ) : (
        <div role="menu" aria-label="Dołącz">
          <p className="px-2 pb-1 pt-1 text-[11px] font-medium text-fog">Dołącz do pytania</p>
          {groups.map((entry) => (
            <AttachRow key={entry.view} role="menuitem" aria-haspopup="menu" onClick={() => setView(entry.view)}>
              {(hovered) => (
                <>
                  <KindTile icon={entry.icon} hovered={hovered} />
                  <span className="min-w-0 flex-1">{entry.label}</span>
                  {entry.items.some(has) ? <span className="grid size-5 place-items-center rounded-full bg-charcoal text-[11px] font-medium tabular-nums text-white">{entry.items.filter(has).length}</span> : null}
                  <ChevronRight className="size-4 shrink-0 text-silver" strokeWidth={1.75} aria-hidden />
                </>
              )}
            </AttachRow>
          ))}
          <AttachRow role="menuitemcheckbox" aria-checked={has(lists.progress)} onClick={() => pick(lists.progress)}>
            {(hovered) => (
              <>
                <KindTile icon="bars" hovered={hovered} />
                <span className="min-w-0 flex-1">Moje postępy</span>
                {has(lists.progress) ? <Check className="size-4 shrink-0 text-charcoal" strokeWidth={2} aria-hidden /> : <span className="text-xs text-fog">30 dni</span>}
              </>
            )}
          </AttachRow>
        </div>
      )}
    </Popover>
  );
}

/**
 * The composer: a squared bar of frosted glass with "+" to attach work to
 * the question, the attached chips above it from the box's very start, and
 * the send key; the beam rides its edge while a question waits to be sent. It creates the
 * conversation on the first message when there is none yet. Attachments are
 * its own unless a page hands them in (the new conversation's options).
 *
 * Each conversation is a study session (lib/dashboard/engine.ts `sessionOf`):
 * the context ring sits left of the send key, and once the session is full
 * or closed — or today's sessions are spent — the bar stays, off, under one
 * line and "Nowa sesja", which `onNewSession` turns into a fresh conversation
 * in the same place.
 */
/** What sits over the composer: a request for permission, or the limit that stops it. One look for both. */
const PANE = cn("mb-2 rounded-xl bg-white/90 px-3.5 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_32px_-12px_rgba(0,0,0,0.18)] motion-safe:animate-rise [--offset:4px] [html[data-dashboard-theme=dark]_&]:bg-[rgb(23_23_23/0.92)]", FLOATING_GLASS);

/** Test mode only: the hashtags that fit what is being typed, over the composer. */
function TagMenu({ tags, active, onPick }: { tags: Tag[]; active: number | null; onPick: (tag: Tag) => void }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (active !== null) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <div ref={list} role="menu" aria-label="Komendy testowe" className={cn("absolute bottom-full left-0 z-20 mb-2 max-h-56 w-56 overflow-y-auto overscroll-contain rounded-xl bg-white/95 p-1 [html[data-dashboard-theme=dark]_&]:bg-[rgb(23_23_23/0.96)]", FLOATING_GLASS)}>
      {tags.map((tag, index) => (
        // The field keeps the focus: a press here never takes it.
        <div key={tag} onPointerDown={(event) => event.preventDefault()} className={cn("rounded-md", index === active && "bg-ash/50")}>
          <MenuItem icon={Hash} onClick={() => onPick(tag)}>
            {tag}
          </MenuItem>
        </div>
      ))}
    </div>
  );
}

/**
 * The tutor asks for permission (AI-core item 0): one small pane over the composer for the learning history, a training,
 * a roadmap change and a memory note, until the student answers. Only its buttons count; the tutor never asks in its
 * text. "Zapamiętaj wybór" keeps the answer as the setting (Korepetytor AI › Osobowość), so it isn't asked again.
 * In the training builder allowing a training starts it, so the button says so and there is nothing to remember.
 */
const askKey = (ask: PendingAsk) => `${ask.message?.id ?? ask.serverId}-${ask.item}`;
const allowId = (ask: PendingAsk) => `allow-${askKey(ask)}`;
/** How long a pane's buttons wait before they answer: the next pane stands where the last one was, and a double click on that one must not answer this. */
const PANE_WAIT_MS = 450;

function PermissionPane({ chatId, ask, compact }: { chatId: string; ask: PendingAsk; compact?: boolean }) {
  const [remember, setRemember] = useState(false);
  const [ready, setReady] = useState(false);
  // Answered and on its way to the server: the pane stands until the answer is kept.
  const [sent, setSent] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), PANE_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, []);
  const titleId = useId();
  const builder = useContext(ProposalContext);
  const offline = useOffline();
  const { notify } = useDashboard();
  // The answer didn't reach the server: the pane is back, to answer again.
  useEffect(() => {
    const failed = () => {
      setSent(false);
      notify("Nie udało się zapisać odpowiedzi. Spróbuj ponownie.", "error");
    };
    window.addEventListener("examax:tutor-unanswered", failed);
    return () => window.removeEventListener("examax:tutor-unanswered", failed);
  }, [notify]);
  const training = ask.request?.action.type === "create_practice" ? ask.request.action : null;
  const starts = builder && training ? builder : null;
  const answer = (allow: boolean) => {
    if (sent) return;
    setSent(true);
    answerAsk(chatId, allow, remember, !starts);
    if (allow && starts && training) void starts.onAccept(training.config, chatId);
  };
  return (
    <section
      role="dialog"
      aria-labelledby={titleId}
      data-permission={ask.kind}
      className={cn(
        PANE,
        compact && "mb-1.5",
      )}
    >
      <p id={titleId} className="text-pretty text-sm font-medium text-charcoal">
        {askTitle(ask)}
      </p>
      <div inert={!ready} className="mt-2.5 flex flex-wrap items-center justify-end gap-2">
        {starts || ask.kind === "profile" || ask.kind === "course" || ask.kind === "simulation" ? null : (
          <label className="mr-auto inline-flex cursor-pointer items-center gap-2 text-[13px] text-steel">
            <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} className="size-3.5 accent-charcoal" />
            Zapamiętaj wybór
          </label>
        )}
        <Button variant="secondary" size="sm" disabled={offline || sent} onClick={() => answer(false)}>
          Nie teraz
        </Button>
        <Button size="sm" disabled={offline || sent} id={allowId(ask)} onClick={() => answer(true)}>
          {starts ? starts.label : "Zezwól"}
        </Button>
      </div>
    </section>
  );
}

/**
 * What stops a conversation's bar, if anything: it stays where it is, off, with one line over it (LIMIT, 19 Dec 2026).
 * A new conversation needs one of today's sessions; an open one goes on until its messages are used. A spent month stops
 * every conversation ("Limit wyczerpany do odnowienia"). With no session left today a new one can't be offered, so the
 * day's line stands for an ended session too. A running practice exam stops them all until it's handed in or its time is up.
 */
export function stopOf(chat: Chat | null, state: DashboardState): "day" | "month" | "sitting" | keyof typeof ENDED_LINE | null {
  if (runningSitting(state)) return "sitting";
  if (chat?.testLimit) return chat.testLimit;
  const { phase } = sessionOf(chat, state);
  const day = sessionsLeft(state);
  if (day.by === "month") return "month";
  if (phase === "full" || phase === "closed" || phase === "asked") return day.left > 0 ? phase : "day";
  return phase === "new" && day.left <= 0 ? "day" : null;
}

/** While a practice exam stops the bar: the server is asked whether it still runs (handed in on another device), and the bar comes back by itself when its time is up. */
function useSittingEnd(deadline: string | undefined) {
  const [, setNow] = useState(0);
  useEffect(() => {
    if (!deadline) return;
    const ask = () => {
      if (document.visibilityState === "visible") void restoreRunningSitting().catch(() => null);
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, Date.parse(deadline) - Date.now()) + 250);
    return () => {
      document.removeEventListener("visibilitychange", ask);
      window.clearTimeout(timer);
    };
  }, [deadline]);
}

export function Composer({
  chatId: shownId,
  agentId = "tutor",
  onCreated,
  placeholder = "Napisz do Korepetytora AI…",
  autoFocus = false,
  value,
  onValueChange,
  attachments: attachmentsProp,
  onAttachmentsChange,
  compact = false,
  stacked = false,
  beam = false,
  context,
  purpose,
  onNewSession,
  disabled = false,
}: {
  chatId: string | null;
  /** A plan without this chat (the training builder's on Free): the bar shows, and nothing in it can be used. */
  disabled?: boolean;
  /** "Nowa sesja" after a full or closed session: the page opens a fresh conversation where this one was. Without it, the composer makes one and hands it to `onCreated`. */
  onNewSession?: () => void;
  agentId?: string;
  /** The question a new conversation is about (a practice), so it is answered about that question only. */
  context?: Chat["context"];
  /** What a conversation it starts is for ("builder": the training builder's chat, lib/dashboard/types.ts `Chat.purpose`). */
  purpose?: Chat["purpose"];
  onCreated?: (id: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  value: string;
  onValueChange: (value: string) => void;
  attachments?: ChatAttachment[];
  onAttachmentsChange?: (attachments: ChatAttachment[]) => void;
  compact?: boolean;
  /** Notion's AI box: the text on top, a row of tools under it ("+" left, send right), in a 14px-radius card. The floating panel uses it. */
  stacked?: boolean;
  /** The fresh chat's composer: the beam rides its edge the whole time, not only while a question waits to be sent. */
  beam?: boolean;
}) {
  const id = useId();
  const state = useDashboardState();
  const dark = useDashboardDark();
  const field = useRef<HTMLTextAreaElement>(null);
  const [ownAttachments, setOwnAttachments] = useState<ChatAttachment[]>([]);
  const attachments = attachmentsProp ?? ownAttachments;
  const setAttachments = (next: ChatAttachment[]) => {
    setOwnAttachments(next);
    onAttachmentsChange?.(next);
  };
  // A conversation that was deleted meanwhile is none: the next question opens a new one.
  const there = (key: string | null) => (key && state.chats.some((candidate) => candidate.id === key) ? key : null);
  const chatId = there(shownId);
  // The conversation this composer just opened, until the page hands it back as `chatId`: its session is open from
  // the first message, so the last allowed message never flashes the limit (it read as a new chat with none left).
  const [opened, setCreated] = useState<string | null>(null);
  const created = there(opened);
  // A different conversation from the page (another chat, or a fresh one after "Nowa sesja") drops the one remembered here.
  const [shownChatId, setShownChatId] = useState(chatId);
  if (shownChatId !== chatId) {
    setShownChatId(chatId);
    setCreated(null);
  }
  const chatKey = chatId ?? created;
  const chat = chatKey ? (state.chats.find((candidate) => candidate.id === chatKey) ?? null) : null;
  const ask = pendingAsk(chat);
  // While the tutor writes, the send key is "Zatrzymaj"; the next question can already be typed.
  const writing = !!chat?.messages.some((message) => message.streaming);
  const session = sessionOf(chat, state);
  const day = sessionsLeft(state);
  const fresh = session.phase === "new";
  const stop = stopOf(chat, state);
  const sitting = stop === "sitting" ? runningSitting(state) : null;
  useSittingEnd(sitting?.deadline);
  const router = useDashboardRouter();
  // "Zezwól" on a proposed simulation. On Symulacje the page opens its own dialog.
  useEffect(() => {
    const open = (event: Event) => {
      if (event.defaultPrevented || window.location.pathname === "/dashboard/simulations") return;
      event.preventDefault();
      router.push(simulationHref((event as CustomEvent<string>).detail));
    };
    window.addEventListener(OPEN_SIMULATION, open);
    return () => window.removeEventListener(OPEN_SIMULATION, open);
  }, [router]);
  const off = disabled || !!stop;
  const empty = value.trim().length === 0;

  // Text put in from outside (a starter, a suggestion) brings the cursor here, so Enter sends it.
  useEffect(() => {
    const node = field.current;
    if (!node || !value || document.activeElement === node) return;
    node.focus();
    node.setSelectionRange(value.length, value.length);
  }, [value]);

  // The field grows with the question, up to a few lines.
  useEffect(() => {
    const node = field.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, compact ? 120 : 200)}px`;
  }, [value, compact]);

  // No internet (E8): the question stays in the field and Send waits, with "Wymaga połączenia"; the shell's banner is
  // the one offline notice. A send that the network drops halfway (C4), or that meets a limit, comes back here
  // (lib/dashboard/store.ts, "examax:tutor-returned"), and "Nowa sesja" carries it to the next conversation's composer.
  const offline = useOffline();
  const putBack = useRef<(lost: NonNullable<ReturnType<typeof takeLostDraft>>) => void>(() => {});
  useEffect(() => {
    putBack.current = (lost) => {
      // Something typed meanwhile stays, under the question it followed.
      if (!value.startsWith(lost.text)) onValueChange(value.trim() ? `${lost.text}\n${value}` : lost.text);
      if (lost.attachments.length) setAttachments([...lost.attachments, ...attachments.filter((entry) => !lost.attachments.some((own) => same(own, entry)))]);
    };
  });
  useEffect(() => {
    // The question this conversation lost, whichever composer it was sent from: back in the field.
    const restore = () => {
      // The composer the conversation was started from only shows it: the page is about to swap it for the conversation's own.
      const lost = chatId ? takeLostDraft(chatId) : created ? takeLostDraft(created, true) : takeLostDraft(NEXT_CHAT);
      if (lost) putBack.current(lost);
    };
    restore();
    window.addEventListener("examax:tutor-returned", restore);
    return () => window.removeEventListener("examax:tutor-returned", restore);
  }, [chatId, created]);

  // Sent before the AI route said whether it answers (POL 4): the question stays in the field and goes once that is
  // known, after 3 s at most.
  const [held, setHeld] = useState(false);
  const sendHeld = useRef(() => {});
  const send = () => {
    if (disabled || held) return;
    // A typed "tak" gives no permission: the pane's button does, so it takes the focus and nothing is sent.
    if (ask && !attachments.length && isBareYes(value)) {
      onValueChange("");
      document.getElementById(allowId(ask))?.focus();
      return;
    }
    if (empty || stop || writing) return;
    if (offline) return;
    const answering = tutorAnswering();
    if (answering) {
      setHeld(true);
      void answering.then(() => sendHeld.current());
      return;
    }
    deliver();
  };
  const deliver = () => {
    if (empty || stop || offline || writing) return;
    let target = chatKey;
    if (!target) {
      target = createChat(agentId, context, purpose);
      setCreated(target);
      onCreated?.(target);
    }
    if (sendMessage(target, value, attachments)) {
      onValueChange("");
      setAttachments([]);
    }
  };

  useEffect(() => {
    sendHeld.current = () => {
      setHeld(false);
      deliver();
    };
    // Left the page meanwhile: nothing is sent.
    return () => void (sendHeld.current = () => {});
  });

  // Test mode's hashtags: the list while one is typed. A whole tag sends on Enter; a part of one is picked.
  const stopId = `${id}-stop`;
  const [tagsOff, setTagsOff] = useState(false);
  const [tagMoved, setTagAt] = useState<number | null>(null);
  const typing = process.env.NODE_ENV === "development" && !off && !tagsOff && value.includes("#") && testModeOn() ? tagsFor(value) : null;
  const tags = typing?.tags ?? null;
  const tagAt = typing ? (tagMoved ?? (typing.tags.includes(typing.typed as Tag) ? null : 0)) : null;
  const pickTag = (tag: Tag) => {
    setTagAt(null);
    setTagsOff(true);
    onValueChange(value.replace(/#[a-z-]*$/i, `#${tag} `));
  };
  const onTagKey = (event: React.KeyboardEvent) => {
    if (!tags) return false;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") setTagAt(((tagAt ?? -1) + (event.key === "ArrowDown" ? 1 : tagAt === null ? 0 : -1) + tags.length) % tags.length);
    else if (event.key === "Escape") setTagsOff(true);
    else if (event.key === "Enter" && !event.shiftKey && tagAt !== null) pickTag(tags[tagAt]);
    else return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  };

  const toggle = (attachment: ChatAttachment) => setAttachments(attachments.some((entry) => same(entry, attachment)) ? attachments.filter((entry) => !same(entry, attachment)) : [...attachments, attachment]);

  // The field and the send button, shared by both layouts: in a row, or stacked as Notion's AI box.
  const question = (
    <>
      <label htmlFor={`${id}-question`} className="sr-only">
        Twoje pytanie
      </label>
      <textarea
        ref={field}
        id={`${id}-question`}
        name="question"
        rows={1}
        autoComplete="off"
        autoFocus={autoFocus}
        // A builder pane (TrainingBuilder's BuilderModal) puts focus on its data-autofocus field once it opens.
        data-autofocus={autoFocus ? "" : undefined}
        disabled={disabled}
        // Read-only rather than disabled at a limit: it can still be reached, and says why nothing can be typed.
        readOnly={!!stop}
        aria-disabled={stop ? true : undefined}
        aria-describedby={stop ? stopId : undefined}
        value={value}
        onChange={(event) => {
          setTagsOff(false);
          setTagAt(null);
          onValueChange(event.target.value);
        }}
        onKeyDown={(event) => {
          if (tags && onTagKey(event)) return;
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            send();
          }
        }}
        placeholder={placeholder}
        className={cn("block resize-none bg-transparent leading-6 text-charcoal outline-none placeholder:text-silver disabled:cursor-not-allowed read-only:cursor-not-allowed read-only:text-fog", stacked ? "min-h-12 w-full px-2 pb-1 pt-1.5 text-[14px]" : cn("flex-1 self-center px-1", compact ? "min-h-8 py-1 text-[14px]" : "min-h-9 py-1.5 text-[15px]"))}
      />
    </>
  );
  // Round in the stacked box; in the bar, a square key whose corners sit concentric with the bar's.
  const keyShape = cn("grid shrink-0 place-items-center outline-none transition-[background-color,color,transform] duration-200 active:scale-95 focus-visible:ring-2 focus-visible:ring-black/50", stacked ? "size-8 rounded-full" : cn("rounded-lg", compact ? "size-8" : "size-9"));
  const submit = writing && chatKey ? (
    <button type="button" aria-label="Zatrzymaj" onClick={() => void stopReply(chatKey)} className={cn(keyShape, "bg-charcoal text-white hover:bg-graphite")}>
      <Square className="size-3" fill="currentColor" strokeWidth={0} aria-hidden />
    </button>
  ) : (
    <NeedsConnection className={stacked ? "inline-flex rounded-full" : undefined}>
      <button
        type="submit"
        disabled={empty || off || offline || held}
        aria-label="Wyślij"
        className={cn(
          keyShape,
          empty || off || offline || held ? cn("cursor-not-allowed text-silver", stacked ? "bg-paper-mist" : "bg-black/5") : "bg-charcoal text-white hover:bg-graphite",
        )}
      >
        <ArrowUp className="size-4" strokeWidth={2} aria-hidden />
      </button>
    </NeedsConnection>
  );

  const meter = <ContextMeter share={stop === "full" ? 1 : session.share} fresh={fresh && stop !== "full"} left={day.left} limit={day.limit} />;
  const newSession = () => {
    if (!empty || attachments.length) keepLostDraft(NEXT_CHAT, value, attachments);
    setAttachments([]);
    if (onNewSession) return onNewSession();
    const next = createChat(agentId, context, purpose);
    const carried = takeLostDraft(NEXT_CHAT);
    if (carried) keepLostDraft(next, carried.text, carried.attachments);
    onCreated?.(next);
  };
  const higher = state.plan === "free" ? "Pro" : state.plan === "pro" ? "Max" : null;

  // Keyed by the request, so the next one starts with its own box unticked.
  const pane = ask && chat ? <PermissionPane key={askKey(ask)} chatId={chat.id} ask={ask} compact={compact} /> : null;

  // A request on the session's last message is still the student's to answer; the limit's line comes after it.
  const line =
    stop && !pane ? (
      <div role="status" data-limit={stop} className={cn(PANE, "flex flex-wrap items-center justify-between gap-x-3 gap-y-2", compact && "mb-1.5")}>
        <p id={stopId} className="text-pretty text-sm font-medium text-charcoal">
          {stop === "day" || stop === "month" ? limitMessage(stop, state) : stop === "sitting" ? SITTING_LINE : ENDED_LINE[stop]}
        </p>
        {sitting ? (
          <Link href={`/dashboard/simulations/attempt/${sitting.id}`} className={buttonClass("secondary", "sm", "ml-auto")}>
            Wróć do symulacji
          </Link>
        ) : stop === "day" ? (
          higher ? (
            <UpgradeLink href={`/dashboard/settings/upgrade?plan=${higher.toLowerCase()}`} className="ml-auto h-8 px-3">
              Więcej sesji w {higher}
            </UpgradeLink>
          ) : null
        ) : stop === "month" ? null : (
          <Button variant="secondary" size="sm" className="ml-auto" onClick={newSession}>
            Nowa sesja
          </Button>
        )}
      </div>
    ) : null;

  return (
    <>
      {pane}
      {line}
      <div className="relative">
        {tags ? <TagMenu tags={tags} active={tagAt} onPick={pickTag} /> : null}
        {/* The bar's lift sits on the beam's wrapper: the wrapper clips everything inside it to its corners, a shadow on the form included. */}
        <BorderBeam size="md" colorVariant="colorful" theme={dark ? "dark" : "light"} strength={beam ? 0.7 : 0.85} borderRadius={stacked || !compact ? 14 : 12} active={!stop && (beam || !empty)} className={stacked ? undefined : "shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_32px_-12px_rgba(0,0,0,0.14)]"}>
          <form
            className={cn(
              "border",
              stacked
                ? "rounded-[14px] border-ash bg-white p-1.5 shadow-[0_2px_8px_-4px_rgba(0,0,0,0.08)] transition-[border-color] focus-within:border-smoke"
                : cn(
                    // Frosted glass: a translucent pane and edge, lit along its top.
                    "bg-white/80 backdrop-blur-xl backdrop-saturate-150 transition-[border-color] duration-200",
                    dark ? "border-black/10 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] focus-within:border-black/20" : "border-black/[0.08] shadow-[inset_0_1px_0_rgb(255_255_255/0.9)] focus-within:border-black/15",
                    compact ? "rounded-cards p-1" : "rounded-[14px] p-2",
                  ),
            )}
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            {attachments.length ? (
              // The chips take no side padding of their own in any layout: they start at the form's own edge,
              // the same edge as the "+" key, so the first chip always sits at the very start of the box.
              <div className={cn("flex flex-wrap gap-1.5", stacked ? (compact ? "pb-1.5 pt-0.5" : "pb-1.5 pt-1") : compact ? "pb-1 pt-0.5" : "pb-2 pt-0.5")}>
                {attachments.map((attachment) => (
                  <AttachmentChip key={`${attachment.kind}${attachment.ref}`} attachment={attachment} onRemove={off ? undefined : () => toggle(attachment)} />
                ))}
              </div>
            ) : null}
            {stacked ? (
              <>
                {question}
                <div className="flex items-center justify-between gap-2">
                  <AttachMenu attached={attachments} onToggle={toggle} disabled={off} compact plain />
                  <span className="flex items-center gap-1">
                    {meter}
                    {submit}
                  </span>
                </div>
              </>
            ) : (
              <div className={cn("flex items-end gap-2", compact ? "min-h-8" : "min-h-9")}>
                {context ? null : <AttachMenu attached={attachments} onToggle={toggle} disabled={off} compact={compact} />}
                {question}
                <span className={cn("flex shrink-0 items-center gap-1", compact ? "h-8" : "h-9")}>
                  {meter}
                  {submit}
                </span>
              </div>
            )}
          </form>
        </BorderBeam>
      </div>
    </>
  );
}
