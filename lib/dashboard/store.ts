"use client";

import { isStep, isWhole } from "@/lib/dashboard/courses";
import { takeTag, testModeOn } from "@/lib/ai/testTags";
import { askedByName } from "@/lib/ai/permission";
import { reportNetworkFailure } from "@/lib/dashboard/connection";
import { isLeaving, releasePreviousAccountData } from "@/lib/dashboard/session";
import { useSyncExternalStore } from "react";
import { getQuestion, questionOf, grade, similarQuestion } from "@/lib/dashboard/bank";
import { CHAPTER_BY_ID, SUBJECT_IDS, TOPICS, examName, roadmapTopics } from "@/lib/dashboard/curriculum";
import { RETIRED_DEMO_EMAIL } from "@/lib/dashboard/demo";
import {
  STATUS_LABEL,
  answerLog,
  askedIn,
  chaptersFor,
  dayKey,
  decodeSharedTraining,
  weekKey,
  diagnosticIds,
  formatDateLong,
  mistakesByConcept,
  pickQuestions,
  pickTopics,
  practiceLimit,
  recommendations,
  messageCost,
  scoreAnswers,
  sessionOf,
  sessionLimitMessage,
  aiPlan,
  runningSitting, SITTING_LINE,
  sessionsLeft, stepsStopped,
  simulationsLeft,
  strengths,
  topicStatsMap,
  trainingLength,
} from "@/lib/dashboard/engine";
import { PAPER_BY_ID, onBankPapersRegistered, paperQuestionIds, paperShown, paperTitle } from "@/lib/dashboard/papers";
import { BANK_MODE } from "@/lib/dashboard/bankMode";
import { DEFAULT_AI_PLANS, monthRenewal } from "@/lib/ai/planDefaults";
import { PLAN_LIMITS } from "@/lib/dashboard/plans";
import { practiceRefusal, resetTime } from "@/lib/dashboard/limits";
import { stepRef } from "@/lib/ai/course";
import { askRemoteTutor, keepLostDraft, NEXT_CHAT, remoteTutor, stopRemote, tutorAnswering, type RemoteAsk, type RemoteReply, type RemoteRequest, type RoadmapChange, type Settled } from "@/lib/dashboard/ai/remote";
import { kindOf, pendingAsk, type PendingAsk } from "@/lib/dashboard/ai/asks";
import { bankIdsOf, keepOpenSessions, rowOf, sessionHolding } from "@/lib/dashboard/bank/cke";
import { mergeCopies } from "@/lib/dashboard/mergeCopies";
import { chatTitle, respond } from "@/lib/dashboard/tutor";
import type { ActivityEvent, Agent, Answer, Chat, ChatAttachment, ChatMessage, ChatRequest, DashboardState, ExamProfile, MemoryItem, MemorySection, NotificationKey, PaperMark, Planned, PlanTier, Practice, PracticeConfig, PracticeOrigin, Profile, Routine, Settings, SimulationAttempt, SubjectId, TopicChange, TutorAction } from "@/lib/dashboard/types";
import type { TopicStats } from "@/lib/dashboard/engine";
import { MATURA_DATE, E8_DATE } from "@/lib/examDates";
import { topicsCount } from "@/lib/dashboard/content";
import { NOTIFY_DEFAULTS, RETIRED_NOTIFICATION_KEYS } from "@/lib/notify/categories";

/*
 * The dashboard's store — one student's data, kept in this browser's
 * localStorage (PLACEHOLDER for the platform's own backend: no account is
 * read and nothing leaves the device). Every page reads it with
 * `useDashboardState()` and changes it only through the actions below, so
 * the rules of fullPlatform.md live in one place:
 *
 *   Auto-save (§25)    every answer, every question change and the clock are
 *                      written as they happen; closing the tab loses nothing.
 *   Everything connects (§3)  finishing a practice or a simulation records
 *                      what moved on the roadmap, writes the activity feed
 *                      and refreshes what the tutor remembers.
 *   Limits (§28)       the plan caps questions per practice, AI messages a
 *                      day, simulations and routines.
 *
 * Another tab's changes arrive through the storage event, so two tabs of the
 * dashboard stay in step.
 */

const KEY = "examax:dashboard:v1";

/* ── Initial state ───────────────────────────────────────────────────────── */

function isoDay(date: Date) {
  return dayKey(date);
}

/** "Chrome · macOS" — this browser, for the sessions list. */
export function deviceName() {
  if (typeof navigator === "undefined") return "Ta przeglądarka";
  const agent = navigator.userAgent;
  const browser = /Edg\//.test(agent) ? "Edge" : /Firefox\//.test(agent) ? "Firefox" : /Chrome\//.test(agent) ? "Chrome" : /Safari\//.test(agent) ? "Safari" : "Przeglądarka";
  const system = /iPhone|iPad/.test(agent) ? "iOS" : /Android/.test(agent) ? "Android" : /Mac OS X/.test(agent) ? "macOS" : /Windows/.test(agent) ? "Windows" : /Linux/.test(agent) ? "Linux" : "";
  return system ? `${browser} · ${system}` : browser;
}

/*
 * What is on before the student chooses: Supabase Auth's own account mails, and Examax's notices as NOTIFY_DEFAULTS sets
 * them (brief N1, 8 Dec 2026). A push switch that is on delivers only after this browser's permission, asked from the
 * existing prompt; the onboarding's reminders answer, once given, is saved and wins.
 */
const NOTIFICATION_DEFAULTS: Settings["notifications"] = {
  verification: { email: true, push: false },
  // What Examax sends: the same defaults the sender falls back to (lib/notify/categories.ts).
  ...NOTIFY_DEFAULTS,
};

export function uid(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function defaultProfile(now: Date): ExamProfile {
  return { id: "profile_main", exam: "matura", level: "basic", extendedSubject: null, subjects: [...SUBJECT_IDS], examDate: isoDay(MATURA_DATE), pace: 5, confidence: 1, createdAt: now.toISOString() };
}

export function initialState(now = new Date(), device = deviceName()): DashboardState {
  const sessionId = "session_current";
  return {
    version: 1,
    createdAt: now.toISOString(),
    // No name until the student gives one (E9a): the demo's "Ala Nowak" stays in the sample history only (seed.ts).
    profile: { firstName: "", lastName: "", email: "", age: null, avatar: null, source: null },
    onboarding: "pending",
    tour: "pending",
    passkeyPrompt: "pending",
    aiIntro: "pending",
    plan: "free",
    profiles: [defaultProfile(now)],
    activeProfileId: "profile_main",
    topicPrefs: {},
    diagnosticsDone: {},
    practices: [],
    templates: [],
    simulations: [],
    chats: [],
    agents: [],
    routines: [],
    memory: [],
    memoryDismissed: [],
    activity: [],
    usage: { day: isoDay(now), sessions: 0, week: weekKey(now), weekSessions: 0 },
    settings: {
      appearance: "light",
      hintLevel: 3,
      explanationStyle: "steps",
      ai: { tone: "warm", proactive: true, useMemory: true, autoMemory: true, historyAccess: "ask", permissions: {} },
      difficulty: "medium",
      length: 10,
      reminders: { push: false, email: false, time: "18:00", days: [1, 2, 3, 4, 5] },
      notifications: NOTIFICATION_DEFAULTS,
      textSize: "standard",
      reduceMotion: false,
      dailyGoal: null,
    },
    security: {
      passwordChangedAt: null,
      passkeys: [],
      providers: { google: false, microsoft: false },
      sessions: [{ id: sessionId, device, startedAt: now.toISOString(), current: true }],
      logins: [{ id: "login_first", at: now.toISOString(), method: "E-mail i hasło", device }],
    },
  };
}

/** What the server renders and the first client paint hydrates against — fixed, so both agree. */
const SERVER_STATE = initialState(new Date("2026-10-01T09:00:00"), "Ta przeglądarka");

/** Fills in fields a state saved by an older build does not have. */
/*
 * Sittings saved but not shown (SIT, 16 Dec 2026): a sitting whose paper this browser doesn't know yet (a new or
 * cleared browser, the bank list not loaded), or an old sample paper while the bank is on (papers.ts `paperShown`),
 * with its activity lines. They're kept aside as saved, never deleted: every write puts them back next to the state,
 * and a paper registering later brings its sittings back into view.
 */
let hiddenSittings: { simulations: SimulationAttempt[]; activity: ActivityEvent[] } = { simulations: [], activity: [] };

const linesOf = (activity: ActivityEvent[] | undefined, ids: ReadonlySet<string>) => (activity ?? []).filter((event) => !!event.href && [...ids].some((id) => event.href!.includes(`/attempt/${id}`)));

/** Takes the unshown sittings and their activity lines out of a loaded copy, into hiddenSittings (replacing what it held). */
function hideUnshownSittings(saved: Partial<DashboardState>) {
  const hidden = (saved.simulations ?? []).filter((attempt) => !paperShown(PAPER_BY_ID[attempt.paperId]));
  const ids = new Set(hidden.map((attempt) => attempt.id));
  const lines = linesOf(saved.activity, ids);
  hiddenSittings = { simulations: hidden, activity: lines };
  if (!ids.size) return;
  const lineIds = new Set(lines.map((event) => event.id));
  saved.simulations = saved.simulations?.filter((attempt) => !ids.has(attempt.id));
  saved.activity = saved.activity?.filter((event) => !lineIds.has(event.id));
}

/** The state as stored: the shown state plus the hidden sittings, merged by id (the state's copy wins). */
function stored(state: DashboardState): DashboardState {
  const { simulations, activity } = hiddenSittings;
  if (!simulations.length && !activity.length) return state;
  const sittingIds = new Set(state.simulations.map((attempt) => attempt.id));
  const lineIds = new Set(state.activity.map((event) => event.id));
  return { ...state, simulations: [...state.simulations, ...simulations.filter((attempt) => !sittingIds.has(attempt.id))], activity: [...state.activity, ...activity.filter((event) => !lineIds.has(event.id))] };
}

/** Puts an item into a newest-first list at its date's place, leaving the rest in their order. */
function insertByDate<T>(list: T[], item: T, dateOf: (item: T) => string) {
  const index = list.findIndex((other) => dateOf(other) < dateOf(item));
  list.splice(index === -1 ? list.length : index, 0, item);
}

/** Papers registered (papers.ts): the hidden sittings whose paper is now shown come back, with their lines, in date order. */
function restoreShownSittings() {
  if (!current || !hiddenSittings.simulations.length) return;
  const back = hiddenSittings.simulations.filter((attempt) => paperShown(PAPER_BY_ID[attempt.paperId]));
  if (!back.length) return;
  const ids = new Set(back.map((attempt) => attempt.id));
  const lines = linesOf(hiddenSittings.activity, ids);
  const lineIds = new Set(lines.map((event) => event.id));
  hiddenSittings = { simulations: hiddenSittings.simulations.filter((attempt) => !ids.has(attempt.id)), activity: hiddenSittings.activity.filter((event) => !lineIds.has(event.id)) };
  const next = structuredClone(current);
  for (const attempt of back) if (!next.simulations.some((other) => other.id === attempt.id)) insertByDate(next.simulations, attempt, (item) => item.startedAt);
  for (const event of lines) if (!next.activity.some((other) => other.id === event.id)) insertByDate(next.activity, event, (item) => item.at);
  // Not the student's change: no commit (the server already has them); one emit.
  current = next;
  emit();
}
onBankPapersRegistered(restoreShownSittings);

function migrate(saved: Partial<DashboardState>): DashboardState {
  const base = initialState();
  hideUnshownSittings(saved);
  // One request a message (until 20 Dec 2026) is the first of a list now.
  for (const chat of saved.chats ?? []) {
    for (const message of chat.messages as Array<ChatMessage & { action?: TutorAction; actionState?: "pending" | "done" | "declined" }>) {
      if (message.action) message.actions ??= [{ id: "a0", action: message.action, state: message.actionState ?? "pending" }];
      delete message.action;
      delete message.actionState;
    }
    if (chat.ask) chat.ask.item ??= "a0";
  }
  // The parent view was removed from the panel (2026-10-31): an older save's invite is dropped.
  if (saved.settings) delete (saved.settings as { parent?: unknown }).parent;
  // "Zaawansowany" is no longer a level to pick (2026-11-16): a default saved as it is Mieszany now.
  if (saved.settings && (saved.settings as { difficulty?: string }).difficulty === "advanced") saved.settings.difficulty = "mixed";
  // No demo address (F2, 6 Dec 2026): a copy saved by an older build loses the one it was seeded with.
  if (saved.profile?.email === RETIRED_DEMO_EMAIL) saved.profile = { ...saved.profile, email: "" };
  // Login alerts, password changes, roadmap proposals and Rutyny left Powiadomienia (E9b): their stored switches go.
  if (saved.settings?.notifications) for (const key of RETIRED_NOTIFICATION_KEYS) delete (saved.settings.notifications as Record<string, unknown>)[key];
  // A failed plan read belongs to the visit it happened in (nit 2, 7 Dec 2026): a new load reads again.
  delete saved.planReadFailed;
  // The permission pane (AI-core item 0): "Układa treningi od razu" is gone, whatever it was set to, and a history
  // request from before it names no server message, so it can't be answered: the tutor asks again.
  if (saved.settings?.ai) delete (saved.settings.ai as { autoPractice?: unknown }).autoPractice;
  for (const chat of saved.chats ?? []) delete (chat as { consent?: unknown }).consent;
  return {
    ...base,
    ...saved,
    profile: { ...base.profile, ...saved.profile },
    // The extended subject arrived on 2026-11-21 (D2): an older profile has none, so every subject is on the basic level until one is chosen.
    ...(saved.profiles ? { profiles: saved.profiles.map((profile) => ({ ...profile, extendedSubject: profile.extendedSubject ?? null })) } : {}),
    settings: {
      ...base.settings,
      ...saved.settings,
      reminders: { ...base.settings.reminders, ...saved.settings?.reminders },
      ai: { ...base.settings.ai, ...saved.settings?.ai },
      notifications: { ...base.settings.notifications, ...saved.settings?.notifications },
    },
    security: { ...base.security, ...saved.security },
    // Before study sessions the day counted AI messages (`usage.ai`); that count is dropped, not carried over.
    // The weekly count arrived on 2026-11-14: an older save starts it at 0.
    usage: {
      day: typeof saved.usage?.day === "string" ? saved.usage.day : base.usage.day,
      sessions: Number(saved.usage?.sessions) || 0,
      week: typeof saved.usage?.week === "string" ? saved.usage.week : base.usage.week,
      weekSessions: Number(saved.usage?.weekSessions) || 0,
    },
  } as DashboardState;
}

/* ── The store ───────────────────────────────────────────────────────────── */

let current: DashboardState | null = null;
const listeners = new Set<() => void>();
let saveTimer: number | undefined;
/** The browser's copy as this tab last read or wrote it: what differs from it here is this tab's own, not yet written. */
let written: { raw: string; state: DashboardState } | null = null;
/** What this tab's last change was written over: for a moment another tab may not have seen it, and its own copy comes without it. */
let over: { state: DashboardState; at: number } | null = null;
const CROSSING = 1000;
/** Whether the save waiting holds a change made here, not only a merge being put back (which must not start another round). */
let ownChange = false;
keepOpenSessions(() => new Set([...getState().practices, ...getState().simulations].flatMap((own) => (own.status === "in_progress" && own.bankSessionId ? [own.bankSessionId] : []))));

/*
 * Whose copy this is (E2, DATA-CONTRACT §9.1): once the server has said who the student is, the browser keeps their
 * copy under their own key, so two accounts on one browser never mix. Before that (or without the server) the copy
 * stays under the one key it always had.
 */
const OWNER_KEY = "examax:dashboard:owner";
let owner: string | null | undefined;

function storageKey() {
  if (owner === undefined) {
    try {
      owner = window.localStorage.getItem(OWNER_KEY);
    } catch {
      owner = null;
    }
  }
  return owner ? `${KEY}:${owner}` : KEY;
}

/** The one plain error line (AI-core item 3); "Spróbuj ponownie" under it sends the same again. */
const FAILED_LINE = "Korepetytor jest chwilowo niedostępny.";

/** A page closed in the middle of a reply: its words stay, and a bubble that had none says so instead of "Myśli…" for ever. */
function closeInterrupted(state: DashboardState): DashboardState {
  for (const chat of state.chats) {
    chat.messages = chat.messages.map((message, index) => {
      if (message.role !== "assistant" || (!message.streaming && (message.text || message.actions?.length))) return message;
      const rest = { ...message };
      delete rest.streaming;
      delete rest.tool;
      if (message.text) return { ...rest, suggestions: ["Dalej"] };
      const asked = chat.messages[index - 1];
      return { ...rest, text: "Odpowiedź została przerwana.", local: true, ...(asked?.role === "user" ? { retry: { text: asked.text, attachments: asked.attachments } } : {}) };
    });
  }
  return state;
}

function load(): DashboardState {
  if (current) return current;
  try {
    const raw = window.localStorage.getItem(storageKey());
    // A new copy (another account's key, or none) never carries the last copy's hidden sittings.
    hiddenSittings = { simulations: [], activity: [] };
    current = raw ? closeInterrupted(migrate(JSON.parse(raw))) : initialState();
    written = raw ? { raw, state: current } : null;
    over = null;
  } catch {
    current = initialState();
    written = null;
  }
  return current;
}

const saveFailures = new Set<() => void>();

/** Called when a save fails (storage full or blocked), so the panel can say so instead of failing silently. */
export function onSaveFailure(listener: () => void) {
  saveFailures.add(listener);
  return () => {
    saveFailures.delete(listener);
  };
}

/** Development only (the Dane pill): tell the panel a save failed, to review the storage-full toast. */
export function simulateSaveFailure() {
  for (const listener of saveFailures) listener();
}

/**
 * Another tab's copy, with what this tab has changed and not yet written laid over it, record by record: two tabs that
 * wrote at the same moment lost one's change, and the question on screen or a draft with it (24 Dec 2026). True when the
 * other's copy lacks something of this one's.
 */
function take(raw: string) {
  hiddenSittings = { simulations: [], activity: [] };
  const theirs = migrate(JSON.parse(raw));
  const base = over && Date.now() - over.at < CROSSING ? over.state : saveTimer !== undefined ? written?.state : undefined;
  current = base && current ? mergeCopies(base, current, theirs) : theirs;
  written = { raw, state: theirs };
  return !!base && JSON.stringify(current) !== JSON.stringify(theirs);
}

/** Writes this tab's copy, over what another tab may have written since. */
function write() {
  const raw = window.localStorage.getItem(storageKey());
  const behind = !!raw && !!written && raw !== written.raw;
  if (behind) take(raw);
  saveTimer = undefined;
  if (ownChange && written) over = { state: written.state, at: Date.now() };
  ownChange = false;
  const mine = JSON.stringify(stored(current!));
  window.localStorage.setItem(storageKey(), mine);
  written = { raw: mine, state: current! };
  if (behind) emit();
}

function save(own = true) {
  if (own) ownChange = true;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      if (current) write();
    } catch {
      // Storage full or blocked: the session keeps working in memory, and the panel is told.
      for (const listener of saveFailures) listener();
    } finally {
      saveTimer = undefined;
    }
  }, 120);
}

