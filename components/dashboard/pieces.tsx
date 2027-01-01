"use client";

import { setupRequest } from "@/lib/dashboard/setup";
import { useOffline } from "@/lib/dashboard/connection";
import { NeedsConnection } from "@/components/dashboard/OfflineBanner";
import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { connectionDown } from "@/lib/dashboard/connection";
import { useMemo, useState } from "react";
import { tasks } from "@/lib/dashboard/content";
import Link from "next/link";
import { ArrowRight, BookOpenCheck, CheckCircle2, ChevronRight, CirclePlay, EllipsisVertical, Eye, Map as MapIcon, Play, Repeat, RotateCcw, Sparkles, Timer, Trash2, UserRound, Zap } from "lucide-react";
import { Popover } from "@/components/dashboard/Floating";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { Badge, Chip, ConfirmDialog, StatusBadge } from "@/components/dashboard/kit";
import { Button, Spinner, buttonClass } from "@/components/dashboard/ui";
import { AccentTile, accentStyles } from "@/components/ui/FeaturePill";
import { SUBJECT_DATA, SUBJECT_SHORT, TOPICS, roadmapTopics } from "@/lib/dashboard/curriculum";
import { DIFFICULTY_LABEL, MODE_LABEL, SOURCE_LABEL, STATUS_LABEL, answerLog, formatDate, formatDateTime, practiceLimit, scoreAnswers, timeAgo, topicStatsMap, type Recommendation } from "@/lib/dashboard/engine";
import { activeProfile, createPractice, deletePractice, getState, restartPractice, useDashboardState } from "@/lib/dashboard/store";
import { BANK_ON, bankExamOf, dataSource, pickBankTasks, startBankPaper } from "@/lib/dashboard/data/source";
import { summaryOf, isCkeTask } from "@/lib/dashboard/bank/cke";
import { DataError } from "@/lib/dashboard/data/contract";
import { typesOfKinds } from "@/lib/dashboard/data/map";
import { aiTrainingsMade, isMistakeReview, practiceRefusal, refusalFromError, type PracticeRefusal } from "@/lib/dashboard/limits";
import { NO_MISTAKES } from "@/lib/dashboard/mistakes";
import { getQuestion } from "@/lib/dashboard/bank";
import type { ActivityEvent, Practice, PracticeConfig, PracticeOrigin, SubjectId, TopicStatus } from "@/lib/dashboard/types";
import type { IconComponent } from "@/lib/icon";
import { cn } from "@/lib/cn";
import { startUnderWay } from "@/lib/dashboard/starting";
import { useOpenSession, useStartPress } from "@/components/dashboard/useStarting";
import { practiceUsageNow, refreshPracticeUsage } from "@/lib/dashboard/data/practiceUsage";

/*
 * Pieces of the learning loop that more than one page shows: the derived
 * data every page starts from, the subject mark, the "continue" card, the
 * recommendation rows, the recent-work feed and the practice row.
 */

/** The active profile and everything derived from its answers, recomputed only when the store changes. */
export function useStudy() {
  const state = useDashboardState();
  return useMemo(() => {
    const profile = activeProfile(state);
    const log = answerLog(state, profile.id);
    const stats = topicStatsMap(state, profile, log);
    return { state, profile, log, stats };
  }, [state]);
}

/**
 * Runs a finished practice again. A practice of CKE tasks starts a new bank session with the same tasks
 * (the old one is handed in); a sample one is copied locally, as before.
 */
export function useRestartPractice() {
  const open = useOpenSession();
  const start = useStartPractice();
  return async (practice: Practice): Promise<string | null> => {
    if (BANK_ON && practice.questionIds.some(isCkeTask)) {
      // start() below waits for the connection (E8).
      const { title, subject, topicIds, difficulty, mode, count, assist } = practice;
      return start({ title, subject, topicIds, difficulty, mode, count, assist }, practice.origin, practice.reason, practice.questionIds);
    }
    return open(restartPractice(practice.id), startUnderWay());
  };
}

/** A bank task id (`tasks.id`); the sample bank's ids never are one. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Fewer tasks than the training asked for (the bank has no more for its settings): it starts, and says so. */
export function sayShort(got: number, asked: number, notify: (message: string) => void) {
  if (got < asked) notify(`Dla tych ustawień dostępne: ${tasks(got)}.`);
}

/** What is said when `pickBankTasks` brings nothing back. */
export const NOT_PICKED = { no_tasks: "Nie ma jeszcze zadań dla tych ustawień.", no_mistakes: NO_MISTAKES, error: "Nie udało się wczytać zadań. Spróbuj ponownie." };

