"use client";

import { checkSession, reportSignedOut } from "@/lib/dashboard/session";
import { useSyncExternalStore } from "react";
import { BANK_MODE } from "@/lib/dashboard/bankMode";
import { adoptOwner, applyServer, deleteChats, dropCopyOf, dropUnownedCopy, getState, onCommit, releaseOwner, removeExamProfile, setPlan, takeServerSessions, titleFrom } from "@/lib/dashboard/store";
import { planChanged, refreshSimulationUsage } from "@/lib/dashboard/data/simulationUsage";
import { sessionTaskOf, startProgress } from "@/lib/dashboard/progress";
import type { MeAnswers, MeOp, MeResult, MeSnapshot } from "@/lib/dashboard/data/me";
import type { Agent, DashboardState, ExamProfile, MemoryItem, PlanTier, PracticeTemplate, Settings, TopicPrefs } from "@/lib/dashboard/types";
import { RETIRED_NOTIFICATION_KEYS } from "@/lib/notify/categories";
import { connectionDown, onReconnect, reportNetworkFailure } from "@/lib/dashboard/connection";
import { holdAnswers } from "@/lib/dashboard/answers";
import { quietFetch } from "@/lib/dashboard/data/quietFetch";
import { ensureStripeSync } from "@/lib/dashboard/stripeSync";

/*
 * The store as a cache of the student's rows on the server (E2, round 2026-11-21b; DATA-CONTRACT §9.1).
 *
 *   Load    once when the dashboard opens: GET /api/dashboard/me, one snapshot. The browser switches to that student's
 *           own copy (keyed by their id) and every synced slice takes the server's values: the server wins.
 *   Write   every change the student makes (store.ts `onCommit`) is turned into operations per slice, kept in the
 *           outbox (this browser, per account) and sent at once (batched, ≤ 50 ops and under 16 KB a request). A
 *           refused write reloads the snapshot, so the store shows the server's value again. Offline (E8,
 *           lib/dashboard/connection.ts) the outbox waits; back online it is sent in order, a setting the server
 *           changed after the offline edit giving way, and the snapshot is read again.
 *
 * Development only, while the per-user tables live on examax-dev (BANK_MODE). Without the dev backend (no dev student,
 * the route answers 503) the store stays the browser's own copy, as before. Playwright turns it off per test
 * (tests/fixtures.ts) unless a test is about it, so tests never write to examax-dev by accident.
 */

const OFF_KEY = "examax:dashboard:sync";
/** Before E8: settings changed offline, one patch per account. Read once into the outbox, then removed. */
const LEGACY_PENDING_KEY = "examax:dashboard:pending-settings";
const OUTBOX_KEY = "examax:dashboard:outbox";
const OUTBOX_MAX_OPS = 500;
const OUTBOX_MAX_CHARS = 256 * 1024;
const MAX_BATCH_OPS = 50;
const MAX_BATCH_CHARS = 14_000;

/* ── Slices ──────────────────────────────────────────────────────────────── */

type SliceName = "plan" | "settings" | "profile" | "selfMark" | "sessionMeta" | "onboarding" | "templates" | "agents" | "memory" | "sittings" | "chats";

type Slice = {
  name: SliceName;
  /** The server's values into the store. */
  apply(draft: DashboardState, snapshot: MeSnapshot): void;
  /** The operations that bring the server in line with a change. */
  diff(before: DashboardState, after: DashboardState): MeOp[];
};