/** Writes the pending save now: before a full navigation, which would drop the 120 ms timer (the sample account, D2), and as the page is closed or hidden. */
export function flushSave() {
  // Signing out has wiped this browser's copy: nothing may write it back.
  if (saveTimer === undefined || !current || isLeaving()) return;
  window.clearTimeout(saveTimer);
  try {
    write();
  } catch {
    for (const listener of saveFailures) listener();
  } finally {
    saveTimer = undefined;
  }
}

function emit() {
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  if (event.key !== storageKey()) return;
  try {
    if (event.newValue) {
      if (take(event.newValue)) save(false);
    } else {
      hiddenSittings = { simulations: [], activity: [] };
      current = initialState();
      written = null;
      over = null;
    }
  } catch {
    return;
  }
  emit();
}

const onHidden = () => {
  if (document.visibilityState === "hidden") flushSave();
};

function subscribe(listener: () => void) {
  if (!listeners.size && typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
    window.addEventListener("pagehide", flushSave);
    document.addEventListener("visibilitychange", onHidden);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size || typeof window === "undefined") return;
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("pagehide", flushSave);
    document.removeEventListener("visibilitychange", onHidden);
  };
}

export function getState(): DashboardState {
  return typeof window === "undefined" ? SERVER_STATE : load();
}

/** The whole state; derive from it with useMemo. Stable until something changes. */
export function useDashboardState(): DashboardState {
  return useSyncExternalStore(subscribe, getState, () => SERVER_STATE);
}

/** False on the server and through hydration, true once the saved state is in. */
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

/** Applies a change to a copy of the state, saves it, and tells every page. */
function mutate(recipe: (draft: DashboardState) => void) {
  const before = getState();
  const draft = structuredClone(before);
  recipe(draft);
  current = draft;
  save();
  emit();
  for (const listener of commits) listener(before, draft);
}

/* ── The server's copy (E2: lib/dashboard/sync.ts) ───────────────────────── */

const commits = new Set<(before: DashboardState, after: DashboardState) => void>();

/** Every change the student makes, as the state before and after it; the server's own copy coming in is not one. */
export function onCommit(listener: (before: DashboardState, after: DashboardState) => void) {
  commits.add(listener);
  return () => {
    commits.delete(listener);
  };
}

/**
 * Switches to this student's own copy in the browser (their key; a fresh state when they have none). A copy no student
 * owned yet (kept before the server knew who it was) becomes theirs. True when it changed.
 */
export function adoptOwner(userId: string) {
  storageKey();
  if (owner === userId) return false;
  // Another account had this browser (an expired session, then someone else signed in): its loose data goes first.
  if (owner) releasePreviousAccountData();
  try {
    const unowned = owner ? null : window.localStorage.getItem(KEY);
    if (unowned && !window.localStorage.getItem(`${KEY}:${userId}`)) window.localStorage.setItem(`${KEY}:${userId}`, unowned);
    if (unowned) window.localStorage.removeItem(KEY);
    window.localStorage.setItem(OWNER_KEY, userId);
  } catch {}
  owner = userId;
  current = null;
  load();
  emit();
  return true;
}

/** Back to the copy no student owns (the dev panel's sample history, local only): the student's own copy stays under their key. */
export function releaseOwner() {
  storageKey();
  try {
    window.localStorage.removeItem(OWNER_KEY);
  } catch {}
  owner = null;
  written = null;
  over = null;
  save();
}

/**
 * The copy no student owns, dropped once the sample history in it is over: an account with no copy of its own in this
 * browser would otherwise adopt the sample as its own (`adoptOwner`).
 */
export function dropUnownedCopy() {
  storageKey();
  if (owner) return;
  // Nor may a save still waiting write it back.
  window.clearTimeout(saveTimer);
  saveTimer = undefined;
  try {
    window.localStorage.removeItem(KEY);
  } catch {}
  current = null;
}

/** Drops this account's own copy in this browser (the dev panel's "Zacznij od nowa"): the next page starts from the server's rows. */
export function dropCopyOf(userId: string | null) {
  releaseOwner();
  dropUnownedCopy();
  if (!userId) return;
  try {
    window.localStorage.removeItem(`${KEY}:${userId}`);
  } catch {}
}

/** Writes what the server holds into the store, without sending it back. */
export function applyServer(recipe: (draft: DashboardState) => void) {
  // The server's change sees the hidden sittings too (SIT): an id remap reaches them, and a restored session already
  // held hidden isn't added twice. Hidden again afterwards, by the same rule as at load.
  const draft = structuredClone(stored(getState()));
  recipe(draft);
  hideUnshownSittings(draft);
  current = draft;
  save();
  emit();
}

/* ── Helpers inside a change ─────────────────────────────────────────────── */

export function activeProfile(state: DashboardState): ExamProfile {
  return state.profiles.find((profile) => profile.id === state.activeProfileId) ?? state.profiles[0];
}

function log(draft: DashboardState, event: Omit<ActivityEvent, "id" | "at" | "profileId"> & { at?: string; profileId?: string }) {
  draft.activity.unshift({ id: uid("act"), at: event.at ?? new Date().toISOString(), profileId: event.profileId ?? draft.activeProfileId, ...event });
  if (draft.activity.length > 400) draft.activity.length = 400;
}

function prefsOf(draft: DashboardState, owner = draft.activeProfileId) {
  // A conversation without a profile changes the active one's roadmap.
  const profileId = owner || draft.activeProfileId;
  draft.topicPrefs[profileId] ??= {};
  return draft.topicPrefs[profileId];
}

/** The topics whose status moved between two snapshots of the stats. */
function diffTopics(before: Record<string, TopicStats>, after: Record<string, TopicStats>, topicIds: string[]): TopicChange[] {
  return Array.from(new Set(topicIds))
    .map((topicId) => {
      const from = before[topicId] ?? { status: "not_started", progress: 0 };
      const to = after[topicId];
      if (!to) return null;
      return { topicId, from: from.status, to: to.status, progressFrom: from.progress, progressTo: to.progress };
    })
    .filter((change): change is TopicChange => !!change && (change.from !== change.to || change.progressFrom !== change.progressTo));
}

function recordChanges(draft: DashboardState, changes: TopicChange[], at: string) {
  for (const change of changes) {
    if (change.from === change.to) continue;
    const topic = TOPICS[change.topicId];
    if (!topic) continue;
    log(draft, {
      at,
      kind: "topic_status",
      title: `${topic.name}: ${STATUS_LABEL[change.from]} → ${STATUS_LABEL[change.to]}`,
      detail: `Postęp ${change.progressFrom}% → ${change.progressTo}%`,
      href: `/dashboard/roadmap/topics/${encodeURIComponent(topic.id)}`,
      subject: topic.subject,
    });
  }
}

const TIME_OF_DAY = [
  { from: 5, to: 12, label: "rano (5–12)" },
  { from: 12, to: 17, label: "po południu (12–17)" },
  { from: 17, to: 22, label: "wieczorem (17–22)" },
  { from: 22, to: 29, label: "późnym wieczorem (22–5)" },
];

const STYLE_LABEL: Record<Settings["explanationStyle"], string> = { short: "krótkie wyjaśnienia", steps: "wyjaśnienia krok po kroku", examples: "wyjaśnienia na przykładach" };
const DIFFICULTY_WORD: Record<Settings["difficulty"], string> = { easy: "łatwy", medium: "średni", hard: "trudny", advanced: "zaawansowany", mixed: "mieszany" };

/**
 * Writes what Examax has learned about the student into the tutor's memory
 * (§57): weak and strong topics, finished chapters, the most common mistake,
 * when they study and what, and their stated preferences. Auto items are
 * updated in place by key; ones the student removed stay removed, and ones
 * they edited became theirs.
 */
function syncMemory(draft: DashboardState) {
  // Off in Korepetytor AI › Pamięć: what was written stays, nothing new is added or rewritten.
  if (!draft.settings.ai.autoMemory) return;
  const profile = activeProfile(draft);
  const records = answerLog(draft, profile.id);
  const stats = topicStatsMap(draft, profile, records);
  const items: Array<{ section: MemorySection; key: string; text: string }> = [];
  const { strong, weak } = strengths(stats);
  // Written as Examax would say it about the student — present tense, so it needs no grammatical gender.
  for (const entry of weak.slice(0, 3)) items.push({ section: "learning", key: `weak:${entry.topicId}`, text: `Ma trudności z tematem „${TOPICS[entry.topicId]?.name}” — ${Math.round(entry.recent * 100)}% poprawnych ostatnio.` });
  const mistake = mistakesByConcept(records.slice(-80))[0];
  if (mistake && mistake.wrong >= 2) items.push({ section: "learning", key: `mistake:${mistake.topicId}:${mistake.concept}`, text: `Często myli się przy pojęciu „${mistake.concept}”${TOPICS[mistake.topicId]?.name === mistake.concept ? "" : ` (${TOPICS[mistake.topicId]?.name})`}.` });
  for (const entry of strong.slice(0, 2)) items.push({ section: "learning", key: `strong:${entry.topicId}`, text: `Dobrze radzi sobie z tematem „${TOPICS[entry.topicId]?.name}”.` });

  // What it knows of the plan: the exam, the topic up next and the chapters already closed.
  if (profile.exam !== "exploring") items.push({ section: "learning", key: "roadmap:exam", text: `Przygotowuje się do egzaminu: ${examName(profile)}, ${formatDateLong(profile.examDate)}.` });
  const next = recommendations(draft, profile, stats, records).find((entry) => entry.source === "roadmap" && entry.topicId);
  if (next?.topicId) items.push({ section: "learning", key: "roadmap:next", text: `Następny temat na roadmapie: „${TOPICS[next.topicId]?.name}”.` });
  for (const chapter of chaptersFor(profile, draft, stats)) if (chapter.done === chapter.topics.length && chapter.topics.length) items.push({ section: "learning", key: `chapter:${chapter.id}`, text: `Ukończony dział: „${chapter.name}”.` });

  if (records.length >= 10) {
    const hours = records.map((record) => new Date(record.at).getHours());
    const buckets = TIME_OF_DAY.map((bucket) => ({ ...bucket, count: hours.filter((hour) => (hour >= bucket.from && hour < bucket.to) || (bucket.to > 24 && hour < bucket.to - 24)).length }));
    const top = buckets.sort((a, b) => b.count - a.count)[0];
    items.push({ section: "behavior", key: "behavior:time", text: `Najczęściej uczy się ${top.label}.` });
    const subjects = profile.subjects.map((subject) => ({ subject, count: records.filter((record) => record.subject === subject).length })).sort((a, b) => b.count - a.count);
    if (subjects[0]?.count) items.push({ section: "behavior", key: "behavior:subject", text: `Najczęściej ćwiczony przedmiot: ${{ math: "matematyka", polish: "język polski", english: "język angielski" }[subjects[0].subject]}.` });
  }
  items.push({ section: "preferences", key: "pref:style", text: `Woli ${STYLE_LABEL[draft.settings.explanationStyle]}.` });
  items.push({ section: "preferences", key: "pref:difficulty", text: `Preferowany poziom zadań: ${DIFFICULTY_WORD[draft.settings.difficulty]}.` });
  items.push({ section: "preferences", key: "pref:length", text: `Preferowana długość treningu: ${trainingLength(draft)} zadań.` });

  const now = new Date().toISOString();
  const wanted = new Set(items.map((item) => item.key));
  draft.memory = draft.memory.filter((item) => item.source === "user" || (item.key && wanted.has(item.key)));
  for (const item of items) {
    if (draft.memoryDismissed.includes(item.key)) continue;
    const existing = draft.memory.find((entry) => entry.key === item.key && entry.source === "auto");
    if (existing) {
      if (existing.text !== item.text) {
        existing.text = item.text;
        existing.updatedAt = now;
      }
    } else if (!draft.memory.some((entry) => entry.key === item.key)) {
      draft.memory.push({ id: uid("mem"), section: item.section, text: item.text, source: "auto", key: item.key, updatedAt: now });
    }
  }
}

/* ── Account and onboarding ──────────────────────────────────────────────── */

export function updateAccount(patch: Partial<Profile>) {
  mutate((draft) => {
    draft.profile = { ...draft.profile, ...patch };
  });
}

export type OnboardingAnswers = {
  firstName: string;
  /** The surname and age are undefined when this page never had them (back from Stripe in another tab, PAY7): the stored ones stay. */
  lastName: string | undefined;
  age: number | undefined;
  exam: ExamProfile["exam"];
  level: ExamProfile["level"];
  extendedSubject: ExamProfile["extendedSubject"];
  subjects: SubjectId[];
  confidence: ExamProfile["confidence"];
  /** The session chosen in onboarding (ISO day), or null for the exam's next one. */
  examDate: string | null;
  knownTopics: string[];
  source: string | null;
  reminders: { push: boolean; email: boolean };
};