/** Starts a practice and opens it: its id, or null when nothing started (already said on screen). */
export function useStartPractice() {
  const { notify, notifyLimit } = useDashboard();
  const openSession = useOpenSession();
  /** `anyLevel`: the level is the student's usual one, not picked for this training; where the bank has no task at it, the mixed level. */
  const run = async (config: PracticeConfig, origin: PracticeOrigin = "custom", reason?: string, questionIds?: string[], paperSlug?: string, anyLevel = false): Promise<string | null> => {
    const under = startUnderWay();
    const open = (id: string) => openSession(id, under);
    // Nothing that counts starts offline (E8): the Start buttons are disabled; any other way in says why.
    if (connectionDown()) {
      notify("Wymaga połączenia", "error");
      return null;
    }
    const state = getState();
    const limit = practiceLimit(state);
    // The mode "Powtórka" without its tasks, wherever it starts: the student's mistakes, picked below (pickBankTasks).
    const ownMistakes = config.mode === "review" && !questionIds?.length && !paperSlug;
    if (ownMistakes) origin = "review";
    const ai = origin === "ai";
    // A review of the student's own wrong answers never counts; it holds at most a quiz's worth of them.
    const mistakeReview = ownMistakes || (isMistakeReview({ mode: config.mode, origin }) && !!questionIds?.length);
    let ids = mistakeReview ? questionIds?.slice(0, limit) : questionIds;
    // The plan's limits, as the server counts them (lib/dashboard/limits.ts): one calm line, nothing started.
    const local = practiceRefusal(state, { count: ids?.length || config.count, mistakeReview, wholePaper: !!paperSlug, ...(ai ? { aiMade: aiTrainingsMade(state, practiceUsageNow()) } : {}) });
    if (local) {
      notifyLimit(local);
      return null;
    }
    // A bank paper as a training ("Arkusz jako trening"): start_session with the paper, its tasks in its order.
    if (BANK_ON && paperSlug) {
      try {
        ids = await startBankPaper(paperSlug, config.subject, "training");
      } catch (error) {
        const refusal = refusalFromError(error, state.plan);
        if (refusal) notifyLimit(refusal);
        else notify("Nie udało się wczytać arkusza. Spróbuj ponownie.", "error");
        return null;
      }
      return open(createPractice({ ...config, count: ids.length }, origin, reason, ids));
    }
    // With the bank on, every start goes through start_session: a set of CKE tasks (a review, a practice run
    // again) as exactly those tasks; a set from the sample bank (the diagnostic, an old local review) as the
    // bank's own pick for the same settings. A sample paper run as a training ("custom" with its ids) only shows
    // without the bank. Without the bank, a chosen set goes in as it is.
    // A review of the server's verified mistakes (brief L) names bank tasks this browser may never have shown.
    const bankIds = BANK_ON ? (ids ?? []).filter((id) => isCkeTask(id) || (mistakeReview && UUID.test(id))) : [];
    const viaBank = BANK_ON ? bankIds.length > 0 || !ids || origin !== "custom" : !ids && origin !== "diagnostic";
    // A ready-made training (the library's cards, a recommendation, a review by topic) takes the bank's pick with
    // the shared fallbacks (pickBankTasks); the builder's own settings and exact task sets are asked as they are.
    if (viaBank && !bankIds.length && origin !== "custom" && origin !== "diagnostic") {
      const picked = await pickBankTasks(config, ai);
      if (ai) void refreshPracticeUsage();
      if (typeof picked === "string") {
        notify(NOT_PICKED[picked], "error");
        return null;
      }
      if ("reason" in picked) {
        notifyLimit(picked);
        return null;
      }
      if (ownMistakes) sayShort(picked.ids.length, Math.min(limit, config.count), notify);
      return open(createPractice({ ...picked.config, title: config.title }, origin, reason, picked.ids));
    }
    let pickOrder: string[] | undefined;
    if (viaBank) {
      const profile = activeProfile(getState());
      // The diagnostic (5b): the subject's roadmap in its order, one easy or medium CKE task per topic, picked by the server.
      if (origin === "diagnostic" && !bankIds.length) pickOrder = roadmapTopics(profile, getState().topicPrefs[profile.id] ?? {}, config.subject).map((topic) => topic.id).slice(0, 50);
      try {
        const session = await dataSource.getQuestions({
          subject: config.subject,
          ...(config.level && profile.exam === "matura" ? { exam: "matura" as const, level: config.level } : bankExamOf(profile, config.subject)),
          ...(pickOrder ? { topicKeys: pickOrder, diagnostic: true } : { topicKeys: config.topicIds }),
          difficulty: pickOrder ? "mixed" : config.difficulty,
          count: Math.min(limit, Math.max(1, bankIds.length || config.count)),
          mode: config.mode,
          // "Typy zadań": only those kinds' tasks (start_session filters.types).
          ...(config.kinds?.length && !bankIds.length ? { kinds: typesOfKinds(config.kinds) } : {}),
          ...(bankIds.length ? { taskIds: bankIds.slice(0, limit) } : {}),
          ...(pickOrder ? {} : setupRequest(config, state.plan, bankIds.length > 0)),
          ...(ai ? { ai } : {}),
        });
        ids = (session.order ?? session.tasks).map((task) => task.id);
        void refreshPracticeUsage();
      } catch (error) {
        const refusal = refusalFromError(error, state.plan);
        if (refusal) {
          notifyLimit(refusal);
          return null;
        }
        // The bank has no task for these settings (EX404 no_tasks): a fact, not a failure to retry.
        const empty = error instanceof DataError && error.code === "EX404" && error.message === "no_tasks";
        if (empty && anyLevel && config.difficulty !== "mixed") return run({ ...config, difficulty: "mixed" }, origin, reason, questionIds);
        notify(empty ? "Nie ma jeszcze zadań dla tych ustawień." : "Nie udało się wczytać zadań. Spróbuj ponownie.", "error");
        return null;
      }
    }
    if (origin === "custom" && !bankIds.length && ids) sayShort(ids.length, Math.min(limit, config.count), notify);
    return open(createPractice(config, origin, reason, ids, pickOrder));
  };
  return run;
}