/** 1. Settings: user_settings, one column each (with the tour, prompts, discovery source, status and dismissed memory). */
function settingsColumns(state: DashboardState): Record<string, unknown> {
  const s = state.settings;
  return {
    appearance: s.appearance,
    text_size: s.textSize ?? "standard",
    reduce_motion: !!s.reduceMotion,
    hint_level: s.hintLevel,
    explanation_style: s.explanationStyle,
    difficulty: s.difficulty,
    practice_length: s.length,
    daily_goal_minutes: s.dailyGoal ?? null,
    reminders_push: s.reminders.push,
    reminders_email: s.reminders.email,
    reminders_time: s.reminders.time,
    reminders_days: s.reminders.days,
    notifications: s.notifications,
    ai_tone: s.ai.tone,
    ai_proactive: s.ai.proactive,
    ai_use_memory: s.ai.useMemory,
    ai_auto_memory: s.ai.autoMemory,
    ai_history_access: s.ai.historyAccess,
    ai_permissions: s.ai.permissions,
    tour_state: state.tour,
    passkey_prompt_state: state.passkeyPrompt,
    ai_intro_state: state.aiIntro,
    discovery_source: state.profile.source,
    learner_status: state.profile.status ?? null,
    memory_dismissed: state.memoryDismissed,
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const settingsSlice: Slice = {
  name: "settings",
  apply(draft, { settings: row }) {
    if (!row) return;
    const r = row as Record<string, never>;
    // The retired switches (E9b) are left out, so the next write sends the JSON without them.
    const notifications = Object.fromEntries(Object.entries(r.notifications ?? {}).filter(([key]) => !RETIRED_NOTIFICATION_KEYS.includes(key))) as Settings["notifications"];
    draft.settings = {
      ...draft.settings,
      appearance: r.appearance,
      textSize: r.text_size,
      reduceMotion: r.reduce_motion,
      hintLevel: r.hint_level,
      explanationStyle: r.explanation_style,
      difficulty: r.difficulty,
      length: r.practice_length,
      dailyGoal: r.daily_goal_minutes,
      reminders: { push: r.reminders_push, email: r.reminders_email, time: String(r.reminders_time).slice(0, 5), days: r.reminders_days },
      // A key the server has never been sent keeps the app's default.
      notifications: { ...draft.settings.notifications, ...notifications },
      ai: { tone: r.ai_tone, proactive: r.ai_proactive, useMemory: r.ai_use_memory, autoMemory: r.ai_auto_memory, historyAccess: r.ai_history_access ?? "ask", permissions: r.ai_permissions ?? {} },
    };
    draft.tour = r.tour_state;
    draft.passkeyPrompt = r.passkey_prompt_state;
    draft.aiIntro = r.ai_intro_state;
    draft.profile = { ...draft.profile, source: r.discovery_source, ...(r.learner_status ? { status: r.learner_status } : {}) };
    draft.memoryDismissed = r.memory_dismissed ?? [];
  },
  diff(before, after) {
    const was = settingsColumns(before);
    const now = settingsColumns(after);
    const patch = Object.fromEntries(Object.entries(now).filter(([key, value]) => !same(value, was[key])));
    return Object.keys(patch).length ? [{ op: "settings", patch }] : [];
  },
};

/** 2. Profile and onboarding (profiles), exam profiles (exam_profiles, with the extended subject) and roadmap edits (user_topic_prefs). */

function prefsOps(profileId: string, was: Record<string, TopicPrefs> | undefined, now: Record<string, TopicPrefs> | undefined): MeOp[] {
  if (was && Object.keys(was).length && (!now || !Object.keys(now).length)) return [{ op: "prefs", profileId, topicKeys: [], change: "reset" }];
  const before = was ?? {};
  const after = now ?? {};
  const by: Record<string, string[]> = {};
  const add = (change: string, topic: string) => (by[change] ??= []).push(topic);
  let reordered = false;
  for (const topic of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const b = before[topic] ?? {};
    const a = after[topic] ?? {};
    if (!!a.familiar !== !!b.familiar) add(a.familiar ? "familiar" : "unfamiliar", topic);
    if (a.lessonDone && !b.lessonDone) add("lesson_done", topic);
    if (a.added && !b.added) add("add", topic);
    else if (!!a.removed !== !!b.removed) add(a.removed ? "remove" : "restore", topic);
    if ((a.priority ?? null) !== (b.priority ?? null)) reordered = true;
  }
  const ops: MeOp[] = Object.entries(by).flatMap(([change, topics]) =>
    Array.from({ length: Math.ceil(topics.length / 100) }, (_, index) => ({ op: "prefs" as const, profileId, topicKeys: topics.slice(index * 100, index * 100 + 100), change: change as Extract<MeOp, { op: "prefs" }>["change"] })),
  );
  // A new order: every ordered topic again, by its place (the server numbers them from 0 in that order, chapter by chapter as here).
  if (reordered) {
    const ordered = Object.entries(after).filter(([, prefs]) => prefs.priority != null).sort(([, x], [, y]) => (x.priority ?? 0) - (y.priority ?? 0)).map(([topic]) => topic).slice(0, 100);
    if (ordered.length) ops.push({ op: "prefs", profileId, topicKeys: ordered, change: "prioritize" });
  }
  return ops;
}

const profileFields = (profile: ExamProfile) => JSON.stringify([profile.exam, profile.level, profile.extendedSubject, profile.subjects, profile.examDate, profile.pace, profile.confidence]);

const profileSlice: Slice = {
  name: "profile",
  apply(draft, snapshot) {
    draft.profile = { ...draft.profile, firstName: snapshot.profile.firstName, lastName: snapshot.profile.lastName ?? draft.profile.lastName, avatar: snapshot.profile.avatar, ...(snapshot.profile.email ? { email: snapshot.profile.email } : {}) };
    draft.onboarding = snapshot.profile.onboarding;
    // A student the server has no exam profile for yet (before the onboarding) keeps the one this browser starts with.
    if (!snapshot.examProfiles.length) return;
    draft.profiles = snapshot.examProfiles;
    const active = snapshot.profile.activeExamProfileId;
    draft.activeProfileId = active && snapshot.examProfiles.some((profile) => profile.id === active) ? active : snapshot.examProfiles[0].id;
    const prefs: DashboardState["topicPrefs"] = {};
    for (const row of snapshot.prefs) {
      const own: TopicPrefs = {};
      if (row.familiar) own.familiar = true;
      if (row.lessonDone) own.lessonDone = true;
      if (row.removed) own.removed = true;
      if (row.added) own.added = true;
      if (row.priority != null) own.priority = row.priority;
      (prefs[row.profileId] ??= {})[row.topicKey] = own;
    }
    draft.topicPrefs = prefs;
    // Finished diagnostics (5b): the server's, added to this browser's own (one finished before its session synced stays).
    for (const row of snapshot.diagnostics ?? []) {
      const done = (draft.diagnosticsDone[row.profileId] ??= []);
      if (!done.includes(row.subject)) done.push(row.subject);
    }
  },
  diff(before, after) {
    const puts: MeOp[] = [];
    const deletes: MeOp[] = [];
    const prefs: MeOp[] = [];
    const was = new Map(before.profiles.map((profile) => [profile.id, profile]));
    const now = new Map(after.profiles.map((profile) => [profile.id, profile]));
    // Before the onboarding ends the browser's starting profile is only a draft: it goes up with the onboarding's own save
    // (`marking`), at the finish or before a payment.
    const onboarded = after.onboarding !== "pending" || marking;
    for (const profile of after.profiles) {
      const old = was.get(profile.id);
      if (onboarded && (!old || profileFields(old) !== profileFields(profile) || before.onboarding === "pending")) puts.push({ op: "examProfile.put", profile });
    }
    for (const id of was.keys()) if (!now.has(id)) deletes.push({ op: "examProfile.delete", id });
    if (onboarded) for (const profile of after.profiles) prefs.push(...prefsOps(profile.id, before.onboarding === "pending" ? undefined : before.topicPrefs[profile.id], after.topicPrefs[profile.id]));

    const profile: Extract<MeOp, { op: "profile" }> = { op: "profile" };
    if (after.profile.firstName !== before.profile.firstName) profile.firstName = after.profile.firstName.slice(0, 40);
    // The surname (optional, E9b): an emptied field is sent as "", which the server stores as null.
    if (after.profile.lastName !== before.profile.lastName) profile.lastName = after.profile.lastName.trim().slice(0, 60);
    if (after.onboarding !== before.onboarding) profile.onboarding = after.onboarding;
    if (onboarded && (after.activeProfileId !== before.activeProfileId || before.onboarding === "pending")) profile.activeProfileId = after.activeProfileId;
    // The exam profiles first (the active one must exist), then the student's row, the roadmap edits, and deletions last.
    return [...puts, ...(Object.keys(profile).length > 1 ? [profile] : []), ...prefs, ...deletes];
  },
};

/**
 * 0. The plan (user_plans): the server's, always, so the limits the browser shows are the ones the bank enforces. Only
 * the dev panel's plan switch writes it (`setServerPlan`), never a diff, so it is sent once.
 */
const planSlice: Slice = {
  name: "plan",
  apply(draft, snapshot) {
    // The one writer of the plan (E5): the server's, or nothing; an empty read keeps the last known one.
    if (snapshot.plan) {
      draft.plan = snapshot.plan;
      draft.planKnown = true;
    }
    // Korepetytor AI's numbers come with the plan (SCHEMA.md §4c); a failed read keeps what the browser had.
    if (snapshot.ai) {
      draft.ai = snapshot.ai;
      takeServerSessions(draft, snapshot.ai.sessionsToday);
    }
  },
  diff: () => [],
};

/** Subskrypcja's month share, read again: the same read as the plan's (followServerPlan). */
export const refreshAiUsage = () => followServerPlan();

/**
 * 4. Self-marks (self_mark): a bank task's open answer the student has just marked against CKE's criteria, in a
 * practice or a simulation's report. Sent each time the points change: the student's last mark wins (self_mark, 23 Dec
 * 2026). A pick taken back isn't sent: the server has no "unmarked", so the last whole mark stands there.
 */
const selfMarkSlice: Slice = {
  name: "selfMark",
  apply: () => {},
  diff(before, after) {
    const ops: MeOp[] = [];
    const owners = (state: DashboardState) => [...state.practices, ...state.simulations];
    const was = new Map(owners(before).map((owner) => [owner.id, owner.answers] as const));
    for (const owner of owners(after)) {
      for (const [questionId, answer] of Object.entries(owner.answers)) {
        const old = was.get(owner.id)?.[questionId];
        if (!answer.self || (old?.self && old.points === answer.points)) continue;
        // This session's own row, or none: another's would mark the wrong attempt.
        const sessionTaskId = sessionTaskOf(owner, questionId);
        if (sessionTaskId) ops.push({ op: "selfMark", sessionTaskId, points: answer.points });
      }
    }
    return ops;
  },
};

/**
 * A bank practice's own name and why it was started (H1 item 4): sent once, when it appears here with its bank session,
 * so another browser restores it under the same title (training_sessions.title/origin/reason/template_id). Restored
 * practices come in through applyServer and are never sent back.
 */
const sessionMetaSlice: Slice = {
  name: "sessionMeta",
  apply: () => {},
  diff(before, after) {
    const known = new Set(before.practices.map((practice) => practice.id));
    return after.practices.flatMap((practice): MeOp[] => {
      if (known.has(practice.id) || !practice.bankSessionId || !UUID.test(practice.bankSessionId)) return [];
      const template = practice.templateId && UUID.test(practice.templateId) && after.templates.some((own) => own.id === practice.templateId && own.syncedAt) ? practice.templateId : null;
      return [{ op: "session.meta", sessionId: practice.bankSessionId, patch: { title: practice.title.slice(0, 80) || null, origin: practice.origin, reason: practice.reason?.slice(0, 200) ?? null, template_id: template } }];
    });
  },
};

/**
 * 5. Saved trainings (practice_templates, S1). Ids meet through `serverId` (rekeyIds). Read from the server, the newer
 * copy of each wins (its `updatedAt`); one only the server has comes here; one only this browser has stays if the server
 * never had it (it is sent once, `uploadLocalTemplates`) and goes if it had (removed on another device).
 */

/** What the server takes for a saved training: its own fields, never this browser's bookkeeping. */
function templateWire(template: PracticeTemplate): PracticeTemplate {
  const { updatedAt: _updated, syncedAt: _synced, shareCode: _share, planned: _planned, ...wire } = template;
  void _updated;
  void _synced;
  void _share;
  void _planned;
  return { ...wire, title: wire.title.slice(0, 80) || "Trening", ...(wire.kinds?.length ? { kinds: [...new Set(wire.kinds)] } : { kinds: undefined }) };
}

/** "Zaplanuj" goes on its own: a time the server refuses never takes the training or a rename with it. */
const planOp = ({ id, planned }: PracticeTemplate): MeOp => ({ op: "template.plan", id, planned: planned ?? null });

const templatesSlice: Slice = {
  name: "templates",
  apply(draft, snapshot) {
    const server = new Map(snapshot.templates.map((template) => [template.id, template]));
    const local = new Map(draft.templates.map((template) => [template.id, template]));
    const merged: PracticeTemplate[] = [];
    // The plan is the server's unless a change of it made here still waits, whichever copy of the training is newer.
    const planning = new Set(outbox.flatMap(({ op }) => (op.op === "template.plan" ? [op.id] : [])));
    for (const [id, theirs] of server) {
      const mine = local.get(id);
      const planned = (mine && planning.has(id) ? mine : theirs).planned ?? null;
      const at = theirs.updatedAt ?? theirs.createdAt;
      // A change made here after the server's (still in the outbox) stays; otherwise the server's copy.
      if (mine && Date.parse(mine.updatedAt ?? "") > Date.parse(at)) merged.push({ ...mine, planned, syncedAt: at });
      else merged.push({ ...theirs, planned, updatedAt: at, syncedAt: at });
    }
    for (const [id, mine] of local) if (!server.has(id) && !mine.syncedAt) merged.push(mine);
    draft.templates = merged.sort((x, y) => Date.parse(y.createdAt) - Date.parse(x.createdAt));
  },
  diff(before, after) {
    const was = new Map(before.templates.map((template) => [template.id, template]));
    const now = new Set(after.templates.map((template) => template.id));
    const ops: MeOp[] = [];
    for (const template of after.templates) {
      const old = was.get(template.id);
      if (!old || JSON.stringify(templateWire(old)) !== JSON.stringify(templateWire(template))) ops.push({ op: "template.put", template: templateWire(template) });
      if (!same(old?.planned ?? null, template.planned ?? null)) ops.push(planOp(template));
    }
    for (const id of was.keys()) if (!now.has(id)) ops.push({ op: "template.delete", id });
    return ops;
  },
};

/**
 * The student's own tutors (tutor_agents): the tutor answers with their purpose, voice and permissions only once the
 * server has them. Read from the server its copy wins, except where a change made here still waits; one only this browser
 * has stays if the server never had it (sent once, `uploadLocalAgents`) and goes if it had (removed on another device).
 */
function agentWire(agent: Agent): Agent {
  const { syncedAt: _synced, tone, color, ...wire } = agent;
  void _synced;
  // The columns' own bounds (SCHEMA.md), so a long description is cut rather than refused.
  return { ...wire, name: wire.name.trim().slice(0, 40) || "Korepetytor", face: wire.face.slice(0, 24), purpose: wire.purpose.slice(0, 500), permissions: [...new Set(wire.permissions)], ...(tone ? { tone } : {}), ...(color && /^#[0-9a-f]{6}$/i.test(color) ? { color } : {}) };
}

const agentsSlice: Slice = {
  name: "agents",
  apply(draft, snapshot) {
    const changed = new Set(outbox.flatMap(({ op }) => (op.op === "agent.create" || op.op === "agent.update" ? [op.agent.id] : [])));
    const removed = new Set(outbox.flatMap(({ op }) => (op.op === "agent.delete" ? [op.id] : [])));
    const local = new Map(draft.agents.map((agent) => [agent.id, agent]));
    const server = new Set(snapshot.agents.map((agent) => agent.id));
    const merged = snapshot.agents.filter((agent) => !removed.has(agent.id)).map((theirs) => ({ ...((changed.has(theirs.id) && local.get(theirs.id)) || theirs), syncedAt: theirs.createdAt }));
    for (const mine of draft.agents) if (!server.has(mine.id) && !mine.syncedAt) merged.push(mine as Agent & { syncedAt: string });
    draft.agents = merged.sort((x, y) => Date.parse(y.createdAt) - Date.parse(x.createdAt));
    const ids = new Set(draft.agents.map((agent) => agent.id));
    for (const routine of draft.routines) if (!ids.has(routine.agentId)) routine.agentId = "tutor";
  },
  diff(before, after) {
    const was = new Map(before.agents.map((agent) => [agent.id, agent]));
    const now = new Set(after.agents.map((agent) => agent.id));
    const ops: MeOp[] = [];
    for (const agent of after.agents) {
      const old = was.get(agent.id);
      if (!old) ops.push({ op: "agent.create", agent: agentWire(agent) });
      else if (!same(agentWire(old), agentWire(agent))) ops.push({ op: "agent.update", agent: agentWire(agent) });
    }
    for (const id of was.keys()) if (!now.has(id)) ops.push({ op: "agent.delete", id });
    return ops;
  },
};

/**
 * 6. The tutor's memory (tutor_memory, E6). Pamięć AI is a Max feature (AI-AGENT.md §7: Free 0, Pro 0, Max 200 items,
 * put_memory refuses past the cap), so only Max sends anything. The student's own items and Examax's automatic ones
 * (one per key) go up as `memory.put`, a removed one as `memory.delete`; the tutor's own notes (save_memory) come down
 * with the rest. Ids meet through `serverId` (rekeyIds). Read from the server: its items win; one only this browser has
 * stays if the server never had it (sent once on Max, `uploadLocalMemory`) and goes if it had (deleted elsewhere).
 */
const memoryWire = (item: MemoryItem) => JSON.stringify([item.section, item.text, item.source, item.key ?? null]);

const memoryOp = (item: MemoryItem): MeOp => ({ op: "memory.put", item: { id: item.id, section: item.section, text: item.text.slice(0, 280), source: item.source, ...(item.source === "auto" && item.key ? { key: item.key.slice(0, 120) } : {}) }, profileId: null });

const memorySlice: Slice = {
  name: "memory",
  apply(draft, snapshot) {
    const server = new Map(snapshot.memory.map((item) => [item.id, item]));
    const keys = new Set(snapshot.memory.flatMap((item) => (item.source === "auto" && item.key ? [item.key] : [])));
    const merged: MemoryItem[] = snapshot.memory.map((item) => ({ ...item, syncedAt: item.updatedAt }));
    for (const mine of draft.memory) {
      if (server.has(mine.id) || mine.syncedAt) continue;
      // An automatic item the server keeps under another device's id is the same note.
      if (mine.source === "auto" && mine.key && keys.has(mine.key)) continue;
      merged.push(mine);
    }
    draft.memory = merged.sort((x, y) => Date.parse(y.updatedAt) - Date.parse(x.updatedAt));
  },
  diff(before, after) {
    if (after.plan !== "max") return [];
    const was = new Map(before.memory.map((item) => [item.id, item]));
    const now = new Set(after.memory.map((item) => item.id));
    const ops: MeOp[] = [];
    for (const item of after.memory) {
      const old = was.get(item.id);
      // Becoming Max: what this browser kept on its own goes up too.
      if (!old || memoryWire(old) !== memoryWire(item) || (before.plan !== "max" && !item.syncedAt)) ops.push(memoryOp(item));
    }
    for (const [id, item] of was) if (!now.has(id) && (item.syncedAt || before.plan === "max")) ops.push({ op: "memory.delete", id });
    return ops;
  },
};

/**
 * A sitting's flags (session_tasks.flagged) and notes (simulation_notes): one change each, as the student makes it. Pen
 * marks stay in this browser: a well-marked sheet is past what a task's row holds (DATA-CONTRACT.md).
 */
const sittingsSlice: Slice = {
  name: "sittings",
  apply: () => {},
  diff(before, after) {
    const ops: MeOp[] = [];
    const was = new Map(before.simulations.map((attempt) => [attempt.id, attempt]));
    for (const attempt of after.simulations) {
      const old = was.get(attempt.id);
      // Just opened, or taken up from the server: what it holds came from there.
      if (!old || !attempt.bankSessionId || old.bankSessionId !== attempt.bankSessionId) continue;
      for (const questionId of new Set([...old.flagged, ...attempt.flagged])) {
        const flagged = attempt.flagged.includes(questionId);
        const sessionTaskId = flagged !== old.flagged.includes(questionId) ? sessionTaskOf(attempt, questionId) : null;
        if (sessionTaskId) ops.push({ op: "task.patch", sessionTaskId, patch: { flagged } });
      }
      const had = new Set((old.notes ?? []).map((note) => note.id));
      const has = new Set((attempt.notes ?? []).map((note) => note.id));
      for (const note of attempt.notes ?? []) {
        const sessionTaskId = had.has(note.id) ? null : sessionTaskOf(attempt, note.questionId);
        if (sessionTaskId) ops.push({ op: "note.add", sessionTaskId, note: { ...note, text: note.text.slice(0, 2000) } });
      }
      for (const id of had) if (!has.has(id)) ops.push({ op: "note.delete", id });
    }
    return ops;
  },
};

/**
 * 7. Conversations (ai_chats, ai_messages; CHATS part 2). The server writes them and every message in them; what goes up
 * from here is the student's name for one, and their rating or report of a reply, each by its server id. They come down
 * page by page (lib/dashboard/chats.ts), not with the snapshot. Deleting is outside the outbox (`removeChat`).
 */
const chatsSlice: Slice = {
  name: "chats",
  apply: () => {},
  diff(before, after) {
    const ops: MeOp[] = [];
    const was = new Map(before.chats.map((chat) => [chat.id, chat]));
    for (const chat of after.chats) {
      const old = was.get(chat.id);
      if (!chat.remoteId || !old) continue;
      // Just opened: the server has named it from its first message; any other name is the student's, or the task's.
      const named = old.remoteId ? old.title : titleFrom(chat.messages.find((message) => message.role === "user" && !message.local && !message.refused)?.text ?? "");
      if (chat.title !== named && chat.title.trim()) ops.push({ op: "chat.rename", id: chat.remoteId, title: chat.title.trim().slice(0, 120) });
      const messages = new Map(old.messages.map((message) => [message.id, message]));
      for (const message of chat.messages) {
        const earlier = messages.get(message.id);
        if (!message.serverId || !earlier) continue;
        const patch = { ...(message.feedback !== earlier.feedback ? { feedback: message.feedback ?? null } : {}), ...(message.reported !== earlier.reported ? { reported: message.reported?.slice(0, 500) ?? null } : {}) };
        if (Object.keys(patch).length) ops.push({ op: "message.update", messageId: message.serverId, ...patch });
      }
    }
    return ops;
  },
};

/** A new name that hasn't reached the server yet: newer than the one its list gives. */
export const renameWaiting = (serverId: string) => outbox.some((entry) => entry.op.op === "chat.rename" && entry.op.id === serverId);

const SLICES: Slice[] = [planSlice, settingsSlice, profileSlice, selfMarkSlice, sessionMetaSlice, templatesSlice, agentsSlice, memorySlice, sittingsSlice, chatsSlice];

/** Ids the server refused on this visit (a plan's cap, most likely): not sent again on their own, or each refusal's read would send them once more. */
const refusedIds = new Set<string>();

/** The student's own things an op creates, by the id it carries. */
const madeBy = (op: MeOp) => (op.op === "template.put" ? op.template.id : op.op === "agent.create" ? op.agent.id : op.op === "memory.put" ? op.item.id : null);

/**
 * What the server has just answered: a saved training, a tutor or a note it took is marked as the server's (`syncedAt`),
 * so once it is gone there (removed on another device) it goes here too, instead of being sent back up.
 */
async function noteStored(entries: Entry[], accepted: (index: number) => boolean) {
  const stored = new Map<string, string>();
  for (const [index, entry] of entries.entries()) {
    const id = madeBy(entry.op);
    if (!id || !userId) continue;
    // Its id here may have become the server's own meanwhile (rekeyIds).
    for (const known of [id, await serverId(userId, id)]) {
      if (accepted(index)) stored.set(known, entry.at);
      else refusedIds.add(known);
    }
  }
  if (!stored.size) return;
  applyServer((draft) => {
    for (const item of [...draft.templates, ...draft.agents, ...draft.memory]) if (stored.has(item.id)) item.syncedAt = stored.get(item.id);
  });
}

/** The student's own tutors the server has never had: sent once each. */
function uploadLocalAgents() {
  const waiting = new Set(outbox.flatMap((entry) => (entry.op.op === "agent.create" ? [entry.op.agent.id] : [])));
  const fresh = getState().agents.filter((agent) => !agent.syncedAt && !waiting.has(agent.id) && !refusedIds.has(agent.id));
  // The oldest first: past the plan's number the newest ones are refused.
  if (fresh.length) send(fresh.reverse().map((agent) => ({ op: { op: "agent.create", agent: agentWire(agent) }, slice: "agents", at: agent.createdAt })));
}

/** Memory items the server has never had (made before Max, or before the sync was on): sent once each on Max. */
function uploadLocalMemory() {
  const state = getState();
  if (state.plan !== "max") return;
  const waiting = new Set(outbox.flatMap((entry) => (entry.op.op === "memory.put" ? [entry.op.item.id] : [])));
  const fresh = state.memory.filter((item) => !item.syncedAt && !waiting.has(item.id) && !refusedIds.has(item.id));
  if (fresh.length) send(fresh.map((item) => ({ op: memoryOp(item), slice: "memory", at: item.updatedAt })));
}

/** Saved trainings the server has never had (made before S1, or before the sync was on): sent once each, unless already waiting. */
function uploadLocalTemplates() {
  const waiting = new Set(outbox.flatMap((entry) => (entry.op.op === "template.put" ? [entry.op.template.id] : [])));
  const fresh = getState().templates.filter((template) => !template.syncedAt && !waiting.has(template.id) && !refusedIds.has(template.id));
  if (fresh.length)
    send(
      fresh.flatMap((template) => {
        const ops: MeOp[] = [{ op: "template.put", template: templateWire(template) }, ...(template.planned ? [planOp(template)] : [])];
        return ops.map((op) => ({ op, slice: "templates" as const, at: template.updatedAt ?? template.createdAt }));
      }),
    );
}

/* ── Ids ─────────────────────────────────────────────────────────────────── */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The server's id for one of the app's (me.server.ts `serverId`): a uuid as it is; any other id, the same name-based uuid. */
async function serverId(user: string, local: string) {
  if (UUID.test(local)) return local.toLowerCase();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(`examax:${user}:${local}`)));
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${((parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80).toString(16)}${hex.slice(18, 20)}-${hex.slice(20, 32)}`;
}

/** The browser's exam profile, saved training, tutor and note ids as the server keeps them, everywhere they're referred to, so the server's rows and the browser's records meet. */
async function rekeyIds(user: string) {
  const state = getState();
  const local = [...state.profiles.map((profile) => profile.id), ...state.templates.map((template) => template.id), ...state.agents.map((agent) => agent.id), ...state.memory.map((item) => item.id)].filter((id) => !UUID.test(id));
  if (!local.length) return;
  const ids = new Map(await Promise.all(local.map(async (id) => [id, await serverId(user, id)] as const)));
  const to = (id: string) => ids.get(id) ?? id;
  applyServer((draft) => {
    for (const profile of draft.profiles) profile.id = to(profile.id);
    draft.activeProfileId = to(draft.activeProfileId);
    for (const list of [draft.practices, draft.simulations, draft.templates, draft.routines, draft.chats, draft.activity] as Array<Array<{ profileId?: string }>>) {
      for (const item of list) if (item.profileId) item.profileId = to(item.profileId);
    }
    draft.topicPrefs = Object.fromEntries(Object.entries(draft.topicPrefs).map(([id, prefs]) => [to(id), prefs]));
    for (const template of draft.templates) template.id = to(template.id);
    for (const item of draft.memory) item.id = to(item.id);
    for (const agent of draft.agents) agent.id = to(agent.id);
    for (const item of [...draft.chats, ...draft.routines]) item.agentId = to(item.agentId);
    for (const practice of draft.practices) if (practice.templateId) practice.templateId = to(practice.templateId);
  });
}

/* ── The photo ───────────────────────────────────────────────────────────── */

/** Who waits for the next photo write's answer (Settings' own pending state and toast). */
let avatarWaiters: Array<(saved: boolean | null) => void> = [];

/**
 * The answer to the photo change about to be made: true once the server stored it, false when it was refused or
 * didn't arrive, null when there's no server copy here (the local preview), where the browser's copy is the result.
 * Call it just before the change.
 */
export function nextAvatarResult(): Promise<boolean | null> {
  if (status !== "server") return Promise.resolve(null);
  return new Promise((resolve) => avatarWaiters.push(resolve));
}

const settleAvatar = (saved: boolean) => {
  const waiting = avatarWaiters;
  avatarWaiters = [];
  for (const resolve of waiting) resolve(saved);
};

/** The last new photo sent, and whether the server stored it. */
let sentPhoto: { photo: string; saved: Promise<boolean> } | null = null;

function syncAvatar(before: DashboardState, after: DashboardState) {
  const photo = after.profile.avatar;
  if (photo === before.profile.avatar) return;
  const saved = sendAvatar(photo);
  if (photo?.startsWith("data:")) sentPhoto = { photo, saved };
}

/** True once the server has this photo, just handed to the store: the one on its way is waited for, a failed one sent again. */
export async function avatarSaved(photo: string, timeoutMs: number): Promise<boolean> {
  // Without a server copy (the local preview) this browser's copy is the save.
  if (status !== "server") return true;
  if (sentPhoto?.photo !== photo) sentPhoto = { photo, saved: sendAvatar(photo) };
  const sent = sentPhoto;
  const saved = await Promise.race([sent.saved, new Promise<boolean>((resolve) => setTimeout(() => resolve(false), timeoutMs))]);
  // Answered and refused: the next try sends it again. Still on its way: the next try waits for this one.
  if (!saved) void sent.saved.then((stored) => !stored && sentPhoto === sent && (sentPhoto = null));
  return saved;
}

/** A new photo (a data URL from Settings › Ogólne) goes to its own route as bytes; removing it deletes it there. True once stored. */
async function sendAvatar(photo: string | null): Promise<boolean> {
  let saved = false;
  try {
    let response: Response;
    if (photo === null) response = await fetch("/api/dashboard/me/avatar", { method: "DELETE" });
    else if (photo.startsWith("data:")) {
      // Decoded here: the CSP's connect-src doesn't allow fetching a data: URL. The server checks the bytes themselves.
      const [head, data = ""] = photo.split(",", 2);
      const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
      const type = /^data:([^;]+)/.exec(head)?.[1] ?? "application/octet-stream";
      response = await fetch("/api/dashboard/me/avatar", { method: "POST", headers: { "content-type": type }, body: bytes });
    } else {
      settleAvatar(true);
      return true;
    }
    if (!response.ok) throw new Error(String(response.status));
    saved = true;
  } catch {
    // Refused (too large, not an image) or offline: the server's photo comes back.
  }
  await reload();
  settleAvatar(saved);
  return saved;
}

/* ── State ───────────────────────────────────────────────────────────────── */

/** off: no server copy (not development, turned off, or no dev backend); local: the server didn't answer, the browser's copy is shown. */
type Status = "off" | "loading" | "server" | "local";
let status: Status | null = null;
const listeners = new Set<() => void>();
const setStatus = (next: Status) => {
  status = next;
  for (const listener of listeners) listener();
};

/** "loading" until the first snapshot is in (or the dev backend said no); a view that must not act on the browser's copy alone waits for it. */
export function useSyncStatus() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (status ??= enabled() ? "loading" : "off"),
    () => "off" as Status,
  );
}

const enabled = () => {
  if (!BANK_MODE) return false;
  try {
    return window.localStorage.getItem(OFF_KEY) !== "off";
  } catch {
    return true;
  }
};

/* ── Load ────────────────────────────────────────────────────────────────── */

let userId: string | null = null;

/** How long the dashboard waits for the first snapshot before it shows the browser's copy. */
const LOAD_TIMEOUT_MS = 8000;

/** The snapshot; "absent" when the dev backend isn't set up here (503), null when it didn't answer in time. */
async function fetchSnapshot(): Promise<MeSnapshot | "absent" | null> {
  const read = await readSnapshot(LOAD_TIMEOUT_MS);
  return read === "hiccup" ? null : read;
}

/** The first load's tries: the pause before each, and how long it may take. About 20 s together when nothing answers. */
const FIRST_TRIES = [
  { pause: 0, timeout: LOAD_TIMEOUT_MS },
  { pause: 700, timeout: 5500 },
  { pause: 2000, timeout: 3800 },
];

/**
 * The snapshot an arrival waits for (24 Dec 2026): a lost connection, a timeout or a server error is tried again quietly,
 * the arrival screen still up, before the account counts as not loaded. Offline there is nothing to wait for.
 */
async function firstSnapshot(): Promise<MeSnapshot | "absent" | null> {
  for (const { pause, timeout } of FIRST_TRIES) {
    if (pause) await new Promise((resolve) => setTimeout(resolve, pause));
    const read = await readSnapshot(timeout);
    if (read !== "hiccup") return read;
    if (!navigator.onLine) return null;
  }
  return null;
}

/** One read: null when the server refused it (no use asking again), "hiccup" when it failed on the way or on the server. */
async function readSnapshot(timeoutMs: number): Promise<MeSnapshot | "absent" | "hiccup" | null> {
  try {
    // Only the slices below (`?parts=core`): past sessions and conversations come after it (history.ts, chats.ts).
    const response = await quietFetch("/api/dashboard/me?parts=core", () => ({ cache: "no-store", signal: AbortSignal.timeout(timeoutMs) }));
    // In production a 503 is only a server that is down for a moment: never a reason to work without the student's rows.
    if (response.status === 503 && process.env.NODE_ENV !== "production") return "absent";
    if (response.status >= 500) return "hiccup";
    if (response.status === 401 || response.status === 404) {
      // Signed out (an empty 404) or deleted under this tab (E4): the session route confirms, then the tab leaves; the copy here stays as it was.
      if (response.status === 404) {
        checkSession();
        return null;
      }
      reportSignedOut(((await response.json().catch(() => null)) as { message?: string } | null)?.message);
      return null;
    }
    return response.ok ? ((await response.json()) as MeSnapshot) : null;
  } catch {
    return "hiccup";
  }
}

type AnswersFetch = { readAt: string; userId: string; answers: MeAnswers };

/**
 * Every answer the student has given, for the numbers (`?parts=answers`, lib/dashboard/answers.ts): once a page load,
 * beside the core. Null when it didn't come (`readAnswers` asks again); "stop" when the session is over.
 */
async function fetchAnswers(): Promise<AnswersFetch | "stop" | null> {
  const readAt = new Date().toISOString();
  try {
    const response = await quietFetch("/api/dashboard/me?parts=answers", () => ({ cache: "no-store", signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) }));
    if (response.status === 401 || response.status === 404) {
      if (response.status === 404) checkSession();
      else reportSignedOut(((await response.json().catch(() => null)) as { message?: string } | null)?.message);
      return "stop";
    }
    return response.ok ? { readAt, ...((await response.json()) as { userId: string; answers: MeAnswers }) } : null;
  } catch {
    return null;
  }
}

function applyAnswers(read: AnswersFetch) {
  holdAnswers(read.userId, read.answers, read.readAt);
  applyServer((draft) => {
    draft.answersAt = read.readAt;
  });
}

/** The read of the answers: under way (its quiet retries with it), failed, or null once it is in (and where there is no server copy). */
type AnswersRead = "reading" | "failed" | null;
let answersRead: AnswersRead = null;
let answersRun = 0;
const setAnswersRead = (next: AnswersRead) => {
  answersRead = next;
  for (const listener of listeners) listener();
};

/** How the answers' read stands. A page counted from them waits only while this browser has none at all (AnswersGap.tsx). */
export function useAnswersRead() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => answersRead,
    () => null,
  );
}

/** The waits before a failed read is tried again (23 Dec 2026); after them, once each time the tab comes back into view. */
const ANSWERS_PAUSES_MS = [2000, 8000, 30_000];

/** Reads the answers until they are in: `first` is the request already out, `pauses` the waits between tries. Ends when the account changes. */
async function readAnswers({ first, pauses = [] }: { first?: ReturnType<typeof fetchAnswers>; pauses?: number[] } = {}) {
  const run = ++answersRun;
  const owner = userId;
  const over = () => run !== answersRun || userId !== owner || paused;
  for (let turn = 0; ; turn++) {
    const read = await (turn === 0 && first ? first : fetchAnswers());
    if (over()) return;
    if (read && read !== "stop") {
      if (read.userId === owner) {
        applyAnswers(read);
        return setAnswersRead(null);
      }
      // Someone else is signed in now: the session route decides, and nothing of theirs is shown here.
      checkSession();
    }
    if (read || turn >= pauses.length) return setAnswersRead("failed");
    await new Promise((resolve) => setTimeout(resolve, pauses[turn]));
    if (over()) return;
  }
}

/** "Spróbuj ponownie" under a page that has no answers to count. */
export function retryAnswers() {
  if (answersRead !== "failed") return;
  setAnswersRead("reading");
  void readAnswers();
}

/** The tab back in view, or the network back: one more try, without a word. */
const retryAnswersQuietly = () => {
  if (answersRead === "failed" && document.visibilityState === "visible" && !connectionDown()) void readAnswers();
};

function applySnapshot(snapshot: MeSnapshot) {
  const before = getState().plan;
  applyServer((draft) => {
    for (const slice of SLICES) slice.apply(draft, snapshot);
  });
  if (getState().plan !== before) planChanged();
}

/** Counts the changes handed to the outbox, so a read can tell whether one was made while it was under way. */
let changes = 0;
export const changeCount = () => changes;
/** Whether anything made here still waits for the server. */
export const changesWaiting = () => outbox.length > 0;
/** A read put off because changes still wait for the server (a 429 or 5xx): done once they have gone. */
let reloadOwed = false;

/**
 * Reads the server's copy again and shows it: after a refused write, the server wins. Never a copy older than a change
 * made here (18 Dec 2026): the photo's read overtook the onboarding's save and put "pending" back over "done". It waits
 * for the request that is out, reads again when a change came in meanwhile, and is put off while changes wait unsent.
 */
async function reload() {
  for (let tries = 0; tries < 5; tries++) {
    while (flushing) await flushing;
    if (outbox.length) break;
    const seen = changes;
    const snapshot = await fetchSnapshot();
    if (!snapshot || snapshot === "absent" || snapshot.userId !== userId) return;
    await rekeyIds(snapshot.userId);
    if (changes !== seen) continue;
    reloadOwed = false;
    applySnapshot(snapshot);
    uploadLocalTemplates();
    uploadLocalAgents();
    uploadLocalMemory();
    return;
  }
  reloadOwed = true;
}

let started: Promise<void> | null = null;

/** Starts the sync once per page load; later calls wait for the same start. */
export function startSync() {
  started ??= (async () => {
    if (!enabled()) {
      // The local preview keeps its own records, but its plan is still the server's: the bank counts the limits by it.
      if (BANK_MODE) void followServerPlan();
      return setStatus("off");
    }
    setAnswersRead("reading");
    setStatus("loading");
    const answers = fetchAnswers();
    const snapshot = await firstSnapshot();
    if (!snapshot || snapshot === "absent") {
      setAnswersRead(null);
      return setStatus(snapshot ? "off" : "local");
    }
    userId = snapshot.userId;
    adoptOwner(snapshot.userId);
    await rekeyIds(snapshot.userId);
    // Before the snapshot: a tutor changed here and still on its way up isn't put back.
    openOutbox();
    applySnapshot(snapshot);
    void readAnswers({ first: answers, pauses: ANSWERS_PAUSES_MS });
    document.removeEventListener("visibilitychange", retryAnswersQuietly);
    document.addEventListener("visibilitychange", retryAnswersQuietly);
    onCommit((before, after) => {
      // The onboarding's save sends its own changes, all together (`sendAnswers`).
      if (marking) return void (heldFrom ??= before);
      const at = new Date().toISOString();
      send(SLICES.flatMap((slice) => slice.diff(before, after).map((op) => ({ op, slice: slice.name, at }))));
      syncAvatar(before, after);
    });
    startProgress(() => !paused);
    onReconnect(afterReconnect);
    // The tutor saved a note to Pamięć AI (save_memory): the server's memory, read again (E6).
    window.addEventListener("examax:memory-saved", () => void reload());
    // What waited from an earlier visit (closed offline, or signed out by expiry) goes now, the server's newer settings winning.
    if (outbox.length && !connectionDown()) await flushOutbox(true);
    // Then saved trainings the server has never had (after that flush, so the two never run at once).
    uploadLocalTemplates();
    uploadLocalAgents();
    uploadLocalMemory();
    setStatus("server");
    // The past sessions (H1): a second request, so the first paint never waits for them.
    void import("@/lib/dashboard/history").then(({ restoreHistory }) => restoreHistory());
    // And the conversations, the same way (CHATS part 2).
    readChats();
  })();
  return started;
}

/**
 * The server's plan and Korepetytor AI's numbers read again (`/me?parts=ai`): the one plan read the app follows (E5),
 * in the local preview too, since the bank counts the limits by the server's plan. Nothing changes without the dev
 * backend or an answer; an empty or failed read never lowers what is shown.
 */
export async function followServerPlan() {
  if (!BANK_MODE) return;
  // Offline the last known plan stays as it is, with no failure line; it is read again on reconnect.
  if (connectionDown()) return;
  // The plan read back from Stripe first, when this page load needs that (PAY4).
  await ensureStripeSync();
  // A new read: a failure line shown for the last one gives way to the skeleton while this one runs (nit 2).
  if (getState().planReadFailed) applyServer((draft) => void (draft.planReadFailed = false));
  let body: { plan?: PlanTier | null; ai?: DashboardState["ai"] | null } | null;
  try {
    const response = await quietFetch("/api/dashboard/me?parts=ai", () => ({ cache: "no-store" }));
    if (!response.ok) throw new Error(`plan read ${response.status}`);
    body = (await response.json()) as typeof body;
  } catch {
    // Offline, no dev backend or an error answer: the plan the browser has stands, and Subskrypcja says the read failed.
    applyServer((draft) => void (draft.planReadFailed = true));
    return;
  }
  const plan = body?.plan === "free" || body?.plan === "pro" || body?.plan === "max" ? body.plan : null;
  if (!plan && !body?.ai) return;
  const before = getState().plan;
  applyServer((draft) => {
    if (plan) {
      draft.plan = plan;
      draft.planKnown = true;
    }
    if (body?.ai) {
      draft.ai = body.ai;
      takeServerSessions(draft, body.ai.sessionsToday);
    }
  });
  if (plan && plan !== before) planChanged();
}

/**
 * The dev panel's plan switch (development only): the plan in this browser at once, then the dev student's user_plans
 * on examax-dev (the /me "plan" op, the same write as `pnpm cke:dev-student --plan`), and the usage read again. In the
 * local preview as well, since the bank's limits follow the server's plan. Whatever the write's outcome, the server's plan
 * is read back and shown.
 */
export async function setServerPlan(plan: PlanTier): Promise<"set" | "from-stripe"> {
  setPlan(plan);
  if (!BANK_MODE) return "set";
  let outcome: "set" | "from-stripe" = "set";
  try {
    const response = await fetch("/api/dashboard/me", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ops: [{ op: "plan", plan }] satisfies MeOp[] }) });
    const { results } = (await response.json()) as MeResult;
    // A paying account's plan is the subscription's; the switch is refused there (PAY4).
    if (results?.[0] && !results[0].ok && results[0].code === "EX409") outcome = "from-stripe";
  } catch {
    // The read below puts the server's plan back.
  }
  // Written or not, the server's plan is the one shown (with the limits counted for it); Arkusze are read again for it.
  await followServerPlan();
  void refreshSimulationUsage({ anew: true });
  return outcome;
}

/**
 * Prywatność › Wyczyść pamięć (E9b) on the server first: true once the rows are gone, or when there is no server to clear
 * (no dev backend, or the local preview). The caller clears this browser's copy only on true, so nothing goes half-way.
 */
export const clearMemoryOnServer = async () => !enabled() || applyNow({ op: "memory.clear" });

/** Prywatność › Wyczyść historię: every conversation of the student's, in every exam profile and in none. */
export async function clearChatHistory() {
  const cleared = await deleteChats(getState().chats.map((chat) => chat.id), async () => !enabled() || applyNow({ op: "chats.clear" }));
  if (cleared) readChats();
  return cleared;
}

/** "Usuń rozmowę": on the server by its own id there; a conversation that never reached it goes at once. */
export const removeChat = (chatId: string) => deleteChats([chatId], async ([serverId]) => !serverId || applyNow({ op: "chat.delete", id: serverId }));

/**
 * Profile egzaminów › Usuń: on the server first, where its conversations and saved trainings go with it (on delete
 * cascade); then here. The outbox's own delete follows it and finds nothing left, unless the profile was still on its way up.
 */
export async function removeProfile(id: string) {
  if (enabled() && !(await applyNow({ op: "examProfile.delete", id }))) return false;
  removeExamProfile(id);
  return true;
}

/** The newest conversations read again (lib/dashboard/chats.ts). */
const readChats = () => void import("@/lib/dashboard/chats").then(({ refreshChats }) => refreshChats());

/** One operation now, outside the outbox: true only when the server did it. */
async function applyNow(op: Extract<MeOp, { op: "chat.delete" | "chats.clear" | "memory.clear" | "examProfile.delete" }>): Promise<boolean> {
  try {
    const response = await fetch("/api/dashboard/me", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ops: [op] satisfies MeOp[] }) });
    if (!response.ok) return false;
    const { results } = (await response.json()) as MeResult;
    return results.length === 1 && results[0].ok;
  } catch {
    return false;
  }
}

/* ── Write ───────────────────────────────────────────────────────────────── */

let flushing: Promise<FlushEnd> | null = null;
let paused = false;

/**
 * The dev panel's sample history is a preview in this browser only (its records are the sample bank's, not rows on the
 * server): loading it stops the sync and keeps the sample apart from the student's own copy, until `resumeServer`.
 */
export function startLocalPreview() {
  paused = true;
  outbox = [];
  try {
    window.localStorage.setItem(OFF_KEY, "off");
  } catch {}
  releaseOwner();
  setAnswersRead(null);
  setStatus("off");
}

/** Whether this browser shows a local preview instead of the server's copy (development only). */
export const localPreview = () => {
  if (!BANK_MODE) return false;
  try {
    return window.localStorage.getItem(OFF_KEY) === "off";
  } catch {
    return false;
  }
};

/**
 * A real account never runs on the sample preview (F0, 2 Dec 2026): the switch is a dev tool's, kept in the browser
 * through sign-out, and left on it hid the account's own rows behind another copy. Called before the first read.
 */
export function leaveLocalPreviewForAccount() {
  try {
    if (window.localStorage.getItem(OFF_KEY) !== "off") return;
    window.localStorage.removeItem(OFF_KEY);
  } catch {
    return;
  }
  dropUnownedCopy();
  if (status === "off") status = null;
}

/** The local preview's switch off, with no reload (the sample account's close, D2: a full navigation follows). */
export function endLocalPreview() {
  try {
    window.localStorage.removeItem(OFF_KEY);
  } catch {}
}

/** Leaves the local preview: the page opens again on the student's rows from the server, and the sample is gone. */
export function resumeServer() {
  dropUnownedCopy();
  try {
    window.localStorage.removeItem(OFF_KEY);
  } catch {}
  window.location.reload();
}

/**
 * The dev panel's "Zacznij od nowa", once the server's rows are reset: a local preview ends, and this account's copy and
 * waiting changes in this browser go, so the next page is the server's. A full navigation must follow.
 */
export function forgetLocalCopy() {
  paused = true;
  outbox = [];
  if (userId)
    try {
      window.localStorage.removeItem(outboxKey());
    } catch {}
  dropCopyOf(userId);
  endLocalPreview();
}

function send(entries: Entry[]) {
  if (!entries.length || paused || !userId) return;
  changes += 1;
  if (marking) for (const entry of entries) if (isAnswer(entry)) answersOut.add(entry);
  outbox.push(...entries);
  keepWithinCap();
  saveOutbox();
  // Offline the change waits here; it is never sent to fail and reload the server's copy over it.
  if (!connectionDown()) kick();
}

/**
 * Writes made outside the store's commits (the onboarding's draft, E4): through the same outbox, so they wait offline
 * like the rest. False when there is no server copy here (the caller sends it itself, as before).
 */
export function sendOps(ops: MeOp[]) {
  if (!userId || paused || status !== "server") return false;
  const at = new Date().toISOString();
  send(ops.map((op) => ({ op, slice: op.op === "onboardingDraft" ? "onboarding" : op.op === "settings" ? "settings" : op.op.startsWith("template.") ? "templates" : "profile", at })));
  return true;
}

/** Set while the onboarding's answers are committed: the ops made then are followed until the server answers each. */
let marking = false;
/** The store before those commits. */
let heldFrom: DashboardState | null = null;
/** The settings the onboarding answers. */
const ANSWER_SETTINGS = ["reminders_push", "reminders_email", "notifications", "difficulty", "discovery_source", "learner_status"];

/**
 * The onboarding's answers as operations. The state before counts as pending whatever this browser says (23 Dec 2026):
 * another tab writes the same copy, and one that already read "done" left nothing to send. Before a payment (`pending`)
 * "done" is never sent.
 */
function sendAnswers(pending: boolean) {
  if (!heldFrom) return;
  const before = heldFrom;
  heldFrom = null;
  const state = getState();
  const after: DashboardState = pending ? { ...state, onboarding: "pending" } : state;
  const from: DashboardState = { ...before, onboarding: "pending", profile: { ...before.profile, firstName: "", lastName: after.profile.lastName ? "" : before.profile.lastName } };
  const at = new Date().toISOString();
  const now: Record<string, unknown> = settingsColumns(after);
  const answered = Object.fromEntries([...ANSWER_SETTINGS, ...(pending ? [] : ["tour_state"])].map((column) => [column, now[column]]));
  const entries = SLICES.flatMap((slice) => slice.diff(from, after).map((op): Entry => ({ op, slice: slice.name, at })));
  const settings = entries.find(({ op }) => op.op === "settings");
  if (settings?.op.op === "settings") settings.op = { ...settings.op, patch: { ...settings.op.patch, ...answered } };
  else entries.unshift({ op: { op: "settings", patch: answered }, slice: "settings", at });
  send(entries);
  syncAvatar(before, after);
}
/** The onboarding's own ops: its exam profile and the student's row (the state "done" with them). A setting or a roadmap edit refused beside them holds nobody up. */
const isAnswer = ({ op }: Entry) => op.op === "examProfile.put" || op.op === "profile";
const answersOut = new Set<Entry>();
/** Those the server answered and refused: the next try sends them again. */
let answersRefused: Entry[] = [];

/** After a batch is answered: which of the onboarding's ops in it were not accepted. */
function settleAnswers(entries: Entry[], accepted: (index: number) => boolean) {
  entries.forEach((entry, index) => {
    if (answersOut.delete(entry) && !accepted(index)) answersRefused.push(entry);
  });
}

/**
 * The onboarding's save, true only once the server has accepted it: Start reads the onboarding's state there, so going
 * on earlier sent the student back to the onboarding (22 Dec 2026). `change` commits the answers; it runs when they
 * are new (`changed`) or were refused, otherwise what waits in the outbox is sent again. False at once when the network
 * fails or is down (the answers wait in the outbox), or after `timeoutMs`. A busy server (429, 5xx) is asked again after
 * 1, 2, 4… s. Without a server copy this browser's copy is the save for the dev tool student only: an `account` is never
 * told its answers are saved while the sync is off or its first read failed (23 Dec 2026). `pending`: the save before a
 * payment, which leaves the onboarding open.
 */
export async function saveAnswers(change: () => void, { changed, account, pending = false, timeoutMs = 30_000 }: { changed: boolean; account: boolean; pending?: boolean; timeoutMs?: number }): Promise<boolean> {
  if (status !== "server" || !userId || paused) {
    if (account) return false;
    if (changed) change();
    return true;
  }
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const deadline = Date.now() + timeoutMs;
  const refused = connectionDown() ? [] : answersRefused;
  if (refused.length) {
    answersRefused = [];
    // The server's copy first, so the store no longer says "done" and the answers go up whole.
    await Promise.race([reload(), pause(timeoutMs)]);
  }
  marking = true;
  try {
    if (changed || refused.length) change();
    sendAnswers(pending);
    // What the store didn't make again (the read above failed) goes as it was.
    const made = [...answersOut].map(({ op }) => op);
    const again = refused.filter(({ op }) => !made.some((next) => next.op === op.op && (op.op !== "profile" || !op.onboarding || (next.op === "profile" && next.onboarding))));
    send(again.map((entry) => ({ ...entry })));
  } finally {
    marking = false;
    heldFrom = null;
  }
  const waiting = () => outbox.some((entry) => answersOut.has(entry));
  // Also after a network stop, when nothing else would send it.
  if (waiting() && !connectionDown()) kick();
  let retryIn = 1_000;
  while (waiting() && !connectionDown() && Date.now() < deadline) {
    if (flushing) await Promise.race([flushing, pause(100)]);
    else if (busy) {
      await pause(Math.min(retryIn, Math.max(0, deadline - Date.now())));
      retryIn *= 2;
      // Another change may have sent it meanwhile.
      if (busy && !flushing && waiting() && !connectionDown() && Date.now() < deadline) kick();
    } else if (stopped) break;
    // Never a wait that is over at once: it would spin and freeze the page.
    else await pause(100);
  }
  return !waiting() && !answersRefused.length;
}

function kick() {
  flushing ??= flushOutbox().then((end) => {
    if (end === "refused") {
      void reload();
      readChats();
    }
    return end;
  });
  void flushing.finally(() => {
    flushing = null;
    // More came in while the last request ran: on to them. Never again after a network or session stop (no retry loops).
    if (outbox.length && !connectionDown() && !stopped) kick();
    else if (reloadOwed && !outbox.length) void reload();
  });
}

/** Splits the operations into requests of ≤ 50 ops and under 16 KB. */
function batches(ops: MeOp[]) {
  const out: MeOp[][] = [];
  let batch: MeOp[] = [];
  let size = 0;
  for (const op of ops) {
    const length = JSON.stringify(op).length;
    if (batch.length && (batch.length >= MAX_BATCH_OPS || size + length > MAX_BATCH_CHARS)) {
      out.push(batch);
      batch = [];
      size = 0;
    }
    batch.push(op);
    size += length;
  }
  if (batch.length) out.push(batch);
  return out;
}

/* ── The outbox (E8, offline-mode.md §4) ─────────────────────────────────── */

/** One change waiting for the server: the op as the sync makes it, its slice, and when it was made here. */
type Entry = { op: MeOp; slice: SliceName; at: string };

/** "sent": all of it answered; "refused": answered, some of it refused; "stopped": no answer (network) or signed out, the rest waits. */
type FlushEnd = "sent" | "refused" | "stopped";

let outbox: Entry[] = [];
let stopped = false;
/** Stopped by a 429 or 5xx: the server may take the same batch a moment later. */
let busy = false;
let toldOverCap = false;

/** Who is told when the outbox has something to say (the shell's toast): a cap reached, or ops refused after offline. */
const noticeListeners = new Set<(message: string) => void>();
export function onSyncNotice(listener: (message: string) => void) {
  noticeListeners.add(listener);
  return () => void noticeListeners.delete(listener);
}
const tell = (message: string) => {
  for (const listener of noticeListeners) listener(message);
};

const outboxKey = () => `${OUTBOX_KEY}:${userId}`;

/** This account's outbox from the browser, with a pending-settings patch from before E8 moved in once. */
function openOutbox() {
  try {
    const raw = window.localStorage.getItem(outboxKey());
    const saved = raw ? (JSON.parse(raw) as unknown) : [];
    outbox = Array.isArray(saved) ? saved.filter((entry): entry is Entry => !!entry && typeof entry === "object" && "op" in entry && "at" in entry) : [];
  } catch {
    outbox = [];
  }
  try {
    const legacy = window.localStorage.getItem(`${LEGACY_PENDING_KEY}:${userId}`);
    if (legacy) {
      const { since, patch } = JSON.parse(legacy) as { since?: string; patch?: Record<string, unknown> };
      if (patch && Object.keys(patch).length) outbox.unshift({ op: { op: "settings", patch }, slice: "settings", at: since ?? new Date().toISOString() });
      window.localStorage.removeItem(`${LEGACY_PENDING_KEY}:${userId}`);
      saveOutbox();
    }
  } catch {}
}

function saveOutbox() {
  if (!userId) return;
  try {
    if (outbox.length) window.localStorage.setItem(outboxKey(), JSON.stringify(outbox));
    else window.localStorage.removeItem(outboxKey());
  } catch {}
}

const outboxChars = () => JSON.stringify(outbox).length;
const overCap = () => outbox.length > OUTBOX_MAX_OPS || outboxChars() > OUTBOX_MAX_CHARS;

/**
 * Past 500 ops or 256 KB the settings-like ops are merged, last write per field winning (the merged entry keeps the
 * oldest time, so a newer server copy still wins). Nothing the student made is dropped: still over, one toast says so.
 * Not while a request is out (its ops are the outbox's first ones).
 */
function keepWithinCap() {
  if (!overCap() || flushing) return;
  const settings = outbox.filter((entry) => entry.op.op === "settings");
  if (settings.length > 1) {
    const patch = Object.assign({}, ...settings.map((entry) => (entry.op as Extract<MeOp, { op: "settings" }>).patch));
    const merged: Entry = { op: { op: "settings", patch }, slice: "settings", at: settings[0].at };
    const first = outbox.indexOf(settings[0]);
    outbox = outbox.filter((entry) => entry.op.op !== "settings");
    outbox.splice(Math.min(first, outbox.length), 0, merged);
  }
  const names = outbox.filter((entry) => entry.op.op === "profile" && !("onboarding" in entry.op) && !("activeProfileId" in entry.op));
  if (names.length > 1) {
    const fields = Object.assign({}, ...names.map((entry) => entry.op));
    const merged: Entry = { op: fields as MeOp, slice: "profile", at: names[0].at };
    const first = outbox.indexOf(names[0]);
    outbox = outbox.filter((entry) => !names.includes(entry));
    outbox.splice(Math.min(first, outbox.length), 0, merged);
  }
  if (overCap() && !toldOverCap) {
    toldOverCap = true;
    tell("Za dużo zmian offline. Połącz się, aby je zapisać.");
  }
}

/** Sends the outbox in order, one request at a time; each op is tried once: answered, it leaves, refused or not. */
async function flushOutbox(fromOffline = false): Promise<FlushEnd> {
  // A microtask's wait, so one change's ops (and any made in the same tick) go out together.
  await Promise.resolve();
  stopped = false;
  busy = false;
  let refused = false;
  // After a batch the server refused as a whole (invalid ops, 400/422): its ops go one at a time, so only the bad ones are lost (§4).
  let singles = 0;
  while (outbox.length && !paused) {
    const batch = singles > 0 ? [outbox[0].op] : batches(outbox.map((entry) => entry.op))[0];
    let response: Response;
    try {
      response = await fetch("/api/dashboard/me", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ops: batch }) });
    } catch (error) {
      // No answer: the batch stays, and the connection decides (two probes) whether this is offline.
      stopped = true;
      reportNetworkFailure(error);
      return "stopped";
    }
    if (response.status === 401 || response.status === 404) {
      // The change waits in the outbox for the next sign-in rather than being lost (E4); the session route decides.
      stopped = true;
      if (response.status === 404) checkSession();
      else reportSignedOut(((await response.json().catch(() => null)) as { message?: string } | null)?.message);
      return "stopped";
    }
    if (response.status === 429 || response.status >= 500) {
      // Busy or failing: the batch waits for the next flush (a change, or the reconnect), never retried in a loop here.
      stopped = true;
      busy = true;
      return refused ? "refused" : "stopped";
    }
    if ((response.status === 400 || response.status === 422) && batch.length > 1) {
      singles = batch.length;
      continue;
    }
    if (singles > 0) singles -= 1;
    const answered = outbox.splice(0, batch.length);
    saveOutbox();
    if (!response.ok) {
      settleAnswers(answered, () => false);
      await noteStored(answered, () => false);
      refused = true;
      continue;
    }
    const { results } = (await response.json().catch(() => ({ results: [] }))) as MeResult;
    settleAnswers(answered, (index) => results[index]?.ok === true);
    await noteStored(answered, (index) => results[index]?.ok === true);
    if (results.some((result) => !result.ok)) refused = true;
  }
  if (!outbox.length) toldOverCap = false;
  if (refused && fromOffline) tell("Części zmian z trybu offline nie udało się zapisać.");
  return refused ? "refused" : "sent";
}

/**
 * A setting or a saved training changed offline gives way when the server's row changed after it (the rule settings
 * always used; saved trainings since S1, matched through `serverId`).
 */
async function dropOverridden(fresh: MeSnapshot) {
  const serverAt = Date.parse((fresh.settings as { updated_at?: string } | null)?.updated_at ?? "");
  const templateAt = new Map(fresh.templates.map((template) => [template.id, Date.parse(template.updatedAt ?? template.createdAt)]));
  const ids = new Map<string, string>();
  const templateOf = (op: MeOp) => (op.op === "template.put" ? op.template.id : op.op === "template.plan" ? op.id : null);
  for (const { op } of outbox) {
    const local = templateOf(op);
    if (local) ids.set(local, await serverId(fresh.userId, local));
  }
  const before = outbox.length;
  outbox = outbox.filter((entry) => {
    if (entry.op.op === "settings") return Number.isNaN(serverAt) || Date.parse(entry.at) >= serverAt;
    const training = templateOf(entry.op);
    if (training) {
      const at = templateAt.get(ids.get(training) ?? "");
      return at === undefined || Date.parse(entry.at) >= at;
    }
    return true;
  });
  if (outbox.length !== before) saveOutbox();
}

/**
 * Back online (connection.ts runs it before "Połączenie wróciło."): the server's newer settings win, the outbox goes
 * in order, then the snapshot and the plan are read again. A start that failed offline starts again.
 */
async function afterReconnect() {
  if (status === "local") {
    started = null;
    await startSync();
    return;
  }
  if (status !== "server" || !userId) return;
  if (flushing) await flushing;
  if (outbox.length) {
    const fresh = await fetchSnapshot();
    if (fresh && fresh !== "absent" && fresh.userId === userId) await dropOverridden(fresh);
    flushing = flushOutbox(true);
    await flushing.finally(() => (flushing = null));
  }
  await reload();
  retryAnswersQuietly();
  readChats();
  await followServerPlan();
  void refreshSimulationUsage();
}