/** Turns the onboarding's answers into the first profile and its roadmap (§32). `pending`: kept before a payment, the onboarding still open (23 Dec 2026). */
export function completeOnboarding(answers: OnboardingAnswers, { pending = false }: { pending?: boolean } = {}) {
  mutate((draft) => {
    draft.profile = { ...draft.profile, firstName: answers.firstName.trim(), lastName: answers.lastName?.trim() ?? draft.profile.lastName, age: answers.age ?? draft.profile.age, source: answers.source };
    const profile = activeProfile(draft);
    profile.exam = answers.exam;
    profile.level = answers.level;
    profile.extendedSubject = answers.exam === "matura" && answers.level === "extended" ? answers.extendedSubject : null;
    profile.subjects = answers.subjects.length ? answers.subjects : [...SUBJECT_IDS];
    profile.confidence = answers.confidence;
    profile.examDate = answers.examDate ?? isoDay(answers.exam === "e8" ? E8_DATE : MATURA_DATE);
    const prefs = prefsOf(draft, profile.id);
    for (const topicId of answers.knownTopics) prefs[topicId] = { ...prefs[topicId], familiar: true };
    draft.settings.reminders = { ...draft.settings.reminders, push: answers.reminders.push, email: answers.reminders.email };
    draft.settings.notifications.reminders = { email: answers.reminders.email, push: answers.reminders.push };
    draft.settings.difficulty = answers.confidence <= 1 ? "easy" : answers.confidence >= 3 ? "hard" : "medium";
    syncMemory(draft);
    if (pending) return;
    draft.onboarding = "done";
    draft.tour = "pending";
    // The passkey announcement keeps its own flag: shown once per account, during the onboarding or else on Start.
    const written = roadmapTopics(profile, prefs).filter((topic) => !topic.exams.every((tag) => tag === "mu")).length;
    log(draft, { kind: "profile", title: "Utworzono plan nauki", detail: `${topicsCount(written)} na roadmapie` });
  });
}

export function skipOnboarding() {
  mutate((draft) => {
    draft.onboarding = "skipped";
    draft.tour = "pending";
  });
}

export function setTour(status: DashboardState["tour"]) {
  mutate((draft) => {
    draft.tour = status;
  });
}

export function finishPasskeyPrompt(added: boolean) {
  mutate((draft) => {
    draft.passkeyPrompt = "done";
    if (added) draft.security.passkeys.push({ id: uid("pk"), name: deviceName(), createdAt: new Date().toISOString() });
  });
}

/** The address of Ulepsz plan opened on a pick. */
export function upgradeHref(pick: { plan: "pro" | "max"; period: "monthly" | "yearly" }) {
  return `/dashboard/settings/upgrade?plan=${pick.plan}${pick.period === "yearly" ? "&period=yearly" : ""}`;
}

/** A plan set on purpose (the dev panel's switch, a preview): known from here on, until the server's read replaces it. */
export function setPlan(plan: PlanTier) {
  mutate((draft) => {
    draft.plan = plan;
    draft.planKnown = true;
  });
}

/* ── Exam profiles (§72) ─────────────────────────────────────────────────── */

/** The server keeps at most this many (exam_profiles_cap), so past it nothing offers another. */
export const MAX_EXAM_PROFILES = 10;

export function addExamProfile(data: Pick<ExamProfile, "exam" | "level" | "subjects"> & Partial<ExamProfile>) {
  const id = uid("profile");
  mutate((draft) => {
    const now = new Date();
    draft.profiles.push({ pace: 5, confidence: 1, extendedSubject: null, examDate: isoDay(data.exam === "e8" ? E8_DATE : MATURA_DATE), createdAt: now.toISOString(), ...data, id });
    draft.activeProfileId = id;
    log(draft, { kind: "profile", title: "Dodano profil egzaminu", profileId: id });
  });
  return id;
}

/** The reminder days each Tempo nauki gives (E9c): Pn/Śr/Pt, Pn–Pt (the default), every day. 1 is Monday. */
const PACE_DAYS: Record<ExamProfile["pace"], number[]> = { 3: [1, 3, 5], 5: [1, 2, 3, 4, 5], 7: [1, 2, 3, 4, 5, 6, 7] };
const sameDays = (a: number[], b: number[]) => a.length === b.length && [...a].sort().every((day, index) => day === [...b].sort()[index]);

export function updateExamProfile(id: string, patch: Partial<ExamProfile>) {
  mutate((draft) => {
    const profile = draft.profiles.find((candidate) => candidate.id === id);
    if (!profile) return;
    const before = profile.pace;
    Object.assign(profile, patch);
    // The active profile's new pace sets the reminder days, unless the student picked their own: days still equal to
    // what the old pace gave (or the default) follow it; any other set is theirs and stays.
    const days = draft.settings.reminders.days;
    if (id === draft.activeProfileId && patch.pace && patch.pace !== before && (sameDays(days, PACE_DAYS[before]) || sameDays(days, PACE_DAYS[5]))) {
      draft.settings.reminders = { ...draft.settings.reminders, days: [...PACE_DAYS[patch.pace]] };
    }
  });
}

export function setActiveProfile(id: string) {
  mutate((draft) => {
    if (!draft.profiles.some((profile) => profile.id === id) || draft.activeProfileId === id) return;
    draft.activeProfileId = id;
    syncMemory(draft);
  });
}

/** Deletes a profile and everything kept under it. The last profile stays. */
export function removeExamProfile(id: string) {
  mutate((draft) => {
    if (draft.profiles.length < 2) return;
    draft.profiles = draft.profiles.filter((profile) => profile.id !== id);
    draft.practices = draft.practices.filter((practice) => practice.profileId !== id);
    draft.simulations = draft.simulations.filter((attempt) => attempt.profileId !== id);
    draft.templates = draft.templates.filter((template) => template.profileId !== id);
    draft.routines = draft.routines.filter((routine) => routine.profileId !== id);
    draft.chats = draft.chats.filter((chat) => chat.profileId !== id);
    draft.activity = draft.activity.filter((event) => event.profileId !== id);
    delete draft.topicPrefs[id];
    if (draft.activeProfileId === id) draft.activeProfileId = draft.profiles[0].id;
  });
}

/* ── Roadmap editing (§37) ───────────────────────────────────────────────── */

/** Lekcja › "Lekcja przerobiona": the topic counts as under way, and the activity says so. */
export function completeLesson(topicId: string) {
  mutate((draft) => {
    const prefs = prefsOf(draft);
    if (prefs[topicId]?.lessonDone) return;
    prefs[topicId] = { ...prefs[topicId], lessonDone: true };
    log(draft, { kind: "roadmap_change", title: `Lekcja: ${TOPICS[topicId]?.name ?? "temat"}` });
  });
}

export function setFamiliar(topicIds: string[], familiar: boolean) {
  mutate((draft) => {
    const prefs = prefsOf(draft);
    for (const topicId of topicIds) prefs[topicId] = { ...prefs[topicId], familiar };
    const names = topicIds.map((topicId) => TOPICS[topicId]?.name).filter(Boolean);
    log(draft, { kind: "roadmap_change", title: familiar ? `Oznaczono jako znane: ${names.join(", ")}` : `Cofnięto „znam”: ${names.join(", ")}` });
    syncMemory(draft);
  });
}

export function removeTopics(topicIds: string[]) {
  mutate((draft) => {
    const prefs = prefsOf(draft);
    for (const topicId of topicIds) prefs[topicId] = { ...prefs[topicId], removed: true };
    log(draft, { kind: "roadmap_change", title: topicIds.length > 1 ? `Usunięto z roadmapy ${topicsCount(topicIds.length)}` : `Usunięto z roadmapy: ${TOPICS[topicIds[0]]?.name}` });
  });
}

export function restoreTopics(topicIds: string[]) {
  mutate((draft) => {
    const prefs = prefsOf(draft);
    for (const topicId of topicIds) prefs[topicId] = { ...prefs[topicId], removed: false };
    log(draft, { kind: "roadmap_change", title: topicIds.length > 1 ? `Przywrócono ${topicsCount(topicIds.length)}` : `Przywrócono: ${TOPICS[topicIds[0]]?.name}` });
  });
}

export function addTopic(topicId: string) {
  mutate((draft) => {
    const prefs = prefsOf(draft);
    prefs[topicId] = { ...prefs[topicId], added: true, removed: false };
    log(draft, { kind: "roadmap_change", title: `Dodano do roadmapy: ${TOPICS[topicId]?.name}` });
  });
}

/** Moves a topic one place up or down within its chapter, fixing the chapter's order. */
export function moveTopic(topicId: string, direction: -1 | 1) {
  mutate((draft) => {
    const profile = activeProfile(draft);
    const prefs = prefsOf(draft);
    const topic = TOPICS[topicId];
    if (!topic) return;
    const siblings = roadmapTopics(profile, prefs, topic.subject).filter((candidate) => candidate.chapterId === topic.chapterId);
    const index = siblings.findIndex((candidate) => candidate.id === topicId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= siblings.length) return;
    const order = [...siblings];
    [order[index], order[target]] = [order[target], order[index]];
    order.forEach((candidate, position) => (prefs[candidate.id] = { ...prefs[candidate.id], priority: position }));
  });
}

/** Puts topics first in their chapters — the tutor's "zacznijmy od…". */
export function prioritize(topicIds: string[]) {
  mutate((draft) => {
    const profile = activeProfile(draft);
    const prefs = prefsOf(draft);
    for (const topicId of topicIds) {
      const topic = TOPICS[topicId];
      if (!topic) continue;
      // A weak topic the plan doesn't hold (taken off it, or outside the exam's scope) is put back on it first.
      const own = { ...prefs[topicId] };
      delete own.removed;
      if (!roadmapTopics(profile, { ...prefs, [topicId]: own }, topic.subject).some((candidate) => candidate.id === topicId)) own.added = true;
      prefs[topicId] = own;
    }
    // The picked topics lead, in the order given; the rest of their chapters follow them.
    const picked = topicIds.filter((topicId) => TOPICS[topicId]);
    const chapters = new Set(picked.map((topicId) => TOPICS[topicId].chapterId));
    const rest = [...new Set(picked.flatMap((topicId) => roadmapTopics(profile, prefs, TOPICS[topicId].subject).filter((candidate) => chapters.has(candidate.chapterId) && !picked.includes(candidate.id)).map((candidate) => candidate.id)))];
    [...picked, ...rest].forEach((topicId, position) => (prefs[topicId] = { ...prefs[topicId], priority: position }));
    log(draft, { kind: "roadmap_change", title: `Na początek roadmapy: ${topicIds.map((topicId) => TOPICS[topicId]?.name).join(", ")}` });
  });
}

export function resetRoadmap() {
  mutate((draft) => {
    draft.topicPrefs[draft.activeProfileId] = {};
    log(draft, { kind: "roadmap_change", title: "Przywrócono domyślną roadmapę" });
    syncMemory(draft);
  });
}

/* ── Practice ────────────────────────────────────────────────────────────── */

function createPracticeIn(draft: DashboardState, config: PracticeConfig, origin: PracticeOrigin, extra: Partial<Practice> = {}): string {
  const profile = activeProfile(draft);
  const count = Math.max(1, Math.min(config.count, practiceLimit(draft)));
  const questionIds = extra.questionIds?.slice(0, practiceLimit(draft)) ?? (origin === "diagnostic" ? diagnosticIds(profile, draft, count, config.subject).ids : pickQuestions({ ...config, count }, profile, draft));
  const now = new Date().toISOString();
  const subject = origin === "diagnostic" ? (getQuestion(questionIds[0])?.subject ?? config.subject) : config.subject;
  const practice: Practice = {
    ...config,
    subject,
    count: questionIds.length,
    id: uid("pr"),
    profileId: profile.id,
    origin,
    answers: {},
    current: 0,
    status: "in_progress",
    createdAt: now,
    updatedAt: now,
    elapsedMs: 0,
    ...extra,
    questionIds,
  };
  // A bank practice: the session its tasks were just registered under (H1), so another browser's restore matches it, and
  // each task's row there, so its answers never go to another session that has the same task (24 Dec 2026).
  if (!practice.bankSessionId) Object.assign(practice, sessionHolding(questionIds));
  draft.practices.unshift(practice);
  log(draft, { kind: "practice_started", title: `Rozpoczęto trening: ${practice.title}`, href: `/dashboard/training/session/${practice.id}`, subject });
  return practice.id;
}

/** Starts a practice and returns its id; the session page opens on it. */
export function createPractice(config: PracticeConfig, origin: PracticeOrigin = "custom", reason?: string, questionIds?: string[], pickOrder?: string[]) {
  let id = "";
  mutate((draft) => {
    id = createPracticeIn(draft, config, origin, { ...(reason ? { reason } : {}), ...(questionIds?.length ? { questionIds } : {}), ...(pickOrder ? { pickOrder } : {}) });
  });
  return id;
}

/** "Restart" (§10): the same questions, a fresh sheet. */
export function restartPractice(practiceId: string) {
  let id = "";
  mutate((draft) => {
    const source = draft.practices.find((practice) => practice.id === practiceId);
    if (!source) return;
    const now = new Date().toISOString();
    const copy: Practice = { ...source, id: uid("pr"), answers: {}, drafts: {}, draftsSent: undefined, current: 0, status: "in_progress", createdAt: now, updatedAt: now, completedAt: undefined, elapsedMs: 0, changes: undefined, bankSessionId: undefined, sessionTasks: undefined };
    draft.practices.unshift(copy);
    id = copy.id;
  });
  return id;
}

export function deletePractice(practiceId: string) {
  mutate((draft) => {
    draft.practices = draft.practices.filter((practice) => practice.id !== practiceId);
  });
}

export type AnswerMeta = { hints: number; ai: boolean; ms: number };

export function answerPractice(practiceId: string, questionId: string, value: string, meta: AnswerMeta) {
  mutate((draft) => {
    const practice = draft.practices.find((candidate) => candidate.id === practiceId);
    const question = practice ? questionOf(practice, questionId) : null;
    // In Test mode an answer stays open to change until the test is handed in, as in the exam room.
    if (!practice || !question || (practice.answers[questionId] && practice.mode !== "test")) return;
    // One try (2026-11-13): nothing writes `firstTries` any more. A practice saved under D-4 with a missed first try still pending scores that first try, as it did then.
    const first = practice.firstTries?.[questionId];
    const result = grade(question, first ?? value);
    practice.answers[questionId] = { value: first ?? value, correct: result.correct, points: result.points, hints: meta.hints, ai: meta.ai, at: new Date().toISOString(), ms: meta.ms, retry: first !== undefined ? { value, correct: grade(question, value).correct } : undefined, ...(result.pending ? { pending: true } : {}) } satisfies Answer;
    if (practice.firstTries) delete practice.firstTries[questionId];
    if (practice.drafts) delete practice.drafts[questionId];
    practice.updatedAt = new Date().toISOString();
  });
}

/**
 * The student's own mark on a CKE open answer, against the task's CKE levels: the points they say they reached.
 * Kept here (the bank has no marking call yet); it counts like any scored answer, flagged `self`.
 */
export function selfMarkPractice(practiceId: string, questionId: string, points: number | null, parts?: Array<number | null>) {
  mutate((draft) => {
    const practice = draft.practices.find((candidate) => candidate.id === practiceId);
    if (!practice || !applySelfMark(practice.answers[questionId], questionId, points, parts)) return;
    practice.updatedAt = new Date().toISOString();
  });
}

/** The same mark on a simulation's open answer, from its report: the paper's total counts it from then on. */
export function selfMarkSimulation(attemptId: string, questionId: string, points: number | null, parts?: Array<number | null>) {
  mutate((draft) => {
    const attempt = draft.simulations.find((candidate) => candidate.id === attemptId);
    if (!attempt || attempt.status === "in_progress") return;
    applySelfMark(attempt.answers[questionId], questionId, points, parts);
  });
}

/**
 * A self-mark on one answer: the picks per row are kept as they come; the points count (and the answer stops
 * waiting for marking) only once `points` is given, i.e. every row has a pick. Clearing a pick puts it back to waiting.
 */
function applySelfMark(answer: Answer | undefined, questionId: string, points: number | null, parts?: Array<number | null>) {
  const question = getQuestion(questionId);
  if (!question || !answer || !(answer.pending || answer.self)) return false;
  if (parts) answer.selfParts = parts.map((part) => (typeof part === "number" ? Math.max(0, Math.round(part)) : null));
  if (points === null) {
    answer.points = 0;
    answer.correct = false;
    answer.pending = true;
    delete answer.self;
    return true;
  }
  const given = Math.max(0, Math.min(question.points, Math.round(points)));
  answer.points = given;
  answer.correct = given >= question.points;
  answer.self = true;
  delete answer.pending;
  return true;
}

/**
 * Grades a practice's CKE answers again against the keys the bank revealed at hand-in (test mode keeps no
 * key while the test runs, so its answers were saved ungraded).
 */