/**
 * Builds a training the tutor proposed and says how it went instead of a
 * toast, so the caller closes or navigates only once it exists
 * (2026-11-16). With the bank on it goes through start_session like every
 * start: a set the bank has no task for (EX404 no_tasks) is asked again at
 * the mixed level, then for the whole subject; the first that returns tasks
 * is built, under the proposal's own title. Nothing is opened. A proposed
 * "Powtórka" holds the student's mistakes, as everywhere, and doesn't count.
 */
export async function buildProposal(config: PracticeConfig, origin: PracticeOrigin = "custom", reason?: string): Promise<{ outcome: "started"; id: string } | { outcome: "no_tasks" | "no_mistakes" | "error" } | { outcome: "limit"; refusal: PracticeRefusal }> {
  // The plan's limits first, as the server counts them (lib/dashboard/limits.ts).
  const mistakeReview = config.mode === "review";
  if (mistakeReview) origin = "review";
  const ai = origin === "ai";
  const local = practiceRefusal(getState(), { count: config.count, mistakeReview, ...(ai ? { aiMade: aiTrainingsMade(getState(), practiceUsageNow()) } : {}) });
  if (local) return { outcome: "limit", refusal: local };
  if (!BANK_ON) return { outcome: "started", id: createPractice(config, origin, reason) };
  const picked = await pickBankTasks(config, ai);
  if (ai) void refreshPracticeUsage();
  if (typeof picked === "string") return { outcome: picked };
  if ("reason" in picked) return { outcome: "limit", refusal: picked };
  return { outcome: "started", id: createPractice({ ...picked.config, title: config.title }, origin, reason, picked.ids) };
}

/** `buildProposal`, then the session it built opens. */
export function useStartProposal() {
  const router = useDashboardRouter();
  const { notifyLimit } = useDashboard();
  return async (config: PracticeConfig, origin: PracticeOrigin = "custom") => {
    const built = await buildProposal(config, origin);
    if (built.outcome === "started") router.push(`/dashboard/training/session/${built.id}`);
    // The plan's limits are said here, once, as the calm limit line; the caller only learns nothing started.
    if (built.outcome === "limit") notifyLimit(built.refusal);
    return built;
  };
}

export function SubjectMark({ subject, size = "sm" }: { subject: SubjectId; size?: "xs" | "sm" | "lg" }) {
  const data = SUBJECT_DATA[subject];
  return <AccentTile icon={data.icon} accent={data.accent} size={size} />;
}

/** Each subject's chip colour (PRODUCT.md: Matematyka blue, Polski green, Angielski lavender) as a #rrggbb, for the frost's light. */
export const SUBJECT_HUE: Record<SubjectId, string> = { math: "#60a5fa", polish: "#4ade80", english: "#a78bfa" };

/** Each subject's bar tint: its chip colour, faint enough to read over in either theme (dub's tinted breakdown rows). */
export const SUBJECT_TINT: Record<SubjectId, string> = { math: "bg-[#60a5fa]/15", polish: "bg-[#4ade80]/15", english: "bg-[#a78bfa]/15" };

/* ── Hero wash (dub's referral card, image copy 7.png) ───────────────────── */

/** dub's pastel wash behind the program logo, in each subject's colours: four soft lights. */
export const SUBJECT_WASH: Record<SubjectId, [string, string, string, string]> = {
  math: ["#bfdbfe", "#c7d2fe", "#a5f3fc", "#e9d5ff"],
  polish: ["#bbf7d0", "#d9f99d", "#a7f3d0", "#fef08a"],
  english: ["#ddd6fe", "#fbcfe8", "#c7d2fe", "#fde68a"],
};