export function regradeBankAnswers(practiceId: string) {
  mutate((draft) => {
    const practice = draft.practices.find((candidate) => candidate.id === practiceId);
    if (!practice) return;
    for (const [questionId, answer] of Object.entries(practice.answers)) {
      const question = questionOf(practice, questionId);
      // A self-marked open answer keeps the student's own mark.
      if (!question?.cke || answer.self) continue;
      const result = grade(question, answer.value);
      answer.correct = result.correct;
      answer.points = result.points;
      if (result.pending) answer.pending = true;
    }
  });
}

/** Marks that "Wyjaśnij z AI" was opened on an answered question: the stored explanation, no AI session (E6). */
export function markExplained(practiceId: string, questionId: string) {
  mutate((draft) => {
    const answer = draft.practices.find((candidate) => candidate.id === practiceId)?.answers[questionId];
    if (answer) answer.ai = true;
  });
}

/** One more hint opened on a question (§23). */
export function revealHint(practiceId: string, questionId: string, level: number) {
  mutate((draft) => {
    const practice = draft.practices.find((candidate) => candidate.id === practiceId);
    if (!practice || practice.answers[questionId]) return;
    practice.hintsShown = { ...practice.hintsShown, [questionId]: Math.max(level, practice.hintsShown?.[questionId] ?? 0) };
  });
}

/** Keeps what is typed in an answer field before it is submitted. */
export function savePracticeDraft(practiceId: string, questionId: string, value: string) {
  mutate((draft) => {
    const practice = draft.practices.find((candidate) => candidate.id === practiceId);
    if (!practice || practice.answers[questionId]) return;
    practice.drafts = { ...practice.drafts, [questionId]: value };
  });
}

export function setPracticeCurrent(practiceId: string, index: number) {
  mutate((draft) => {
    const practice = draft.practices.find((candidate) => candidate.id === practiceId);
    if (practice) {
      practice.current = Math.max(0, Math.min(index, practice.questionIds.length - 1));
      practice.updatedAt = new Date().toISOString();
    }
  });
}

/** The session's clock, written every few seconds while it runs. */
export function addPracticeTime(practiceId: string, ms: number) {
  const practice = getState().practices.find((candidate) => candidate.id === practiceId);
  if (!practice || practice.status !== "in_progress") return;
  mutate((draft) => {
    const target = draft.practices.find((candidate) => candidate.id === practiceId);
    if (target) target.elapsedMs += ms;
  });
}

/** "Daj inny przykład" (§24): a similar question, straight after the current one. Returns false when none is left. */
export function addSimilarQuestion(practiceId: string, questionId: string) {
  let added = false;
  mutate((draft) => {
    const practice = draft.practices.find((candidate) => candidate.id === practiceId);
    const question = getQuestion(questionId);
    if (!practice || !question) return;
    const next = similarQuestion(question, practice.questionIds);
    if (!next) return;
    const at = practice.questionIds.indexOf(questionId);
    // It comes next; the student stays on the solution they are reading until they move on.
    practice.questionIds.splice(at + 1, 0, next.id);
    practice.count = practice.questionIds.length;
    practice.added = (practice.added ?? 0) + 1;
    added = true;
  });
  return added;
}

/** A task the bank added to the session ("Daj inny przykład" on a CKE task), straight after the current one. */
export function insertQuestionAfter(practiceId: string, questionId: string, nextId: string, sessionTaskId?: string) {
  mutate((draft) => {
    const practice = draft.practices.find((candidate) => candidate.id === practiceId);
    if (!practice || practice.questionIds.includes(nextId)) return;
    const at = practice.questionIds.indexOf(questionId);
    practice.questionIds.splice(at + 1, 0, nextId);
    if (sessionTaskId) practice.sessionTasks = { ...practice.sessionTasks, [nextId]: sessionTaskId };
    practice.count = practice.questionIds.length;
    practice.added = (practice.added ?? 0) + 1;
  });
}

export function completePractice(practiceId: string) {
  mutate((draft) => {
    const practice = draft.practices.find((candidate) => candidate.id === practiceId);
    if (!practice || practice.status === "completed") return;
    const profile = draft.profiles.find((candidate) => candidate.id === practice.profileId) ?? activeProfile(draft);
    const before = topicStatsMap(draft, profile, answerLog(draft, profile.id, { without: practiceId }));
    const now = new Date().toISOString();
    practice.status = "completed";
    practice.completedAt = now;
    practice.updatedAt = now;
    const after = topicStatsMap(draft, profile);
    const topicIds = practice.questionIds.map((id) => getQuestion(id)?.topicId).filter((topicId): topicId is string => !!topicId);
    practice.changes = diffTopics(before, after, topicIds);
    const score = scoreAnswers(practice.questionIds, practice.answers);
    log(draft, { at: now, kind: "practice_completed", title: `Ukończono trening: ${practice.title}`, detail: `${score.points}/${score.max} pkt · ${score.percent}%`, href: `/dashboard/training/${practice.id}`, subject: practice.subject });
    recordChanges(draft, practice.changes, now);
    if (practice.origin === "diagnostic") finishDiagnostic(draft, practice, profile);
    syncMemory(draft);
  });
}

/**
 * A finished diagnostic (5b): its subject is done for the profile, and the topics of its wrong answers (the topic each
 * task was picked for) go to the front of that subject's roadmap in their current order (the prefs' priorities, which sync), the rest keep theirs.
 */
function finishDiagnostic(draft: DashboardState, practice: Practice, profile: ExamProfile) {
  const done = (draft.diagnosticsDone[profile.id] ??= []);
  if (!done.includes(practice.subject)) done.push(practice.subject);
  const wrong = new Set<string>();
  const picked = pickTopics(practice);
  for (const [questionId, answer] of Object.entries(practice.answers)) {
    if (answer.pending || answer.correct) continue;
    // One topic per wrong task, the one its row names: the topic it was picked for (its first tag in an older quiz,
    // stored without the pick order). Topic stats still credit every tag (recordTopics).
    const topicId = picked[questionId] ?? getQuestion(questionId)?.topicId;
    if (topicId) wrong.add(topicId);
  }
  const prefs = (draft.topicPrefs[profile.id] ??= {});
  const order = roadmapTopics(profile, prefs, practice.subject).map((topic) => topic.id);
  const front = order.filter((topicId) => wrong.has(topicId));
  const next = [...front, ...order.filter((topicId) => !wrong.has(topicId))];
  if (!front.length || next.every((topicId, index) => topicId === order[index])) return;
  next.forEach((topicId, position) => (prefs[topicId] = { ...prefs[topicId], priority: position }));
  practice.roadmapFront = front[0];
  log(draft, { kind: "roadmap_change", title: `Roadmapa zaczyna od: ${TOPICS[front[0]]?.name ?? front[0]}` });
}

/* ── Custom practices (§12) ──────────────────────────────────────────────── */

export function saveTemplate(config: PracticeConfig, planned: Planned | null = null) {
  const id = uid("tpl");
  mutate((draft) => {
    const now = new Date().toISOString();
    draft.templates.unshift({ ...config, id, profileId: draft.activeProfileId, createdAt: now, updatedAt: now, runs: 0, ...(planned ? { planned } : {}) });
  });
  return id;
}

export function updateTemplate(id: string, patch: Partial<PracticeConfig>) {
  mutate((draft) => {
    const template = draft.templates.find((candidate) => candidate.id === id);
    if (template) Object.assign(template, patch, { updatedAt: new Date().toISOString() });
  });
}

/** The server's cap on saved trainings (practice_templates_cap). */
export const TEMPLATES_MAX = 50;

/** "Zaplanuj" and "Usuń z planu" (null). Not a change of the training itself, so `updatedAt` stays: the plan has its own op. */
export function planTemplate(id: string, planned: Planned | null) {
  mutate((draft) => {
    const template = draft.templates.find((candidate) => candidate.id === id);
    if (template) template.planned = planned;
  });
}

export function deleteTemplate(id: string) {
  mutate((draft) => {
    draft.templates = draft.templates.filter((template) => template.id !== id);
  });
}

/** What else a saved training starts with: its level, kinds, help and the builder's settings. */
const keptOf = ({ level, kinds, assist, setup }: PracticeConfig): Partial<PracticeConfig> => ({ ...(level ? { level } : {}), ...(kinds?.length ? { kinds } : {}), ...(assist ? { assist } : {}), ...(setup ? { setup } : {}) });

/** A saved training's settings, as it starts. */
export function templateConfig(id: string): PracticeConfig | null {
  const template = getState().templates.find((candidate) => candidate.id === id);
  return template ? { title: template.title, subject: template.subject, topicIds: template.topicIds, difficulty: template.difficulty, mode: template.mode, count: template.count, ...keptOf(template) } : null;
}

/** Runs a saved training: with the bank on, on the tasks it returned (`questionIds`); otherwise picked here. */
export function runTemplate(id: string, questionIds?: string[]) {
  let practiceId = "";
  mutate((draft) => {
    const template = draft.templates.find((candidate) => candidate.id === id);
    if (!template) return;
    template.runs++;
    // Started: a one-off is done with; a repeating one stays and shows its next time.
    if (template.planned && !template.planned.repeat) template.planned = null;
    template.updatedAt = new Date().toISOString();
    const config: PracticeConfig = { title: template.title, subject: template.subject, topicIds: template.topicIds, difficulty: template.difficulty, mode: template.mode, count: questionIds?.length ?? template.count, ...keptOf(template) };
    // A saved "Powtórka" holds the student's mistakes: a review, which doesn't count.
    practiceId = createPracticeIn(draft, config, questionIds && template.mode === "review" ? "review" : "custom", { templateId: id, ...(questionIds ? { questionIds } : {}) });
  });
  return practiceId;
}

/* ── Simulations (§48–55) ────────────────────────────────────────────────── */

/** Starts a timed sitting; null when the plan has none left. */
export function startSimulation(paperId: string): string | null {
  const paper = PAPER_BY_ID[paperId];
  // With the bank on, its count decides (the view reads simulation_usage; start_session refuses with EX429 past the limit).
  if (!paper || (!BANK_MODE && simulationsLeft(getState()) === 0)) return null;
  const id = uid("sim");
  mutate((draft) => {
    const now = new Date();
    const attempt: SimulationAttempt = {
      id,
      profileId: draft.activeProfileId,
      paperId,
      questionIds: paperQuestionIds(paper),
      startedAt: now.toISOString(),
      deadline: new Date(now.getTime() + paper.minutes * 60_000).toISOString(),
      status: "in_progress",
      answers: {},
      timeMs: {},
      flagged: [],
      current: 0,
      sealed: true,
    };
    draft.simulations.unshift(attempt);
  });
  return id;
}

export function answerSimulation(attemptId: string, questionId: string, value: string) {
  mutate((draft) => {
    const attempt = draft.simulations.find((candidate) => candidate.id === attemptId);
    const question = attempt ? questionOf(attempt, questionId) : null;
    if (!attempt || !question || attempt.status !== "in_progress") return;
    if (!value.trim()) {
      delete attempt.answers[questionId];
      return;
    }
    const result = grade(question, value);
    attempt.answers[questionId] = { value, correct: result.correct, points: result.points, hints: 0, ai: false, at: new Date().toISOString(), ms: attempt.timeMs[questionId] ?? 0 };
  });
}

export function setSimulationCurrent(attemptId: string, index: number) {
  mutate((draft) => {
    const attempt = draft.simulations.find((candidate) => candidate.id === attemptId);
    if (attempt) attempt.current = Math.max(0, Math.min(index, attempt.questionIds.length - 1));
  });
}

export function addSimulationTime(attemptId: string, questionId: string, ms: number) {
  mutate((draft) => {
    const attempt = draft.simulations.find((candidate) => candidate.id === attemptId);
    if (!attempt || attempt.status !== "in_progress") return;
    attempt.timeMs[questionId] = (attempt.timeMs[questionId] ?? 0) + ms;
    if (attempt.answers[questionId]) attempt.answers[questionId].ms = attempt.timeMs[questionId];
  });
}

export function toggleFlag(attemptId: string, questionId: string) {
  mutate((draft) => {
    const attempt = draft.simulations.find((candidate) => candidate.id === attemptId);
    if (!attempt) return;
    attempt.flagged = attempt.flagged.includes(questionId) ? attempt.flagged.filter((id) => id !== questionId) : [...attempt.flagged, questionId];
  });
}

/**
 * Breaks the paper's seal: the official time starts now. A bank paper's sitting gets its tasks here, from the session
 * the bank started at that moment, with the deadline taken as the request left (never later than the bank's).
 */
export function openSimulation(attemptId: string, bank?: { questionIds: string[]; deadline: string; startedAt?: string; sessionId?: string; notes?: SimulationAttempt["notes"]; flagged?: string[] }) {
  mutate((draft) => {
    const attempt = draft.simulations.find((candidate) => candidate.id === attemptId);
    const paper = attempt ? PAPER_BY_ID[attempt.paperId] : undefined;
    if (!attempt || !paper || attempt.status !== "in_progress" || !attempt.sealed) return;
    const now = new Date();
    attempt.sealed = false;
    // A sitting resumed from the bank keeps its own start; a new one starts now.
    attempt.startedAt = bank?.startedAt ?? now.toISOString();
    attempt.deadline = bank?.deadline ?? new Date(now.getTime() + paper.minutes * 60_000).toISOString();
    if (bank) attempt.questionIds = bank.questionIds;
    if (bank?.sessionId) attempt.bankSessionId = bank.sessionId;
    if (bank?.notes?.length) attempt.notes = bank.notes;
    if (bank?.flagged?.length) attempt.flagged = bank.flagged;
  });
}

/** Drops started sittings that hold no tasks (left by a failed restore): they can never be sat or reported. */
export function dropEmptySittings() {
  if (!getState().simulations.some((attempt) => attempt.status === "in_progress" && !attempt.sealed && !attempt.questionIds.length)) return;
  mutate((draft) => {
    draft.simulations = draft.simulations.filter((attempt) => !(attempt.status === "in_progress" && !attempt.sealed && !attempt.questionIds.length));
  });
}

/**
 * A sitting still open on the bank, taken up in this browser (another device, a cleared or new browser): its tasks,
 * the answers saved so far, the bank's own start and deadline, and its notes. One attempt per bank session: an
 * existing one is refilled, never duplicated. Returns its id.
 */
export function restoreSimulation(sitting: { sessionId: string; paperId: string; questionIds: string[]; startedAt: string; deadline: string; answers: Array<{ questionId: string; value: string }>; notes: SimulationAttempt["notes"]; flagged: string[] }): string | null {
  if (!PAPER_BY_ID[sitting.paperId] || !sitting.questionIds.length) return null;
  let id: string | null = null;
  mutate((draft) => {
    let attempt = draft.simulations.find((candidate) => candidate.bankSessionId === sitting.sessionId);
    if (!attempt) {
      // A sealed sitting of the same paper never started here: it was this one, waiting on its cover.
      draft.simulations = draft.simulations.filter((candidate) => !(candidate.paperId === sitting.paperId && candidate.status === "in_progress" && candidate.sealed));
      attempt = { id: uid("sim"), profileId: draft.activeProfileId, paperId: sitting.paperId, questionIds: [], startedAt: sitting.startedAt, deadline: sitting.deadline, status: "in_progress", answers: {}, timeMs: {}, flagged: [], current: 0 };
      draft.simulations.unshift(attempt);
    }
    if (attempt.status !== "in_progress") return;
    attempt.bankSessionId = sitting.sessionId;
    attempt.sealed = false;
    attempt.questionIds = sitting.questionIds;
    attempt.startedAt = sitting.startedAt;
    attempt.deadline = sitting.deadline;
    for (const { questionId, value } of sitting.answers) {
      const question = questionOf(attempt, questionId);
      // What this browser typed since wins over the bank's copy of an earlier save.
      if (!question || attempt.answers[questionId]) continue;
      const result = grade(question, value);
      attempt.answers[questionId] = { value, correct: result.correct, points: result.points, hints: 0, ai: false, at: new Date().toISOString(), ms: 0 };
    }
    attempt.flagged = [...new Set([...attempt.flagged, ...sitting.flagged])];
    if (sitting.notes?.length) attempt.notes = [...(attempt.notes ?? []), ...sitting.notes.filter((note) => !attempt!.notes?.some((own) => own.id === note.id))];
    id = attempt.id;
  });
  return id;
}

/**
 * Past sessions read back from the server (H1, lib/dashboard/history.ts), merged into this browser's copy without
 * sending anything back (applyServer). A session this browser already holds (its id, or the bank session it started)
 * is the same practice: the server only fills answers it lacks and closes one finished elsewhere; local-only fields
 * (roadmap diff, roadmapFront, AI flags, selfParts) stay. A new one is added with its own Historia line. Sample-bank and
 * offline practices aren't touched. Topic stats follow from the restored answers (answerLog).
 */
export function restoreSessions({ practices, simulations, marks = false }: { practices: Practice[]; simulations: SimulationAttempt[]; /** Nothing waits to be sent from here: the server's self-marks are the newest. */ marks?: boolean }) {
  if (!practices.length && !simulations.length) return;
  applyServer((draft) => {
    const takeMarks = (here: Record<string, Answer>, theirs: Record<string, Answer>) => {
      if (!marks) return;
      for (const [questionId, answer] of Object.entries(theirs)) {
        const own = here[questionId];
        if (!answer.self || !own || !(own.self || own.pending) || (own.self && own.points === answer.points)) continue;
        // Marked on another device: the points are the server's, the picks per row were only ever that browser's.
        own.points = answer.points;
        own.correct = answer.correct;
        own.self = true;
        delete own.pending;
        delete own.selfParts;
      }
    };
    const hrefs = new Set(draft.activity.map((event) => event.href).filter(Boolean));
    const note = (event: Omit<ActivityEvent, "id">) => {
      if (event.href && hrefs.has(event.href)) return;
      if (event.href) hrefs.add(event.href);
      draft.activity.push({ id: uid("act"), ...event });
    };
    for (const restored of practices) {
      const here = draft.practices.find((practice) => practice.id === restored.id || practice.bankSessionId === restored.id || (!practice.bankSessionId && bankIdsOf(practice.questionIds[0] ?? "")?.sessionId === restored.id && practice.questionIds.join() === restored.questionIds.join()));
      if (here) {
        here.bankSessionId = restored.id;
        here.sessionTasks = { ...restored.sessionTasks, ...here.sessionTasks };
        for (const [questionId, answer] of Object.entries(restored.answers)) if (!here.answers[questionId]) here.answers[questionId] = answer;
        takeMarks(here.answers, restored.answers);
        here.elapsedMs = Math.max(here.elapsedMs, restored.elapsedMs);
        // What was typed and not checked: whichever side has changed since the server last had this browser's; both have, this one's stays.
        for (const questionId of new Set([...Object.keys(restored.drafts ?? {}), ...Object.keys(here.draftsSent ?? {})])) {
          if (here.answers[questionId]) continue;
          const theirs = restored.drafts?.[questionId] ?? "";
          const mine = here.drafts?.[questionId] ?? "";
          if (mine === (here.draftsSent?.[questionId] ?? "")) here.drafts = { ...here.drafts, [questionId]: theirs };
          here.draftsSent = { ...here.draftsSent, [questionId]: theirs };
        }
        if (here.status === "in_progress" && restored.status === "completed") Object.assign(here, { status: "completed", completedAt: restored.completedAt, updatedAt: restored.updatedAt });
        continue;
      }
      draft.practices.push(restored);
      if (restored.status === "completed") {
        const score = scoreAnswers(restored.questionIds, restored.answers);
        note({ at: restored.completedAt ?? restored.updatedAt, profileId: restored.profileId, kind: "practice_completed", title: `Ukończono trening: ${restored.title}`, detail: `${score.points}/${score.max} pkt · ${score.percent}%`, href: `/dashboard/training/${restored.id}`, subject: restored.subject });
      } else {
        note({ at: restored.createdAt, profileId: restored.profileId, kind: "practice_started", title: `Rozpoczęto trening: ${restored.title}`, href: `/dashboard/training/session/${restored.id}`, subject: restored.subject });
      }
    }
    for (const restored of simulations) {
      const here = draft.simulations.find((attempt) => attempt.id === restored.id || attempt.bankSessionId === restored.id);
      if (here) {
        takeMarks(here.answers, restored.answers);
        continue;
      }
      draft.simulations.push(restored);
      const score = scoreAnswers(restored.questionIds, restored.answers);
      const paper = PAPER_BY_ID[restored.paperId];
      const completed = restored.status === "completed";
      note({ at: restored.finishedAt ?? restored.startedAt, profileId: restored.profileId, kind: completed ? "simulation_completed" : "simulation_ended", title: `${completed ? "Ukończono symulację" : "Przerwano symulację"}: ${paper ? paperTitle(paper) : ""}`, detail: `${score.points}/${score.max} pkt · ${score.percent}%`, href: `/dashboard/simulations/attempt/${restored.id}/report`, subject: paper?.subject });
    }
    const newest = (a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at);
    draft.practices.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    draft.simulations.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    draft.activity.sort(newest);
  });
}

/** A handed-in sitting's results as the server holds them; the student's own marks here stay. */
export function takeSittingAnswers(attemptId: string, answers: Record<string, Answer>) {
  applyServer((draft) => {
    const attempt = draft.simulations.find((candidate) => candidate.id === attemptId);
    if (!attempt) return;
    for (const [questionId, answer] of Object.entries(answers)) {
      const own = attempt.answers[questionId];
      if (own?.self && !answer.self) continue;
      attempt.answers[questionId] = { ...own, ...answer, ms: answer.ms || (own?.ms ?? 0) };
      if (!answer.pending) delete attempt.answers[questionId].pending;
    }
  });
}

/** A bank sitting's answers graded against CKE's keys, once the hand-in has revealed them. */
export function regradeSimulation(attemptId: string) {
  mutate((draft) => {
    const attempt = draft.simulations.find((candidate) => candidate.id === attemptId);
    if (!attempt) return;
    for (const [questionId, answer] of Object.entries(attempt.answers)) {
      const question = questionOf(attempt, questionId);
      // A self-marked open answer keeps the student's own mark.
      if (!question?.cke || answer.self) continue;
      const result = grade(question, answer.value);
      answer.correct = result.correct;
      answer.points = result.points;
      if (result.pending) answer.pending = true;
    }
  });
}

/** A highlighter or pen stroke on a sheet of the sitting. */
export function addPaperMark(attemptId: string, page: number, mark: PaperMark) {
  mutate((draft) => {
    const attempt = draft.simulations.find((candidate) => candidate.id === attemptId);
    if (!attempt || attempt.status !== "in_progress" || mark.points.length < 4) return;
    const marks = attempt.marks ?? {};
    marks[page] = [...(marks[page] ?? []), mark];
    attempt.marks = marks;
  });
}

export function removePaperMark(attemptId: string, page: number, index: number) {
  mutate((draft) => {
    const attempt = draft.simulations.find((candidate) => candidate.id === attemptId);
    if (!attempt?.marks?.[page] || attempt.status !== "in_progress") return;
    attempt.marks[page] = attempt.marks[page].filter((_, at) => at !== index);
  });
}

/** A note in the sitting's Notatki, on the task it is about; kept with the attempt. */
export function addSimulationNote(attemptId: string, questionId: string, text: string) {
  mutate((draft) => {
    const attempt = draft.simulations.find((candidate) => candidate.id === attemptId);
    if (!attempt || attempt.status !== "in_progress" || !text.trim()) return;
    attempt.notes = [{ id: crypto.randomUUID(), questionId, text: text.trim(), at: new Date().toISOString() }, ...(attempt.notes ?? [])];
  });
}

export function removeSimulationNote(attemptId: string, noteId: string) {
  mutate((draft) => {
    const attempt = draft.simulations.find((candidate) => candidate.id === attemptId);
    if (attempt) attempt.notes = (attempt.notes ?? []).filter((note) => note.id !== noteId);
  });
}

/** Hands the paper in — or ends it on leaving (§53), which keeps the answers given so far. */
export function finishSimulation(attemptId: string, how: "completed" | "ended") {
  mutate((draft) => {
    const attempt = draft.simulations.find((candidate) => candidate.id === attemptId);
    if (!attempt || attempt.status !== "in_progress") return;
    const profile = draft.profiles.find((candidate) => candidate.id === attempt.profileId) ?? activeProfile(draft);
    const before = topicStatsMap(draft, profile);
    const now = new Date().toISOString();
    attempt.status = how;
    attempt.finishedAt = now;
    const after = topicStatsMap(draft, profile);
    attempt.changes = diffTopics(before, after, attempt.questionIds.map((id) => getQuestion(id)?.topicId ?? ""));
    const score = scoreAnswers(attempt.questionIds, attempt.answers);
    const paper = PAPER_BY_ID[attempt.paperId];
    log(draft, {
      at: now,
      kind: how === "completed" ? "simulation_completed" : "simulation_ended",
      title: `${how === "completed" ? "Ukończono symulację" : "Przerwano symulację"}: ${paper ? paperTitle(paper) : ""}`,
      ...(score.max ? { detail: `${score.points}/${score.max} pkt · ${score.percent}%` } : {}),
      href: `/dashboard/simulations/attempt/${attempt.id}/report`,
      subject: paper?.subject,
    });
    recordChanges(draft, attempt.changes, now);
    syncMemory(draft);
  });
}

/* ── Korepetytor AI ──────────────────────────────────────────────────────── */

export function createChat(agentId = "tutor", context?: Chat["context"], purpose?: Chat["purpose"]) {
  const id = uid("chat");
  mutate((draft) => {
    const now = new Date().toISOString();
    draft.chats.unshift({ id, profileId: draft.activeProfileId, agentId, title: "Nowa rozmowa", messages: [], createdAt: now, updatedAt: now, context, ...(purpose ? { purpose } : {}) });
  });
  return id;
}

/** The name a conversation gets from its first message, here and on the server (the tutor route). */
export const titleFrom = (text: string) => text.trim().slice(0, 60);

/** Still the name the app gave it: the placeholder, or the words of a question that never went through. */
const autoTitled = (chat: Chat) => chat.title === "Nowa rozmowa" || chat.messages.some((message) => message.role === "user" && titleFrom(message.text) === chat.title);

/** Conversations being deleted on the server right now: an answer that ends meanwhile says nothing about them. */
const leavingChats = new Set<string>();
/** A conversation's first message on its way, until the server has named the conversation (or never will). */
const openingChats = new Map<string, Promise<void>>();
/** Resolves once every conversation being opened has its server id, or never will. */
export const openingsNamed = () => Promise.all(openingChats.values());
/** Counts deletions, so a list read meanwhile can tell it is older than one. */
let deletions = 0;
export const chatDeletions = () => deletions;
/** Whether a conversation is being opened or deleted at this moment, so what the server's list says about it is already old. */
export const chatInFlight = (chatId: string) => leavingChats.has(chatId) || openingChats.has(chatId);

/**
 * Deletes conversations, the server first (lib/dashboard/sync.ts `removeChat`, `clearChatHistory`): `onServer` gets their
 * server ids once any still being opened has its own, and this browser's copy goes only when it answers true. Saved at
 * once, so another tab with the same conversation open doesn't write it back.
 */
export async function deleteChats(ids: string[], onServer: (serverIds: string[]) => Promise<boolean>): Promise<boolean> {
  const own = new Set(ids);
  for (const id of own) leavingChats.add(id);
  try {
    await Promise.all(ids.map((id) => openingChats.get(id)));
    const serverIds = getState().chats.flatMap((chat) => (own.has(chat.id) && chat.remoteId ? [chat.remoteId] : []));
    if (!(await onServer(serverIds))) return false;
    deletions += 1;
    mutate((draft) => {
      draft.chats = draft.chats.filter((chat) => !own.has(chat.id));
    });
    flushSave();
    return true;
  } finally {
    for (const id of own) leavingChats.delete(id);
  }
}

export function renameChat(chatId: string, title: string) {
  mutate((draft) => {
    const chat = draft.chats.find((candidate) => candidate.id === chatId);
    if (chat && title.trim()) chat.title = title.trim();
  });
}

function messageIn(draft: DashboardState, chatId: string, messageId: string) {
  return draft.chats.find((chat) => chat.id === chatId)?.messages.find((candidate) => candidate.id === messageId);
}

/** The student's thumbs up or down on a reply. */
export function rateMessage(chatId: string, messageId: string, feedback: "up" | "down") {
  mutate((draft) => {
    const message = messageIn(draft, chatId, messageId);
    if (message) message.feedback = feedback;
  });
}

/** The student's report of a problem with a reply, and why. Kept with the reply, on the server too (sync.ts). */
export function reportMessage(chatId: string, messageId: string, reason: string) {
  mutate((draft) => {
    const message = messageIn(draft, chatId, messageId);
    if (message) message.reported = reason;
  });
}

/**
 * Today's study sessions as the server has counted them, over this browser's own count (another device's are in it).
 * Not while a conversation is just being opened: its session is counted here first.
 */
export function takeServerSessions(draft: DashboardState, sessions: number | undefined) {
  if (sessions === undefined || openingChats.size) return;
  const now = new Date();
  const today = dayKey(now);
  const here = draft.usage.day === today ? draft.usage.sessions : 0;
  const week = weekKey(now);
  const weekHere = draft.usage.week === week ? draft.usage.weekSessions : 0;
  draft.usage = { day: today, sessions, week, weekSessions: Math.max(sessions, weekHere - here + sessions) };
}

/** Counts one study session opened today and this week (the day rolls over at midnight, the week on Monday). */
function spendSession(draft: DashboardState) {
  const now = new Date();
  const today = dayKey(now);
  const week = weekKey(now);
  if (draft.usage.day !== today) draft.usage = { ...draft.usage, day: today, sessions: 0 };
  if (draft.usage.week !== week) draft.usage = { ...draft.usage, week, weekSessions: 0 };
  draft.usage.sessions++;
  draft.usage.weekSessions++;
}

/**
 * Takes one of today's study sessions for a one-off use of Korepetytor AI outside a conversation (a report's
 * "Wyjaśnij z Korepetytorem AI", the builder's "Pomoc AI"); false when today's are used up.
 */
export function takeSession(): boolean {
  if (sessionsLeft(getState()).left <= 0) return false;
  mutate(spendSession);
  return true;
}

/** What to tell the student when `takeSession` says no: today's sessions are used up, or this week's. */
export function sessionLimitNotice() {
  return sessionLimitMessage(getState());
}

/* ── A share link opened before the onboarding ───────────────────────────── */

const PENDING_SHARE_KEY = "examax:dashboard:pending-share";

/** Keeps a share link's payload (`?t=`) through the onboarding, in this tab only; one that can't be read is not kept. */
export function keepPendingShare(payload: string) {
  if (!decodeSharedTraining(payload)) return;
  try {
    window.sessionStorage.setItem(PENDING_SHARE_KEY, payload);
  } catch {
    // Without storage the link is simply lost; the onboarding goes on as usual.
  }
}

/** The kept payload, once: removed as it is read, and checked again before it is used. */
export function takePendingShare(): string | null {
  try {
    const payload = window.sessionStorage.getItem(PENDING_SHARE_KEY);
    window.sessionStorage.removeItem(PENDING_SHARE_KEY);
    return payload && decodeSharedTraining(payload) ? payload : null;
  } catch {
    return null;
  }
}

/** Dev only ("Dane" › "Zużyj sesję"): spends one of today's sessions, to try the empty state. */
export function spendSessionForPreview() {
  mutate(spendSession);
}

/** Leaves a conversation's session (the next question, "Nowa rozmowa", leaving the practice): it is kept, read-only. */
export function closeSession(chatId: string) {
  mutate((draft) => {
    const chat = draft.chats.find((candidate) => candidate.id === chatId);
    if (chat?.session && !chat.session.closedAt) chat.session.closedAt = new Date().toISOString();
  });
}

/** Opens the chat's session on its first message (one of today's), or says why it can't take one: false when it is closed, full or today's are spent. */
function admit(draft: DashboardState, chat: Chat) {
  const session = sessionOf(chat, draft);
  if (runningSitting(draft)) return false;
  if (chat.testLimit || session.phase === "full" || session.phase === "closed" || session.phase === "asked") return false;
  if (sessionsLeft(draft).by === "month") return false;
  if (session.phase === "new") {
    if (sessionsLeft(draft).left <= 0) return false;
    spendSession(draft);
    chat.session = { startedAt: new Date().toISOString(), used: 0 };
  }
  return true;
}

/** A session the server never counted goes back to the day. */
function returnSession(draft: DashboardState, chat: Chat) {
  chat.session = undefined;
  draft.usage.sessions = Math.max(0, draft.usage.sessions - 1);
  draft.usage.weekSessions = Math.max(0, draft.usage.weekSessions - 1);
}