/**
 * One accent as frost light, at the Start greeting's four strengths. Alpha
 * rather than light tints, so it keeps its full strength and its hue on the
 * dark theme. `tint` is a #rrggbb colour.
 */
export function washOf(tint: string): [string, string, string, string] {
  return [`${tint}4d`, `${tint}2b`, `${tint}26`, `${tint}0d`];
}

/** The Start greeting's wash: electric blue (#2563eb) alone, so the card takes no colour the page doesn't already use. */
export const BRAND_WASH = washOf("#2563eb");

/** Frosted glass for whatever rests on the frost; it lives with the kit's Card, which takes it as `glass`. */
export { GLASS } from "@/components/dashboard/ui";

/** The referral card's half fades in from the left, so the text beside it stays on white. */
const SIDE_FADE = "linear-gradient(to right, transparent, #000 45%)";

/** The four lights of the referral card's half: the strongest at the top, then the right edge, the foot and, faintest, inward. */
const sideWash = ([one, two, three, four]: [string, string, string, string]) =>
  `radial-gradient(at 78% 0%, ${one}, transparent 55%), radial-gradient(at 100% 75%, ${two}, transparent 50%), radial-gradient(at 62% 100%, ${three}, transparent 55%), radial-gradient(at 45% 35%, ${four}, transparent 50%)`;

/** The frost's grid: 28px hairlines at a breath of opacity, faded by `mask`. */
function FrostGrid({ mask }: { mask: string }) {
  return (
    <div
      className="absolute inset-0 text-[rgb(0_0_0/0.04)] opacity-60 [html[data-dashboard-theme=dark]_&]:text-[rgb(255_255_255/0.06)]"
      style={{
        backgroundImage: "linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)",
        backgroundSize: "28px 28px",
        maskImage: mask,
        WebkitMaskImage: mask,
      }}
    />
  );
}

/**
 * The frost on its own, filling the box it is put in, for a card that sets
 * its content on it: the grid over one colour's light (`tint`, #rrggbb).
 * `from="right"` is the referral card's half, as WashPanel draws it, for a
 * side cell; `from="below"` is a whole stage, the light rising from its floor
 * and the grid strongest there, for faces that stand on it; `from="corners"`
 * is a board of glass cards, lit from the top right — where the greeting's
 * own frost sits — and again from the bottom left, so every pane on it
 * catches some of the colour. The dark theme drops the colour and keeps the
 * grid, as WashPanel does (2026-11-13: no coloured glints on black).
 */
export function Frost({ tint, from = "below" }: { tint: string; from?: "below" | "right" | "corners" }) {
  const wash = washOf(tint);
  const [one, two, three, four] = wash;
  const layer = "absolute inset-0 [html[data-dashboard-theme=dark]_&]:hidden";
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {from === "right" ? (
        <>
          <div className={layer} style={{ backgroundImage: sideWash(wash), maskImage: SIDE_FADE, WebkitMaskImage: SIDE_FADE }} />
          <FrostGrid mask={SIDE_FADE} />
        </>
      ) : from === "corners" ? (
        <>
          <div className={layer} style={{ backgroundImage: `radial-gradient(55% 60% at 100% 0%, ${one}, transparent 70%), radial-gradient(50% 55% at 0% 100%, ${two}, transparent 70%), radial-gradient(45% 45% at 55% 50%, ${four}, transparent 70%)` }} />
          <FrostGrid mask="radial-gradient(90% 90% at 50% 50%, #000 35%, transparent 95%)" />
        </>
      ) : (
        <>
          <div className={layer} style={{ backgroundImage: `radial-gradient(55% 90% at 50% 120%, ${one}, transparent 70%), radial-gradient(40% 80% at 6% 112%, ${three}, transparent 70%), radial-gradient(40% 80% at 94% 112%, ${three}, transparent 70%), radial-gradient(60% 70% at 50% -30%, ${four}, transparent 70%)` }} />
          <FrostGrid mask="radial-gradient(85% 110% at 50% 100%, #000 25%, transparent 80%)" />
        </>
      )}
    </div>
  );
}

/**
 * dub's grey overview tray, frosted: the corners' light and the grid in one
 * colour under a group of glass cards (GLASS), so they read as panes over
 * the frost rather than paper on a table. Its gutters show the grid.
 */
export function FrostBoard({ tint, className, children }: { tint: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("relative overflow-hidden rounded-largecards bg-canvas-muted p-4", className)}>
      <Frost tint={tint} from="corners" />
      <div className="relative">{children}</div>
    </div>
  );
}