/** The dev panel's "Wyzeruj limity AI", this browser's side: today's sessions, the limit marks and the remembered choices. */
export function clearAiLimits() {
  mutate((draft) => {
    draft.usage = { ...draft.usage, sessions: 0, weekSessions: Math.max(0, draft.usage.weekSessions - draft.usage.sessions) };
    if (draft.ai) draft.ai = { ...draft.ai, monthPercent: 0, monthExhausted: false };
    draft.settings.ai = { ...draft.settings.ai, historyAccess: "ask", permissions: {} };
    for (const chat of draft.chats) delete chat.testLimit;
  });
}

/** Adds a message's cost to its conversation's session, closing the session once its context is spent. */
function charge(draft: DashboardState, chat: Chat, message: Chat["messages"][number]) {
  if (!chat.session) return;
  chat.session.used += messageCost(message);
  if (chat.session.used >= sessionOf(chat, draft).budget && !chat.session.closedAt) chat.session.closedAt = message.at;
}

/**
 * "Zapytaj Korepetytora" under a task's stored explanation (E6 decision (a)): the task's own conversation, the newest
 * one still open for it, or a new empty one about it. Nothing is asked and no session is taken until the student sends
 * a message; the route gets the task as its attachment (remoteRequest, `chat.context`). Returns the conversation's id.
 */
export function openTaskChat(practiceId: string, questionId: string, title: string): string {
  let id = "";
  mutate((draft) => {
    const open = draft.chats.find((chat) => chat.context?.practiceId === practiceId && chat.context.questionId === questionId && !["closed", "full", "asked"].includes(sessionOf(chat, draft).phase));
    if (open) {
      id = open.id;
      return;
    }
    const now = new Date().toISOString();
    const chat: Chat = { id: uid("chat"), profileId: draft.activeProfileId, agentId: "tutor", title, messages: [], createdAt: now, updatedAt: now, context: { practiceId, questionId } };
    draft.chats.unshift(chat);
    id = chat.id;
  });
  return id;
}

function runAction(draft: DashboardState, chat: Chat, action: TutorAction): string {
  switch (action.type) {
    case "create_practice": {
      const id = createPracticeIn(draft, action.config, "ai", { reason: "Z rozmowy" });
      action.practiceId = id;
      return "";
    }
    case "remember":
      draft.memory.unshift({ id: uid("mem"), section: "preferences", text: action.text, source: "user", updatedAt: new Date().toISOString() });
      return "";
    case "mark_topic":
      prefsOf(draft, chat.profileId)[action.topicId] = { ...prefsOf(draft, chat.profileId)[action.topicId], familiar: true };
      log(draft, { kind: "roadmap_change", title: `Opanowany: ${TOPICS[action.topicId]?.name}` });
      return `Zrobione — „${TOPICS[action.topicId]?.name}” jest oznaczony jako opanowany.`;
    case "add_topic":
      prefsOf(draft, chat.profileId)[action.topicId] = { ...prefsOf(draft, chat.profileId)[action.topicId], added: true, removed: false };
      log(draft, { kind: "roadmap_change", title: `Dodano do roadmapy: ${TOPICS[action.topicId]?.name}` });
      return `Zrobione — „${TOPICS[action.topicId]?.name}” jest na roadmapie.`;
    case "remove_topic":
      prefsOf(draft, chat.profileId)[action.topicId] = { ...prefsOf(draft, chat.profileId)[action.topicId], removed: true };
      log(draft, { kind: "roadmap_change", title: `Usunięto z roadmapy: ${TOPICS[action.topicId]?.name}` });
      return `Zrobione — „${TOPICS[action.topicId]?.name}” zniknął z roadmapy. Przywrócisz go w Roadmapa › Działy.`;
    case "remove_chapter":
      for (const topicId of action.topicIds) prefsOf(draft, chat.profileId)[topicId] = { ...prefsOf(draft, chat.profileId)[topicId], removed: true };
      log(draft, { kind: "roadmap_change", title: `Usunięto dział z roadmapy (${topicsCount(action.topicIds.length)})` });
      return `Zrobione — dział zniknął z roadmapy (${topicsCount(action.topicIds.length)}).`;
    case "prioritize": {
      const profile = draft.profiles.find((candidate) => candidate.id === chat.profileId) ?? activeProfile(draft);
      const prefs = prefsOf(draft, profile.id);
      // Each goes to the very front, so the last one moved is the first named.
      for (const topicId of [...action.topicIds].reverse()) {
        const topic = TOPICS[topicId];
        if (!topic) continue;
        const siblings = roadmapTopics(profile, prefs, topic.subject).filter((candidate) => candidate.chapterId === topic.chapterId && candidate.id !== topicId);
        [topic, ...siblings].forEach((candidate, position) => (prefs[candidate.id] = { ...prefs[candidate.id], priority: position }));
      }
      log(draft, { kind: "roadmap_change", title: `Na początku roadmapy: ${action.topicIds.map((topicId) => TOPICS[topicId]?.name).join(", ")}` });
      return "Zrobione — od tego tematu zaczną się rekomendacje.";
    }
    case "course":
    case "simulation":
      return "";
    case "switch_profile":
      draft.activeProfileId = action.profileId;
      return "Zrobione — przełączono profil egzaminu.";
  }
}

/**
 * Sends the student's message and adds the tutor's reply (§59). The first message opens the conversation's
 * study session, taking one of today's; both messages add to its context. Returns false when the session is
 * full or closed, or a new one can't be opened today.
 */
export function sendMessage(chatId: string, text: string, attachments?: ChatAttachment[]): boolean {
  let sent = false;
  let remote: { request: RemoteRequest; replyId: string } | null = null;
  // Test mode's hashtags are commands: the route gets them, the conversation never shows them.
  const raw = text;
  if (process.env.NODE_ENV === "development" && testModeOn()) text = takeTag(text).message;
  mutate((draft) => {
    const chat = draft.chats.find((candidate) => candidate.id === chatId);
    if (!chat || !admit(draft, chat)) return;
    sent = true;
    const now = new Date();
    const asked: Chat["messages"][number] = { id: uid("msg"), role: "user", text: text.trim(), at: now.toISOString(), attachments: attachments?.length ? attachments : undefined };
    chat.messages.push(asked);
    charge(draft, chat, asked);
    // The AI route answers every conversation when it is available (round C3): Korepetytor AI's, a custom tutor's,
    // the builder's and a task's own ("Wyjaśnij z AI"), each with references the server resolves. Otherwise the local tutor.
    // While the probe hasn't answered yet, the message waits for it (remoteReply), never going to the local tutor early (POL 4).
    if (remoteTutor() === "on" || tutorAnswering()) {
      // The reply's bubble is there at once, in its "Myśli…" state, and fills as the stream arrives (C13).
      const replyId = uid("msg");
      chat.messages.push({ id: replyId, role: "assistant", text: "", at: new Date(now.getTime() + 1).toISOString(), streaming: true });
      remote = { request: remoteRequest(draft, chat, raw, attachments), replyId };
      chat.updatedAt = asked.at;
      return;
    }
    localReply(draft, chat, text, now);
  });
  if (remote) {
    const { request, replyId } = remote as { request: RemoteRequest; replyId: string };
    void remoteReply(chatId, text, request, replyId);
  }
  return sent;
}

/**
 * What the route gets for a message: the text, the conversation's purpose and tutor, and at most one attachment as a
 * reference the server resolves — the task a "Wyjaśnij z AI" chat is about, or an attached bank paper's sitting. Any
 * other attachment (a topic, a subject, the progress) goes as its label in the text.
 */
function remoteRequest(draft: DashboardState, chat: Chat, text: string, attachments?: ChatAttachment[]): RemoteRequest {
  // An attached answered task first, else the task a "Wyjaśnij z AI" chat is about.
  const picked = attachments?.find((attachment) => attachment.kind === "task");
  // The task's row in the session it was answered in: the attachment's own, or the practice's the chat was opened from.
  const taskRow = (ref: string, bank?: string) => bank ?? bankIdsOf(ref)?.sessionTaskId ?? null;
  const { context } = chat;
  const from = context && [...draft.practices, ...draft.simulations].find((owner) => owner.id === context.practiceId);
  const about = context ? ((from ? rowOf(from, context.questionId)?.sessionTaskId : taskRow(context.questionId)) ?? null) : null;
  const task = (picked ? taskRow(picked.ref, picked.bank) : null) ?? about;
  const sitting = attachments?.find((attachment) => attachment.kind === "simulation");
  const paperId = sitting ? draft.simulations.find((attempt) => attempt.id === sitting.ref)?.paperId : undefined;
  const paper = paperId && PAPER_BY_ID[paperId]?.bank ? paperId : null;
  const labels = (attachments ?? []).filter((attachment) => (attachment !== sitting || !paper) && (attachment !== picked || !task))
    // A training or a paper nobody can look up goes as its title only, and says so; a message that names it already says enough.
    .flatMap(({ kind, label, bank }) => (kind !== "practice" && kind !== "simulation" ? [label] : text.includes(label) ? [] : [bank ? label : `${label} (sam tytuł, bez wyników)`]));
  return {
    chatId: chat.remoteId ?? null,
    message: labels.length ? `${text.trim()}\n\n(Załączone: ${labels.join(", ")})` : text.trim(),
    attachment: task ? { kind: "task", sessionTaskId: task } : paper ? { kind: "paper", slug: paper } : null,
    purpose: chat.purpose ?? null,
    agentId: chat.agentId !== "tutor" ? chat.agentId : null,
    ...(chat.remoteId ? {} : { profileId: chat.profileId || null, aboutTask: about }),
    ...(attachments?.length ? { attachments: attachments.slice(0, 6).map(({ kind, ref, label, detail, bank }) => {
      // The bank's own row: the server reads it for this student only, and never takes a result from here.
      const row = kind === "task" ? taskRow(ref, bank) : bank;
      return { kind, ref: ref.slice(0, 80), label: label.slice(0, 120), ...(detail ? { detail: detail.slice(0, 60) } : {}), ...(row ? { bank: row } : {}) };
    }) } : {}),
  };
}

/** "Zezwól" on a proposed simulation: `detail` is the paper's slug. The first to answer it prevents the default. */
export const OPEN_SIMULATION = "examax:open-simulation";

/**
 * The student's click in the permission pane (AI-core item 0), for the request it shows (lib/dashboard/ai/asks.ts).
 * One the AI tutor made is settled by the server first, once and in its own conversation; then the app does it and the
 * tutor goes on in a new bubble. One of the local tutor's is settled here. `build`: false in the training builder, which
 * starts the training itself.
 */
export function answerAsk(chatId: string, allow: boolean, remember: boolean, build = true) {
  let request: RemoteRequest | null = null;
  let replyId = "";
  let asked: PendingAsk | null = null;
  mutate((draft) => {
    const chat = draft.chats.find((candidate) => candidate.id === chatId);
    asked = pendingAsk(chat);
    if (!chat || !asked) return;
    if (chat.remoteId && asked.serverId) {
      replyId = uid("msg");
      // The tutor goes on after the reply's last request; until then the next pane follows, with no bubble between them.
      const more = asked.message?.actions?.some((other) => other !== asked!.request && other.state === "pending");
      if (!more) chat.messages.push({ id: replyId, role: "assistant", text: "", at: new Date().toISOString(), streaming: true });
      request = { chatId: chat.remoteId, consent: { id: asked.serverId, item: asked.item, allow, remember } };
      return;
    }
    const note = settleAsk(draft, chat, asked, allow, { remember, build });
    if (note) chat.messages.push({ id: uid("msg"), role: "assistant", text: note, at: new Date().toISOString() });
  });
  if (!request || !asked) return;
  const { kind, message, request: wanted, item } = asked as PendingAsk;
  void remoteReply(chatId, "", request, replyId, (verdict) => {
    mutate((draft) => {
      const chat = draft.chats.find((candidate) => candidate.id === chatId);
      const own = message ? (chat?.messages.find((candidate) => candidate.id === message.id) ?? null) : null;
      const request = own?.actions?.find((candidate) => candidate.id === wanted?.id) ?? null;
      if (!chat || (message ? request?.state !== "pending" : !chat.ask)) return;
      settleAsk(draft, chat, { kind, message: own, request, serverId: null, item }, verdict.state === "done", { remember: remember && verdict.first, build: build && verdict.first, saved: verdict.memory ?? verdict.simulation !== null });
    });
    if (verdict.memory) memorySaved();
    // The conversation on screen opens the paper's start dialog (Thread.tsx, or Symulacje itself).
    if (verdict.simulation) window.dispatchEvent(new CustomEvent(OPEN_SIMULATION, { detail: verdict.simulation, cancelable: true }));
  });
}

/**
 * Opens a course's step (AI-TEACH item 3): "Krok 2: …" goes into the conversation as one of the student's messages and
 * the tutor explains it, once; every time after, the same words are there to read. `id`: the server message with the
 * course. It opens in an ended session too, and takes none of the
 * day's. False when the month is spent, the guard closed the conversation, or a reply is being written.
 */
export function openStep(chatId: string, id: string, n: number): boolean {
  let request: RemoteRequest | null = null;
  let text = "";
  const replyId = uid("msg");
  mutate((draft) => {
    const chat = draft.chats.find((candidate) => candidate.id === chatId);
    const course = chat?.messages.find((message) => message.serverId === id)?.actions?.find(({ action, state }) => action.type === "course" && state === "done")?.action;
    if (!chat?.remoteId || course?.type !== "course" || !course.course.steps[n]) return;
    const ref = stepRef(id, n);
    if (stepsStopped(chat, draft) || chat.messages.some((message) => message.streaming || isWhole(message, ref))) return;
    // Stopped or broken off before: what there is of it makes way, and isn't counted a second time.
    chat.messages = chat.messages.filter((message, at, all) => !isStep(message, ref) && !(message.role === "assistant" && at > 0 && all[at - 1].role === "user" && isStep(all[at - 1], ref)));
    const { title } = course.course.steps[n];
    const now = Date.now();
    text = `Krok ${n + 1}: ${title}`;
    const asked: ChatMessage = { id: uid("msg"), role: "user", text, at: new Date(now).toISOString(), attachments: [{ kind: "step", ref, label: title }] };
    chat.messages.push(asked, { id: replyId, role: "assistant", text: "", at: new Date(now + 1).toISOString(), streaming: true });
    charge(draft, chat, asked);
    chat.updatedAt = asked.at;
    request = { chatId: chat.remoteId, step: { id, n } };
  });
  if (!request) return false;
  void remoteReply(chatId, text, request, replyId);
  return true;
}

/** "Zatrzymaj" while the tutor writes: its words so far stay. */
export async function stopReply(chatId: string) {
  // A conversation being opened has no server id yet: the stop waits for it.
  await openingChats.get(chatId);
  const remoteId = getState().chats.find((chat) => chat.id === chatId)?.remoteId;
  if (!remoteId) return;
  mutate((draft) => {
    const message = draft.chats.find((chat) => chat.id === chatId)?.messages.find((candidate) => candidate.streaming);
    if (message) message.stopped = true;
  });
  // Pressed before the server began to write (it reads the conversation first): asked again while the reply is on its way.
  const arriving = () => !!getState().chats.find((chat) => chat.id === chatId)?.messages.some((message) => message.streaming);
  for (let tries = 0; tries < 8 && arriving() && !(await stopRemote(remoteId)); tries++) await new Promise((resolve) => setTimeout(resolve, 400));
}

/** The tutor saved a note on the server: Pamięć AI reads the server's memory again (lib/dashboard/sync.ts). */
function memorySaved() {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("examax:memory-saved"));
}

/**
 * Keeps one answer and does what was allowed. A training from the bank is built by its card (start_session), and a note
 * the AI tutor asked for is already saved by the server (`saved` says whether it fitted). Returns the local tutor's line.
 */
function settleAsk(draft: DashboardState, chat: Chat, { kind, request }: PendingAsk, allow: boolean, { remember, build, saved }: { remember: boolean; build: boolean; saved?: boolean }): string {
  chat.updatedAt = new Date().toISOString();
  if (kind === "history") {
    delete chat.ask;
    if (remember) draft.settings.ai.historyAccess = allow ? "allow" : "deny";
    return "";
  }
  if (!request) return "";
  request.state = allow ? "done" : "declined";
  if (remember && kind !== "profile" && kind !== "course" && kind !== "simulation") draft.settings.ai.permissions = { ...draft.settings.ai.permissions, [kind]: allow ? "allow" : "deny" };
  if (!allow) return "W porządku, niczego nie zmieniam.";
  const { action } = request;
  let note = "";
  if (action.type === "create_practice") {
    if (build && BANK_MODE) action.autoStart = true;
    else if (build) runAction(draft, chat, action);
  } else if ((action.type === "remember" || action.type === "simulation") && saved !== undefined) {
    if (!saved) action.failed = true;
  } else note = runAction(draft, chat, action);
  syncMemory(draft);
  return note;
}

/** The local tutor's reply (lib/dashboard/tutor.ts), as every reply was before the AI route. */
function localReply(draft: DashboardState, chat: Chat, text: string, now: Date) {
  const agent = draft.agents.find((candidate) => candidate.id === chat.agentId) ?? null;
  const reply = respond(draft, chat, text, agent);
  if (chat.title === "Nowa rozmowa") chat.title = chatTitle(text, reply, draft, chat) ?? chat.title;
  const message: Chat["messages"][number] = { id: uid("msg"), role: "assistant", text: reply.text, at: new Date(now.getTime() + 1).toISOString(), suggestions: draft.settings.ai.proactive ? reply.suggestions : undefined, steps: reply.steps };
  if (reply.action) {
    // Permission is asked in the pane, never in the words (AI-core item 0).
    message.text = reply.text.split(/(?<=[.!?])\s+(?=[\p{Lu}„])/u).filter((sentence) => !sentence.trimEnd().endsWith("?")).join(" ");
    const kind = kindOf(reply.action);
    const kept = kind === "history" || kind === "profile" || kind === "course" || kind === "simulation" || chat.purpose === "builder" ? undefined : draft.settings.ai.permissions[kind];
    // What the student asks for by name is asked again, even after a remembered "Nie teraz".
    if (kept === "deny" && !askedByName(text).some((named) => named === kind)) message.text = "Nie robię tego, zgodnie z wyborem w Korepetytor AI › Osobowość.";
    else {
      const request: ChatRequest = { id: "a0", action: reply.action, state: "pending" };
      message.actions = [request];
      if (kept === "allow") settleAsk(draft, chat, { kind, message, request, serverId: null, item: "a0" }, true, { remember: false, build: true });
    }
  }
  chat.messages.push(message);
  charge(draft, chat, message);
  chat.updatedAt = message.at;
}

/**
 * The AI tutor's reply for a message already in the conversation. What it asks to do becomes a card, pending until the
 * student answers in the pane. A refusal from the server's limits is one line of the tutor's; anything else falls back
 * to the local tutor. `onSettled`: the request is the student's own answer, and the server has settled it.
 */
async function remoteReply(chatId: string, text: string, request: RemoteRequest, replyId: string, onSettled?: (settled: Settled) => void) {
  const answering = "consent" in request;
  const step = "step" in request ? request.step : null;
  // The server names a new conversation before its first word; deleting it waits for that name.
  const opening = !request.chatId;
  let opened = () => {};
  if (opening) openingChats.set(chatId, new Promise<void>((resolve) => (opened = resolve)));
  const named = () => {
    if (opening) openingChats.delete(chatId);
    opened();
  };
  await tutorAnswering();
  const ask = () =>
    askRemoteTutor(request, (sofar) =>
      mutate((draft) => {
        const message = draft.chats.find((candidate) => candidate.id === chatId)?.messages.find((candidate) => candidate.id === replyId);
        if (!message?.streaming) return;
        message.text = sofar;
        delete message.tool;
      }),
      onSettled,
      (serverId) => {
        mutate((draft) => {
          const chat = draft.chats.find((candidate) => candidate.id === chatId);
          if (!chat) return;
          if (opening && autoTitled(chat)) chat.title = titleFrom(text) || chat.title;
          chat.remoteId = serverId;
        });
        named();
      },
      (tool) =>
        mutate((draft) => {
          const message = draft.chats.find((candidate) => candidate.id === chatId)?.messages.find((candidate) => candidate.id === replyId);
          if (message?.streaming) message.tool = tool;
        }),
    );
  // Null only where there is no AI at all, so the local tutor answers below. A finished reply always has words or a
  // request; one with neither is a failure and says so (AI-core item 3).
  const got = remoteTutor() === "off" ? null : await ask().finally(named);
  named();
  // A page being closed cuts the request off too, and must not save that as a lost question: it never gets past this wait.
  if (got && !got.ok && got.refused === "network") await new Promise((resolve) => setTimeout(resolve, 50));
  const reply: RemoteReply = got?.ok && !got.text && !got.asks.length && !answering ? { ok: false, refused: "failed" } : got;
  let lostToNetwork = false;
  let unanswered = false;
  // A question the server never took leaves the thread and waits in the composer, with what was attached to it.
  let returned: Returned | null = null;
  let gone = false;
  let sitting = false;
  const takeBack = (chat: Chat) => {
    const index = chat.messages.findLastIndex((message) => message.role === "user" && message.text === text.trim());
    if (index < 0) return;
    const { attachments } = chat.messages.splice(index, 1)[0];
    // A course's step is opened from its card again, not from the composer.
    if (!step) returned = { text: text.trim(), attachments };
  };
  mutate((draft) => {
    const chat = draft.chats.find((candidate) => candidate.id === chatId);
    if (!chat) return;
    const now = new Date();
    const at = chat.messages.findIndex((candidate) => candidate.id === replyId);
    const placeholder = at >= 0 ? chat.messages[at] : null;
    // Anything but a finished reply takes the waiting bubble away first.
    if (!reply || !reply.ok) {
      if (at >= 0) chat.messages.splice(at, 1);
    }
    // Deleted, on another device or in another tab: it leaves this browser too, and the question waits in a new one.
    if (reply && !reply.ok && reply.refused === "gone") {
      if (leavingChats.has(chatId)) return;
      gone = true;
      if (!answering) takeBack(chat);
      draft.chats = draft.chats.filter((candidate) => candidate.id !== chatId);
      return;
    }
    // Taken back with the conversation it opened: the server has no such conversation any more.
    if (opening && reply && !reply.ok && reply.undone) {
      delete chat.remoteId;
      if (chat.title === titleFrom(text)) chat.title = "Nowa rozmowa";
    }
    // No key: the local tutor answers (a consent answer has no question of its own to answer).
    if (!reply) return text ? localReply(draft, chat, text, now) : undefined;
    if (!reply.ok && (reply.refused === "network" || reply.refused === "stopped")) {
      lostToNetwork = reply.refused === "network";
      // An answer to the pane: it is still there to answer, or already settled; there is no question to give back.
      if (answering) return;
      // Stopped past the day's ten (S3): the server kept the question and counted it, so it stays here too.
      if (reply.refused === "stopped" && !reply.undone && !step) {
        chat.updatedAt = now.toISOString();
        return;
      }
      // Never reached the server: the question goes back to the composer, which shows the offline bar (C4).
      takeBack(chat);
      // The message that opened this conversation's session never went out: the session and the day's count go back.
      if (chat.session && !chat.messages.some((message) => message.role === "user")) {
        returnSession(draft, chat);
      }
      return;
    }
    if (!reply.ok && reply.refused === "sitting") {
      // A practice exam this browser didn't know of (another device): nothing was counted, and the composer's line says it.
      sitting = true;
      takeBack(chat);
      if (chat.session && !chat.messages.some((message) => message.role === "user")) returnSession(draft, chat);
      chat.updatedAt = now.toISOString();
      return;
    }
    if (!reply.ok && reply.test) {
      // #limit: the question and the session it opened go back, and only this conversation says so.
      takeBack(chat);
      if (chat.session && !chat.messages.some((message) => message.role === "user")) returnSession(draft, chat);
      chat.testLimit = reply.test;
      chat.updatedAt = now.toISOString();
      return;
    }
    if (!reply.ok && (reply.refused === "month" || reply.refused === "day")) {
      // The month's budget or today's sessions: the composer's one line says it (never a bubble as well), and a session
      // this message opened is given back, with the message itself, as the server counted nothing.
      if (reply.refused === "month") {
        const renewsOn = reply.resetsAt ? new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date(reply.resetsAt)) : monthRenewal();
        draft.ai = { plans: draft.ai?.plans ?? DEFAULT_AI_PLANS, monthPercent: 100, monthExhausted: true, renewsOn };
      }
      takeBack(chat);
      if (chat.session && !chat.messages.some((message) => message.role === "user")) {
        returnSession(draft, chat);
      }
      // The server's count stands: today's sessions are all used.
      if (reply.refused === "day") draft.usage = { ...draft.usage, day: dayKey(now), sessions: Math.max(draft.usage.sessions, aiPlan(draft).sessionsDaily) };
      chat.updatedAt = now.toISOString();
      return;
    }
    if (!reply.ok) {
      if ((reply.refused === "full" || reply.refused === "asked") && chat.session) {
        chat.session.closedAt = now.toISOString();
        if (reply.context) chat.session.used = Math.max(chat.session.used, sessionOf(chat, draft).budget);
        // The composer's one line says it, never a bubble as well; the question, which the server never took, goes back.
        if (!answering) {
          takeBack(chat);
          chat.updatedAt = now.toISOString();
          return;
        }
      }
      // No answer at all (AI1): the server counted neither the question nor the session it opened, so neither does the app.
      if (reply.undone && !answering) {
        const asked = chat.messages.findLast((message) => message.role === "user" && message.text === text.trim());
        if (asked) asked.refused = true;
        if (asked && chat.session && askedIn(chat) === 0) {
          returnSession(draft, chat);
        }
      }
      // Plain Polish only: no code, status or technical word ever reaches the student.
      const line =
        reply.refused === "full"
          ? "Ta sesja jest pełna. Zacznij nową rozmowę."
          : reply.refused === "asked"
            ? "To była ostatnia wiadomość w tej sesji. Zacznij nową rozmowę."
          : reply.refused === "limit"
            ? `Na dziś to wszystko. Limit wraca o ${resetTime(reply.resetsAt ? new Date(Date.parse(reply.resetsAt) - 1) : undefined)}.`
            : FAILED_LINE;
      if (step && line === FAILED_LINE) takeBack(chat);
      const question = chat.messages.findLast((message) => message.role === "user" && message.text === text.trim());
      const retry = line !== FAILED_LINE ? undefined : answering ? { ask: request.consent.id, item: request.consent.item, allow: request.consent.allow } : step ? { step } : { text: text.trim(), attachments: question?.attachments };
      // A request still waiting in the pane is its own "again".
      if (!answering || !pendingAsk(chat)) chat.messages.push({ id: uid("msg"), role: "assistant", text: line, at: now.toISOString(), local: true, ...(retry ? { retry } : {}) });
      else unanswered = true;
      chat.updatedAt = now.toISOString();
      return;
    }
    if (reply.chatId) chat.remoteId = reply.chatId;
    const { asks } = reply;
    const history = asks.find((ask) => ask.kind === "history");
    // The tutor asked for the history: the pane over the composer waits for the student's answer, which brings a new reply.
    if (history && reply.id) chat.ask = { id: reply.id, item: history.item };
    // Nothing was written (only a request, or an answer with nothing left to do): no bubble (C8a).
    if (!reply.text && asks.every((ask) => ask.kind === "history")) {
      if (at >= 0) chat.messages.splice(at, 1);
      chat.updatedAt = now.toISOString();
      return;
    }
    // A refused message isn't one of the session's messages (the server never keeps it); the third closes the session.
    if (reply.guard) {
      const asked = chat.messages.findLast((message) => message.role === "user" && message.text === text.trim());
      if (asked) asked.refused = true;
    }
    if (reply.closed && chat.session) chat.session = { ...chat.session, closedAt: now.toISOString(), guarded: true };
    const message: Chat["messages"][number] = placeholder ?? { id: replyId, role: "assistant", text: "", at: now.toISOString() };
    message.text = reply.text;
    delete message.streaming;
    delete message.tool;
    // Cut short (the ceiling, the time limit, a broken stream), or given in parts: "Dalej" goes on.
    if (step) message.attachments = [{ kind: "step", ref: stepRef(step.id, step.n), label: text.replace(/^Krok \d+: /, ""), ...(reply.whole ? {} : { cut: true }) }];
    if (step && !reply.whole) delete message.suggestions;
    else if (reply.cut || /„Dalej”/.test(reply.text.slice(-120))) message.suggestions = ["Dalej"];
    else if (reply.suggestions) message.suggestions = reply.suggestions;
    if (reply.id) message.serverId = reply.id;
    for (const ask of asks) {
      const action = actionOf(ask);
      if (!action) continue;
      const request: ChatRequest = { id: ask.item, action, state: "pending" };
      (message.actions ??= []).push(request);
      // The remembered "Zezwól": the server has settled it already, and the app does it now.
      if (ask.state === "done") settleAsk(draft, chat, { kind: ask.kind, message, request, serverId: null, item: ask.item }, true, { remember: false, build: chat.purpose !== "builder", saved: true });
    }
    if (!placeholder) chat.messages.push(message);
    charge(draft, chat, message);
    if (chat.title === "Nowa rozmowa" && text) chat.title = titleFrom(text) || chat.title;
    chat.updatedAt = now.toISOString();
  });
  if (unanswered && typeof window !== "undefined") window.dispatchEvent(new CustomEvent("examax:tutor-unanswered"));
  if (reply?.ok && reply.memory) memorySaved();
  if (gone) flushSave();
  if (sitting) void findSitting(chatId);
  if (returned) giveBack(gone ? NEXT_CHAT : chatId, (returned as Returned).text, (returned as Returned).attachments);
  if (gone && typeof window !== "undefined") window.dispatchEvent(new CustomEvent("examax:chat-gone", { detail: chatId }));
  if (lostToNetwork && typeof window !== "undefined") {
    // Lost to the network: the connection decides (two probes) whether the dashboard is offline (E8).
    reportNetworkFailure();
  }
}

/** The exam the server refused a message for, taken up in this browser; when it can't be, the conversation says it. */
async function findSitting(chatId: string) {
  const { dataSource, restoreRunningSitting } = await import("@/lib/dashboard/data/source");
  // A new browser may not have the papers yet, and a sitting is restored onto its paper.
  await dataSource.getPapers({}).catch(() => null);
  await restoreRunningSitting().catch(() => null);
  if (runningSitting(getState())) return;
  mutate((draft) => {
    draft.chats.find((chat) => chat.id === chatId)?.messages.push({ id: uid("msg"), role: "assistant", text: SITTING_LINE, at: new Date().toISOString(), local: true });
  });
}

type Returned = { text: string; attachments?: ChatAttachment[] };

/** A question that wasn't taken goes back to the composer that shows its conversation. */
function giveBack(chatId: string, text: string, attachments?: ChatAttachment[]) {
  keepLostDraft(chatId, text, attachments);
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("examax:tutor-returned"));
}

/** "Spróbuj ponownie" under the error line: the same question again, or the tutor's next words after an answer in the pane. */
export function retryMessage(chatId: string, messageId: string) {
  let retry: ChatMessage["retry"];
  let replyId = "";
  let remoteId: string | undefined;
  mutate((draft) => {
    const chat = draft.chats.find((candidate) => candidate.id === chatId);
    const at = chat?.messages.findIndex((message) => message.id === messageId) ?? -1;
    retry = chat?.messages[at]?.retry;
    if (!chat || !retry) return;
    chat.messages.splice(at, 1);
    if ("step" in retry) return;
    if ("ask" in retry) {
      remoteId = chat.remoteId;
      replyId = uid("msg");
      chat.messages.push({ id: replyId, role: "assistant", text: "", at: new Date().toISOString(), streaming: true });
    } else {
      // The question is asked again, so it stands once in the conversation.
      const { text } = retry;
      const asked = chat.messages.findLastIndex((message) => message.role === "user" && message.text === text);
      if (asked >= 0) chat.messages.splice(asked, 1);
    }
  });
  if (!retry) return;
  if ("step" in retry) {
    openStep(chatId, retry.step.id, retry.step.n);
    return;
  }
  if ("ask" in retry) {
    if (remoteId) void remoteReply(chatId, "", { chatId: remoteId, consent: { id: retry.ask, item: retry.item, allow: retry.allow, remember: false } }, replyId);
    return;
  }
  // No session left for it: the question goes back to the composer, whose line says why.
  if (!sendMessage(chatId, retry.text, retry.attachments)) {
    giveBack(chatId, retry.text, retry.attachments);
  }
}