/**
 * The right half of dub's referral card: the wash and a faint grid fading in
 * from the left and, given `children`, a frosted tile in the middle holding
 * them, with two ghost tiles beside it when there are `ghosts`. Without
 * children it is the frost alone, for a card that lays its own content on it.
 * The dark theme drops the wash altogether (2026-11-13: coloured light on
 * black read as glare), leaving the grid and the glass tile on the black
 * card. Hidden below md, where the card's text takes the full width.
 *
 * The dark theme turns the white token near-black, so the frost's dark twins
 * are literal rgb.
 */
export function WashPanel({ colors, ghosts, children }: { colors: [string, string, string, string]; ghosts?: [IconComponent, IconComponent]; children?: React.ReactNode }) {
  const [First, Second] = ghosts ?? [];
  const ghost = "absolute grid size-9 place-items-center rounded-lg border border-white/70 bg-white/35 [html[data-dashboard-theme=dark]_&]:border-[rgb(255_255_255/0.08)] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.03)]";
  const ghostIcon = "size-4 text-black/15 [html[data-dashboard-theme=dark]_&]:text-[rgb(255_255_255/0.2)]";
  return (
    <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 hidden w-[58%] md:block">
      <div className="absolute inset-0 [html[data-dashboard-theme=dark]_&]:hidden" style={{ backgroundImage: sideWash(colors), maskImage: SIDE_FADE, WebkitMaskImage: SIDE_FADE }} />
      <FrostGrid mask={SIDE_FADE} />
      {children ? (
        <div className="absolute left-[62%] top-1/2 -translate-x-1/2 -translate-y-1/2">
          {First ? (
            <span className={cn(ghost, "-left-16 -top-7")}>
              <First className={ghostIcon} strokeWidth={1.75} />
            </span>
          ) : null}
          {Second ? (
            <span className={cn(ghost, "-bottom-9 -right-20")}>
              <Second className={ghostIcon} strokeWidth={1.75} />
            </span>
          ) : null}
          <div className="grid size-36 place-items-center rounded-[28px] border border-white/70 bg-white/45 shadow-[0_8px_30px_-12px_rgba(0,0,0,0.12)] backdrop-blur-sm [html[data-dashboard-theme=dark]_&]:border-[rgb(255_255_255/0.1)] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.04)]">{children}</div>
        </div>
      ) : null}
    </div>
  );
}

/** A subject's chip at the wash's size: the SubjectMark drawing, 72px. */
export function WashMark({ subject, className, style }: { subject: SubjectId; className?: string; style?: React.CSSProperties }) {
  const data = SUBJECT_DATA[subject];
  return (
    <span className={cn("grid size-[72px] place-items-center rounded-[20px] border border-black/5", accentStyles[data.accent].chip, className)} style={style}>
      <data.icon className="size-10" strokeWidth={2.25} />
    </span>
  );
}

/** A practice's score as a tinted badge: green from 75%, amber from 50%, red below. */
/** A practice's score: green when it went well, amber otherwise — the same miss colour as in practice, never red. */
export function ScoreBadge({ percent }: { percent: number }) {
  return <Badge tone={percent >= 75 ? "green" : "amber"}>{percent}%</Badge>;
}

/* ── Continue learning (§10) ─────────────────────────────────────────────── */

export function ContinueCard({ practice, primary = true }: { practice: Practice; primary?: boolean }) {
  const restart = useRestartPractice();
  const { press, busy } = useStartPress();
  const router = useDashboardRouter();
  const [menu, setMenu] = useState(false);
  const answered = Object.keys(practice.answers).length;
  const total = practice.questionIds.length;
  return (
    <li className="flex items-center gap-3 rounded-cards border border-ash bg-white p-4">
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg border border-ash bg-canvas-muted">
        <SubjectMark subject={practice.subject} size="xs" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-pretty text-sm font-medium text-charcoal sm:truncate">Kontynuuj: {practiceName(practice)}</span>
        <span className="mt-0.5 block text-xs text-fog">
          {answered} z {total} zadań · {timeAgo(practice.updatedAt)}
        </span>
        <span className="mt-2 block h-1 max-w-64 overflow-hidden rounded-full bg-paper-mist" aria-hidden>
          <span className="block h-full rounded-full bg-electric-blue" style={{ width: `${(answered / Math.max(1, total)) * 100}%` }} />
        </span>
      </span>
      <Link href={`/dashboard/training/session/${practice.id}`} className={buttonClass(primary ? "primary" : "secondary", "sm")}>
        Kontynuuj
      </Link>
      <Popover
        open={menu}
        onOpenChange={setMenu}
        label="Opcje treningu"
        className="w-52 p-1"
        trigger={(props) => (
          <button type="button" {...props} aria-label="Opcje treningu" className="grid size-8 shrink-0 place-items-center rounded-lg text-fog outline-none transition-colors hover:bg-paper-mist hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
            <EllipsisVertical className="size-4" aria-hidden />
          </button>
        )}
      >
        <div role="menu">
          <MenuItem
            icon={RotateCcw}
            busy={busy("restart")}
            onClick={() => void press("restart", () => restart(practice))}
          >
            Od nowa
          </MenuItem>
          <MenuItem icon={Eye} onClick={() => router.push(`/dashboard/training/${practice.id}`)}>
            Szczegóły
          </MenuItem>
        </div>
      </Popover>
    </li>
  );
}

/* ── Recommendations (§14) ───────────────────────────────────────────────── */

export const SOURCE_ICON: Record<Recommendation["source"], IconComponent> = { roadmap: MapIcon, mistakes: Repeat, analytics: Sparkles, diagnostic: BookOpenCheck };

export function RecommendationRow({ item, compact = false, primary = !compact }: { item: Recommendation; compact?: boolean; primary?: boolean }) {
  const start = useStartPractice();
  const { press, busy } = useStartPress();
  const offline = useOffline();
  const Icon = SOURCE_ICON[item.source];
  return (
    <li className={cn("flex items-center gap-3", compact ? "py-2" : "rounded-cards border border-ash bg-white p-4")}>
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg border border-ash bg-canvas-muted">
        <Icon className="size-4 text-charcoal" strokeWidth={1.75} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className={cn("text-sm font-medium text-charcoal", compact ? "truncate" : "text-pretty sm:truncate")}>{item.title}</span>
          {compact ? null : <Badge>{SOURCE_LABEL[item.source]}</Badge>}
        </span>
        {item.reason ? <span className={cn("block text-xs text-fog", compact ? "truncate" : "mt-0.5 text-pretty")}>{item.reason}</span> : null}
        {compact ? null : (
          <span className="mt-2 flex flex-wrap gap-1">
            <Chip>{tasks(item.config.count)}</Chip>
            <Chip>{MODE_LABEL[item.config.mode]}</Chip>
            <Chip>{DIFFICULTY_LABEL[item.config.difficulty]}</Chip>
          </span>
        )}
      </span>
      <NeedsConnection>
        <Button variant={primary ? "primary" : "secondary"} size="sm" icon={compact ? CirclePlay : undefined} busy={busy("go")} disabled={offline} onClick={() => void press("go", () => start(item.config, item.source === "diagnostic" ? "diagnostic" : "recommended", item.reason))}>
          Zacznij
        </Button>
      </NeedsConnection>
    </li>
  );
}

/* ── Recent work (§10) ───────────────────────────────────────────────────── */

export const EVENT_ICON: Record<ActivityEvent["kind"], IconComponent> = {
  practice_started: CirclePlay,
  practice_completed: CheckCircle2,
  simulation_completed: Timer,
  simulation_ended: Timer,
  topic_status: MapIcon,
  roadmap_change: MapIcon,
  profile: UserRound,
  routine_run: Repeat,
  memory: Zap,
};

const STATUS_BY_LABEL = Object.fromEntries(Object.entries(STATUS_LABEL).map(([status, label]) => [label, status as TopicStatus]));