/** What the AI tutor asks to do, as the app's own action; null for the history and for anything this curriculum doesn't know. */
export function actionOf(ask: RemoteAsk): TutorAction | null {
  if (ask.kind === "history") return null;
  if (ask.kind === "memory") return { type: "remember", text: ask.text };
  if (ask.kind === "roadmap") return roadmapAction(ask.proposal);
  if (ask.kind === "course") return { type: "course", course: ask.proposal };
  if (ask.kind === "simulation") return { type: "simulation", paper: ask.proposal };
  const { proposal } = ask;
  const topicIds = proposal.topicKeys.filter((key) => TOPICS[key]);
  return { type: "create_practice", config: { title: topicIds.length === 1 ? TOPICS[topicIds[0]].name : "Trening od Korepetytora", subject: proposal.subject, topicIds, difficulty: proposal.difficulty, mode: proposal.mode, count: proposal.count } };
}

/** The route's roadmap change as the app's own action, checked against this curriculum; null when it names nothing known. */
function roadmapAction(change: RoadmapChange): TutorAction | null {
  const keys = "keys" in change ? change.keys : [change.key];
  if (change.change === "remove_chapter") {
    const chapter = CHAPTER_BY_ID[keys[0]];
    return chapter ? { type: "remove_chapter", chapterId: chapter.id, topicIds: chapter.topics.map((topic) => topic.id) } : null;
  }
  const topicIds = keys.filter((key) => TOPICS[key]);
  if (!topicIds.length) return null;
  return change.change === "prioritize" ? { type: "prioritize", topicIds } : { type: change.change, topicId: topicIds[0] };
}

/**
 * A proposed training the card started through the bank (or could not): with an id, the proposal is done and
 * points at it; without one its card offers to build it again, and it is not built by itself.
 */
export function settleProposal(chatId: string, messageId: string, practiceId: string | null) {
  mutate((draft) => {
    const message = draft.chats.find((candidate) => candidate.id === chatId)?.messages.find((candidate) => candidate.id === messageId);
    const request = message?.actions?.find(({ action }) => action.type === "create_practice");
    if (request?.action.type !== "create_practice") return;
    request.action.autoStart = false;
    if (!practiceId) return;
    request.action.practiceId = practiceId;
    request.state = "done";
    syncMemory(draft);
  });
}

/** "Ułóż trening" on an allowed training that couldn't be built: its card tries again. */
export function buildAllowed(chatId: string, messageId: string) {
  mutate((draft) => {
    const chat = draft.chats.find((candidate) => candidate.id === chatId);
    const action = chat?.messages.find((candidate) => candidate.id === messageId)?.actions?.find((request) => request.state === "done" && request.action.type === "create_practice")?.action;
    if (!chat || action?.type !== "create_practice" || action.practiceId) return;
    if (BANK_MODE) action.autoStart = true;
    else runAction(draft, chat, action);
  });
}

/** One line of the tutor's own in a conversation, outside the session's count (a training it could not start). */
export function tutorNote(chatId: string, text: string) {
  mutate((draft) => {
    const chat = draft.chats.find((candidate) => candidate.id === chatId);
    if (!chat) return;
    const at = new Date().toISOString();
    chat.messages.push({ id: uid("msg"), role: "assistant", text, at, local: true });
    chat.updatedAt = at;
  });
}

/** Korepetytor AI › Osobowość and Pamięć. */
export function updateAiSettings(patch: Partial<DashboardState["settings"]["ai"]>) {
  mutate((draft) => {
    draft.settings.ai = { ...draft.settings.ai, ...patch };
    if (patch.autoMemory) syncMemory(draft);
  });
}

export function finishAiIntro() {
  mutate((draft) => {
    draft.aiIntro = "done";
  });
}

/* ── Agents ──────────────────────────────────────────────────────────────── */

export function createAgent(agent: Omit<Agent, "id" | "createdAt">) {
  // The server keeps a uuid as it is, so its row and this one meet without a rename.
  const id = crypto.randomUUID();
  mutate((draft) => {
    draft.agents.unshift({ ...agent, id, createdAt: new Date().toISOString() });
  });
  return id;
}

export function updateAgent(id: string, patch: Partial<Omit<Agent, "id" | "createdAt">>) {
  mutate((draft) => {
    const agent = draft.agents.find((candidate) => candidate.id === id);
    if (agent) Object.assign(agent, patch);
  });
}

export function deleteAgent(id: string) {
  mutate((draft) => {
    draft.agents = draft.agents.filter((agent) => agent.id !== id);
    for (const routine of draft.routines) if (routine.agentId === id) routine.agentId = "tutor";
  });
}

/* ── Routines (§67–69) ───────────────────────────────────────────────────── */

export function routinesLeft(state: DashboardState) {
  return Math.max(0, PLAN_LIMITS[state.plan].routines - state.routines.filter((routine) => routine.profileId === state.activeProfileId).length);
}

/**
 * Rutyny are coming soon (round 2026-11-21, A5): /dashboard/tutor/routines is an inert preview under a
 * "Wkrótce" card, no routine runs, none can be made, and every way in that makes one is hidden.
 */
export const ROUTINES_SOON = true;

export function createRoutine(routine: Omit<Routine, "id" | "createdAt" | "runs" | "profileId">): string | null {
  if (ROUTINES_SOON || routinesLeft(getState()) <= 0) return null;
  const id = uid("routine");
  mutate((draft) => {
    draft.routines.unshift({ ...routine, id, profileId: draft.activeProfileId, createdAt: new Date().toISOString(), runs: 0 });
  });
  return id;
}

export function updateRoutine(id: string, patch: Partial<Routine>) {
  mutate((draft) => {
    const routine = draft.routines.find((candidate) => candidate.id === id);
    if (routine) Object.assign(routine, patch);
  });
}

export function deleteRoutine(id: string) {
  mutate((draft) => {
    draft.routines = draft.routines.filter((routine) => routine.id !== id);
  });
}

/**
 * How the bank's tasks are fetched for a routine's prepared session (data/source.ts `pickBankTasks`, registered
 * there while the bank is on): the task ids, or null when there is none for it.
 */
let bankPicker: ((config: PracticeConfig) => Promise<string[] | null>) | null = null;
export function setBankPicker(picker: typeof bankPicker) {
  bankPicker = picker;
}

/** A routine's session waiting for the bank's tasks: what to build, and the line its log gets. */
type RoutineRun = { config: PracticeConfig; reason: string; title: string; subject: SubjectId };

/** Builds a routine's session in the draft, on `questionIds` when the bank gave them, and logs it. */
function buildRoutineIn(draft: DashboardState, run: RoutineRun, questionIds?: string[]) {
  const id = createPracticeIn(draft, questionIds ? { ...run.config, count: questionIds.length } : run.config, "routine", { reason: run.reason, ...(questionIds ? { questionIds } : {}) });
  log(draft, { kind: "routine_run", title: run.title, href: `/dashboard/training/session/${id}`, subject: run.subject });
}

/**
 * Runs a routine in the draft. Its session is built here without the bank; with it, the session waits for the
 * bank's tasks and is returned, to be built once they arrive (`startRoutineRuns`).
 */
function runRoutineIn(draft: DashboardState, routine: Routine, at: Date): RoutineRun | null {
  const profile = draft.profiles.find((candidate) => candidate.id === routine.profileId) ?? activeProfile(draft);
  const stats = topicStatsMap(draft, profile);
  const count = Math.max(3, Math.min(Math.round(routine.minutes / 2), practiceLimit(draft)));
  routine.lastRunAt = at.toISOString();
  routine.runs++;
  let run: RoutineRun | null = null;
  if (routine.type === "study") {
    const next = recommendations(draft, profile, stats).find((item) => item.config.subject === routine.subject && item.source !== "diagnostic");
    run = { config: { title: next?.config.title ?? `${routine.minutes} minut nauki`, subject: routine.subject, topicIds: next?.config.topicIds ?? [], difficulty: draft.settings.difficulty, mode: "learning", count }, reason: `Rutyna „${routine.title}”`, title: `Trening z rutyny „${routine.title}”`, subject: routine.subject };
  } else if (routine.type === "review") {
    const weak = strengths(stats).weak.filter((entry) => TOPICS[entry.topicId]?.subject === routine.subject).slice(0, 3);
    run = { config: { title: weak.length ? "Powtórka słabych tematów" : "Powtórka", subject: routine.subject, topicIds: weak.map((entry) => entry.topicId), difficulty: draft.settings.difficulty, mode: "learning", count }, reason: `Rutyna „${routine.title}”`, title: `Rutyna „${routine.title}”: ${weak.length ? `słabe tematy — ${weak.map((entry) => TOPICS[entry.topicId]?.name).join(", ")}` : "brak słabych tematów"}`, subject: routine.subject };
  } else {
    log(draft, { kind: "routine_run", title: `Przypomnienie: ${routine.title}`, href: "/dashboard/roadmap", subject: routine.subject });
    return null;
  }
  // The plan's daily limits (lib/dashboard/limits.ts): a routine past them prepares nothing today and says so in the log.
  if (practiceRefusal(draft, { count: run.config.count })) {
    log(draft, { kind: "routine_run", title: `${run.title}: limit na dziś wykorzystany`, href: "/dashboard/training", subject: run.subject });
    return null;
  }
  if (bankPicker) return run;
  buildRoutineIn(draft, run);
  return null;
}

/** Builds the routines' sessions on the bank's tasks as they arrive; one with no task for it is logged without a session. */
function startRoutineRuns(runs: RoutineRun[]) {
  for (const run of runs) {
    void bankPicker?.(run.config).then(
      (ids) =>
        mutate((draft) => {
          if (ids?.length) buildRoutineIn(draft, run, ids);
          else log(draft, { kind: "routine_run", title: `${run.title}: brak zadań na dziś`, href: "/dashboard/training", subject: run.subject });
        }),
      () => mutate((draft) => log(draft, { kind: "routine_run", title: `${run.title}: nie udało się przygotować zadań`, href: "/dashboard/training", subject: run.subject })),
    );
  }
}

export function runRoutine(id: string) {
  if (ROUTINES_SOON) return;
  const runs: RoutineRun[] = [];
  mutate((draft) => {
    const routine = draft.routines.find((candidate) => candidate.id === id);
    const run = routine ? runRoutineIn(draft, routine, new Date()) : null;
    if (run) runs.push(run);
  });
  startRoutineRuns(runs);
}

/** The most recent time a routine was due, or null if it has never been. */
export function lastDue(routine: Routine, profile: ExamProfile | undefined, now = new Date()): Date | null {
  const [hours, minutes] = routine.time.split(":").map(Number);
  if (routine.beforeExamDays !== undefined && profile) {
    const [year, month, day] = profile.examDate.split("-").map(Number);
    const due = new Date(year, month - 1, day - routine.beforeExamDays, hours, minutes);
    return due <= now ? due : null;
  }
  for (let back = 0; back < 8; back++) {
    const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, hours, minutes);
    const weekday = ((candidate.getDay() + 6) % 7) + 1;
    if (routine.days.includes(weekday) && candidate <= now) return candidate;
  }
  return null;
}

/** The next time a routine will run. */
export function nextDue(routine: Routine, profile: ExamProfile | undefined, now = new Date()): Date | null {
  const [hours, minutes] = routine.time.split(":").map(Number);
  if (routine.beforeExamDays !== undefined && profile) {
    const [year, month, day] = profile.examDate.split("-").map(Number);
    const due = new Date(year, month - 1, day - routine.beforeExamDays, hours, minutes);
    return due > now ? due : null;
  }
  for (let ahead = 0; ahead < 8; ahead++) {
    const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, hours, minutes);
    const weekday = ((candidate.getDay() + 6) % 7) + 1;
    if (routine.days.includes(weekday) && candidate > now) return candidate;
  }
  return null;
}

/** Runs every active routine whose time has come since it last ran. Returns what ran, for a toast. */
export function runDueRoutines(): string[] {
  if (ROUTINES_SOON) return [];
  const state = getState();
  const now = new Date();
  const due = state.routines.filter((routine) => {
    if (!routine.active) return false;
    const last = lastDue(routine, state.profiles.find((profile) => profile.id === routine.profileId), now);
    if (!last) return false;
    const since = new Date(routine.lastRunAt ?? routine.createdAt);
    return last > since;
  });
  if (!due.length) return [];
  const runs: RoutineRun[] = [];
  mutate((draft) => {
    for (const routine of due) {
      const target = draft.routines.find((candidate) => candidate.id === routine.id);
      const run = target ? runRoutineIn(draft, target, now) : null;
      if (run) runs.push(run);
    }
  });
  startRoutineRuns(runs);
  return due.map((routine) => routine.title);
}

/* ── Memory (§58) ────────────────────────────────────────────────────────── */

/** `key` files a note of the student's own under one of Pamięć AI's groups ("group:weak"). */
export function addMemory(section: MemorySection, text: string, key?: string) {
  mutate((draft) => {
    draft.memory.unshift({ id: uid("mem"), section, text: text.trim(), source: "user", key, updatedAt: new Date().toISOString() });
  });
}

/** Editing an automatic item makes it the student's own: Examax stops rewriting it. */
export function updateMemory(id: string, text: string) {
  mutate((draft) => {
    const item = draft.memory.find((candidate) => candidate.id === id);
    if (!item) return;
    if (item.source === "auto" && item.key) draft.memoryDismissed.push(item.key);
    item.text = text.trim();
    item.source = "user";
    item.updatedAt = new Date().toISOString();
  });
}

export function removeMemory(id: string) {
  mutate((draft) => {
    const item: MemoryItem | undefined = draft.memory.find((candidate) => candidate.id === id);
    if (item?.key && item.source === "auto") draft.memoryDismissed.push(item.key);
    draft.memory = draft.memory.filter((candidate) => candidate.id !== id);
  });
}

/** Lets Examax write the removed automatic items again. */
export function restoreAutoMemory() {
  mutate((draft) => {
    draft.memoryDismissed = [];
    syncMemory(draft);
  });
}

export function clearMemory() {
  mutate((draft) => {
    draft.memoryDismissed = [...new Set([...draft.memoryDismissed, ...draft.memory.flatMap((item) => (item.key ? [item.key] : []))])];
    draft.memory = [];
  });
}

/* ── Settings and security ───────────────────────────────────────────────── */

export function updateSettings(patch: Partial<Settings>) {
  mutate((draft) => {
    draft.settings = { ...draft.settings, ...patch };
    syncMemory(draft);
  });
}

export function setNotification(key: NotificationKey, channel: "email" | "push", value: boolean) {
  mutate((draft) => {
    draft.settings.notifications[key] = { ...draft.settings.notifications[key], [channel]: value };
    // One truth for reminders (the sender reads notifications.reminders): the older reminders.push/email follow it.
    if (key === "reminders") draft.settings.reminders = { ...draft.settings.reminders, [channel]: value };
  });
}

export function changePassword() {
  mutate((draft) => {
    draft.security.passwordChangedAt = new Date().toISOString();
  });
}

export function addPasskey(name: string) {
  mutate((draft) => {
    draft.security.passkeys.push({ id: uid("pk"), name: name.trim() || deviceName(), createdAt: new Date().toISOString() });
  });
}

export function removePasskey(id: string) {
  mutate((draft) => {
    draft.security.passkeys = draft.security.passkeys.filter((passkey) => passkey.id !== id);
  });
}

export function setProvider(provider: "google" | "microsoft", connected: boolean) {
  mutate((draft) => {
    draft.security.providers[provider] = connected;
  });
}

export function signOutOtherSessions() {
  mutate((draft) => {
    draft.security.sessions = draft.security.sessions.filter((session) => session.current);
  });
}

/* ── The whole account ───────────────────────────────────────────────────── */

/** Deleting the account (§79) — here, wiping this browser's copy and starting over. */
export function resetAll() {
  try {
    window.localStorage.removeItem(storageKey());
  } catch {}
  hiddenSittings = { simulations: [], activity: [] };
  current = initialState();
  emit();
}

/** Replaces the state outright — the dev panel's sample history uses it. */
export function replaceState(next: DashboardState) {
  current = next;
  save();
  emit();
}

/** Re-derives the tutor's memory — after a sample history is loaded. */
export function refreshMemory() {
  mutate((draft) => syncMemory(draft));
}

/** For building a sample history (lib/dashboard/seed.ts), which writes to a draft directly. */
export { syncMemory as syncMemoryDraft, createPracticeIn as createPracticeDraft };