/** The event's subject: its own, or the topic's when it links to one. */
export function eventSubject(event: ActivityEvent): SubjectId | undefined {
  if (event.subject) return event.subject;
  const topicId = event.href?.match(/\/roadmap\/topics\/([^/?#]+)/)?.[1];
  return topicId ? TOPICS[decodeURIComponent(topicId)]?.subject : undefined;
}

/**
 * A topic-status event's title split at its status ("Renesans: Opanowany" →
 * "Renesans" and the Opanowany badge); any other title whole.
 */
/**
 * A practice's name told apart from its namesakes: a mixed session names its
 * topics ("Mieszany · Procenty, Funkcje +2") from the questions it holds.
 */
export function practiceName(practice: Practice) {
  if (!/^Trening mieszany$|^Mieszany$/.test(practice.title)) return practice.title;
  const names = [...new Set(practice.questionIds.map((id) => (getQuestion(id) ?? summaryOf(id))?.topicName).filter((name): name is string => !!name))];
  if (!names.length) return practice.title;
  return `Mieszany · ${names.slice(0, 2).join(", ")}${names.length > 2 ? ` +${names.length - 2}` : ""}`;
}

/** An activity's title with the object first: "Rozpoczęto trening: Układy równań" → "Układy równań" (the row's icon carries the verb). */
export function eventObject(title: string) {
  return title.replace(/^(Rozpoczęto|Ukończono|Zakończono|Oddano|Rozpoczęto|Przerwano)\s[^:]*:\s+/, "");
}

function eventTitle(event: ActivityEvent): { title: string; status?: TopicStatus } {
  if (event.kind !== "topic_status") return { title: eventObject(event.title) };
  const cut = event.title.lastIndexOf(": ");
  const status = cut > 0 ? STATUS_BY_LABEL[event.title.slice(cut + 2)] : undefined;
  return status ? { title: event.title.slice(0, cut), status } : { title: event.title };
}

/**
 * dub's customer activity timeline (screenshot 06): an icon on a thin line,
 * the event, then its chips — the subject, the status a topic reached, the
 * detail's parts ("9/10 poprawnych", "90%") — and the time.
 */
export function RecentWork({ events, empty, dense = false }: { events: ActivityEvent[]; empty?: React.ReactNode; dense?: boolean }) {
  const state = useDashboardState();
  if (!events.length) return <>{empty}</>;
  // A practice's row takes the practice's own name (a mixed one names its topics), so namesakes are told apart.
  const practiceOf = (event: ActivityEvent) => {
    const id = event.href?.match(/\/training\/(?:session\/)?([^/?#]+)$/)?.[1];
    return id ? state.practices.find((candidate) => candidate.id === id || candidate.bankSessionId === id) : undefined;
  };
  return (
    <ol className="relative">
      {events.map((event, index) => {
        const Icon = EVENT_ICON[event.kind];
        const subject = eventSubject(event);
        const { title: raw, status } = eventTitle(event);
        const practice = practiceOf(event);
        const title = practice ? practiceName(practice) : raw;
        const parts = event.detail?.split(" · ").filter(Boolean) ?? [];
        // A result is one badge, its percent; the points and counts beside it said the same thing again.
        const percent = parts.find((part) => /^\d+%$/.test(part));
        const rest = parts.filter((part) => part !== percent && !/^\d+\/\d+/.test(part));
        const running = practice?.status === "in_progress" ? practice : undefined;
        const chips = subject || status || parts.length || running;
        const body = (
          <>
            <span aria-hidden className="relative z-10 grid size-7 shrink-0 place-items-center rounded-full border border-ash bg-white">
              <Icon className="size-3.5 text-steel" strokeWidth={1.75} />
            </span>
            <span className="min-w-0 flex-1 pb-0.5">
              <span className="block truncate text-sm text-charcoal">{title}</span>
              {chips ? (
                <span className={cn("flex flex-wrap items-center gap-1", dense ? "mt-1" : "mt-1.5")}>
                  {subject ? (
                    <Chip>
                      <SubjectMark subject={subject} size="xs" />
                      {SUBJECT_SHORT[subject]}
                    </Chip>
                  ) : null}
                  {status ? <StatusBadge status={status} /> : null}
                  {rest.map((part) => (
                    <Chip key={part}>{part}</Chip>
                  ))}
                  {percent ? <ScoreBadge percent={Number.parseInt(percent, 10)} /> : null}
                  {running ? (
                    <Badge tone="blue">
                      W toku · {Object.keys(running.answers).length}/{running.questionIds.length}
                    </Badge>
                  ) : null}
                </span>
              ) : null}
            </span>
            <time dateTime={event.at} title={formatDateTime(event.at)} className="shrink-0 pt-0.5 text-xs tabular-nums text-fog">
              {timeAgo(event.at)}
            </time>
          </>
        );
        return (
          <li key={event.id} className="relative">
            {index < events.length - 1 ? <span aria-hidden className="absolute left-3.5 top-8 h-[calc(100%-1.75rem)] w-px bg-ash" /> : null}
            {event.href ? (
              <Link href={event.href} className={cn("-mx-2 flex items-start gap-3 rounded-lg px-2 outline-none transition-colors hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-black/50", dense ? "py-1.5" : "py-2.5")}>
                {body}
              </Link>
            ) : (
              <div className={cn("flex items-start gap-3", dense ? "py-1.5" : "py-2.5")}>{body}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/* ── Practice rows (dub's link cards) ────────────────────────────────────── */

const ORIGIN_LABEL: Record<PracticeOrigin, string> = { custom: "Zapisany", library: "Z biblioteki", recommended: "Polecany", ai: "Od Korepetytora AI", review: "Powtórka", diagnostic: "Quiz diagnostyczny", routine: "Z rutyny", simulation: "Po symulacji" };

/**
 * One practice as dub draws a short link (screenshot 01): its round mark,
 * the title with small chips, the source and date under it, then the score
 * and a "⋮" menu on the right. The whole card opens it.
 */
export function PracticeRow({ practice }: { practice: Practice }) {
  const restart = useRestartPractice();
  const { press, busy } = useStartPress();
  const router = useDashboardRouter();
  const { notify } = useDashboard();
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const score = scoreAnswers(practice.questionIds, practice.answers);
  const done = practice.status === "completed";
  const href = done ? `/dashboard/training/${practice.id}` : `/dashboard/training/session/${practice.id}`;
  const answered = Object.keys(practice.answers).length;

  return (
    <li className="group relative flex items-center gap-3 rounded-cards border border-ash bg-white px-4 py-3 transition-[border-color,box-shadow] duration-150 hover:border-smoke hover:shadow-[0_4px_12px_0_rgba(0,0,0,0.05)]">
      <span className="grid size-9 shrink-0 place-items-center rounded-full border border-ash bg-gradient-to-b from-white to-paper-mist">
        <SubjectMark subject={practice.subject} size="xs" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <Link href={href} className="truncate text-sm font-semibold text-charcoal outline-none after:absolute after:inset-0 after:rounded-cards focus-visible:after:ring-2 focus-visible:after:ring-black/50">
            {practiceName(practice)}
          </Link>
          {practice.mode !== "learning" ? (
            <span className="hidden shrink-0 sm:flex">
              <Chip>{MODE_LABEL[practice.mode]}</Chip>
            </span>
          ) : null}
        </span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-fog">
          <ArrowRight className="size-3 shrink-0 text-silver" aria-hidden />
          <span className="min-w-0 truncate">
            {SUBJECT_DATA[practice.subject].name} · {ORIGIN_LABEL[practice.origin]}
          </span>
          <span className="shrink-0">· {formatDate(practice.completedAt ?? practice.createdAt)}</span>
        </span>
      </span>
      {done ? (
        <span className="relative flex shrink-0 flex-col-reverse items-end gap-1 sm:flex-row sm:items-center sm:gap-2">
          <span className="whitespace-nowrap text-xs tabular-nums text-steel">
            {score.points}/{score.max} pkt
          </span>
          <ScoreBadge percent={score.percent} />
        </span>
      ) : (
        <Badge tone="blue" className="relative">
          W toku · {answered}/{practice.questionIds.length}
        </Badge>
      )}
      <Popover
        open={menu}
        onOpenChange={setMenu}
        label="Opcje treningu"
        className="w-52 p-1"
        trigger={(props) => (
          <button type="button" {...props} aria-label="Opcje treningu" className="relative grid size-8 shrink-0 place-items-center rounded-lg text-fog outline-none transition-colors hover:bg-paper-mist hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
            <EllipsisVertical className="size-4" aria-hidden />
          </button>
        )}
      >
        <div role="menu">
          <MenuItem icon={done ? Eye : Play} onClick={() => router.push(href)}>
            {done ? "Zobacz odpowiedzi" : "Kontynuuj"}
          </MenuItem>
          <MenuItem
            icon={RotateCcw}
            busy={busy("restart")}
            onClick={() => void press("restart", () => restart(practice))}
          >
            Rozwiąż od nowa
          </MenuItem>
          <MenuItem
            icon={Trash2}
            danger
            onClick={() => {
              setMenu(false);
              setConfirm(true);
            }}
          >
            Usuń z historii
          </MenuItem>
        </div>
      </Popover>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Usunąć trening z historii?"
        description="Odpowiedzi z tego treningu przestaną się liczyć do statystyk i roadmapy."
        confirmLabel="Usuń"
        danger
        onConfirm={() => {
          setConfirm(false);
          deletePractice(practice.id);
          notify("Usunięto trening z historii.");
        }}
      />
    </li>
  );
}

export function MenuItem({ icon: Icon, onClick, danger = false, busy = false, children }: { icon: IconComponent; onClick: () => void; danger?: boolean; /** Starting: the loader takes the icon's place. */ busy?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="menuitem"
      aria-busy={busy || undefined}
      onClick={onClick}
      className={cn("flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm outline-none transition-colors duration-75 hover:bg-ash/50 focus-visible:bg-ash/50 active:bg-ash/80", danger ? "text-alert-red" : "text-charcoal")}
    >
      {busy ? <Spinner className="size-4 text-steel" /> : <Icon className={cn("size-4", danger ? "text-alert-red" : "text-steel")} strokeWidth={1.75} aria-hidden />}
      {children}
    </button>
  );
}

/** A small link to the full list (dub's "View all"). */
export function ViewAll({ href, children = "Zobacz wszystkie" }: { href: string; children?: React.ReactNode }) {
  return (
    <Link href={href} className={buttonClass("secondary", "xs")}>
      {children}
    </Link>
  );
}

/** A line in a card that opens a page, with a chevron that nudges on hover. */
export function LinkRow({ href, icon: Icon, children, meta }: { href: string; icon?: IconComponent; children: React.ReactNode; meta?: React.ReactNode }) {
  return (
    <Link href={href} className="group -mx-2 flex h-10 items-center gap-3 rounded-lg px-2 text-sm text-charcoal outline-none transition-colors duration-75 hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-black/50">
      {Icon ? <Icon className="size-4 shrink-0 text-steel" strokeWidth={1.75} aria-hidden /> : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {meta ? <span className="shrink-0 text-xs tabular-nums text-fog">{meta}</span> : null}
      <ChevronRight className="size-3.5 shrink-0 text-silver transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-fog" aria-hidden />
    </Link>
  );
}

