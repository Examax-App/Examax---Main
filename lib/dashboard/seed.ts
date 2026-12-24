import { getQuestion, grade, allQuestions } from "@/lib/dashboard/bank";
import { rngFor } from "@/lib/dashboard/bank/types";
import { tasks } from "@/lib/dashboard/content";
import { STUDENT } from "@/lib/dashboard/demo";
import { roadmapTopics } from "@/lib/dashboard/curriculum";
import { scoreAnswers, topicStatsMap } from "@/lib/dashboard/engine";
import { createPracticeDraft, deviceName, initialState, syncMemoryDraft, uid } from "@/lib/dashboard/store";
import { respond } from "@/lib/dashboard/tutor";
import type { Answer, DashboardState, PlanTier, PracticeConfig, SubjectId } from "@/lib/dashboard/types";

/*
 * A sample history for the dev panel (components/dev) — ten weeks of a
 * student working through the roadmap, so every populated state of the
 * dashboard can be checked without answering hundreds of questions by hand.
 *
 * It is built with the real engine: the practices are picked by
 * `pickQuestions`, every answer is graded by `grade`, and the statuses,
 * analytics and memory are derived from them exactly as they are for the
 * student's own work. Only the student is invented — how good they are at
 * each topic, and when they sit down to study. It is never shown outside
 * development.
 */

const DAY = 86_400_000;

export function sampleState(plan: PlanTier = "free", now = new Date()): DashboardState {
  const rng = rngFor("sample-history", 7);
  const start = new Date(now.getTime() - 72 * DAY);
  const state = initialState(start, deviceName());
  state.plan = plan;
  // A preview's plan is a chosen one, not the fresh store's default.
  state.planKnown = true;
  state.onboarding = "done";
  state.tour = "done";
  state.passkeyPrompt = "done";
  // A sample, so it carries the demo student's name (a real account's starts empty, store.ts initialState).
  const [firstName, ...rest] = STUDENT.name.split(" ");
  state.profile.firstName = firstName;
  state.profile.lastName = rest.join(" ");
  state.profile.age = 18;
  state.profile.source = "TikTok";
  const profile = state.profiles[0];

  const covered = new Set(allQuestions().map((question) => question.topicId));
  const bySubject: Record<SubjectId, string[]> = { math: [], polish: [], english: [] };
  for (const topic of roadmapTopics(profile, {})) if (covered.has(topic.id)) bySubject[topic.subject].push(topic.id);

  // How good this student is at each topic to begin with, and how fast it grows.
  const skill = new Map<string, number>();
  for (const ids of Object.values(bySubject)) for (const id of ids) skill.set(id, 0.35 + rng.int(0, 45) / 100);
  const seen = new Map<string, number>();

  const sessionAt = (daysBack: number) => {
    const date = new Date(now.getTime() - daysBack * DAY);
    date.setHours(rng.pick([16, 17, 18, 19, 20, 21]), rng.int(0, 59), 0, 0);
    return date;
  };

  const answerAll = (questionIds: string[], at: Date, hints: boolean) => {
    const answers: Record<string, Answer> = {};
    let clock = at.getTime();
    for (const id of questionIds) {
      const question = getQuestion(id);
      if (!question) continue;
      const times = seen.get(question.topicId) ?? 0;
      const chance = Math.min(0.96, (skill.get(question.topicId) ?? 0.5) + times * 0.035);
      const right = rng.int(0, 99) / 100 < chance;
      const value = right ? (question.kind === "open" ? question.answer : question.kind === "text" ? question.answer.split("|")[0] : question.answer.split(";").join(";")) : question.kind === "choice" ? ["A", "B", "C", "D"].find((letter) => letter !== question.answer)! : "999999";
      const result = grade(question, value);
      const ms = rng.int(35, 160) * 1000;
      clock += ms;
      answers[id] = { value, correct: result.correct, points: result.points, hints: hints ? (!right ? rng.int(1, 2) : rng.int(0, 5) === 0 ? 1 : 0) : 0, ai: !right && rng.int(0, 3) === 0, at: new Date(clock).toISOString(), ms };
      seen.set(question.topicId, times + 1);
    }
    return { answers, end: new Date(clock) };
  };

  // Ten weeks of practice: most days in the last month, fewer before it.
  for (let daysBack = 70; daysBack >= 1; daysBack--) {
    const chance = daysBack > 35 ? 0.4 : 0.7;
    if (rng.int(0, 99) / 100 > chance) continue;
    const sessions = rng.int(0, 3) === 0 ? 2 : 1;
    for (let session = 0; session < sessions; session++) {
      const subject: SubjectId = rng.pick(["math", "math", "math", "polish", "english"] as const);
      const topics = bySubject[subject];
      if (!topics.length) continue;
      // Work moves through the roadmap over time, with the odd look back.
      const reach = Math.max(1, Math.round(topics.length * Math.min(1, (72 - daysBack) / 60)));
      const focus = topics[Math.min(reach - 1, rng.int(Math.max(0, reach - 3), reach - 1))];
      const topicIds = rng.int(0, 3) === 0 ? [] : [focus, ...(rng.int(0, 1) ? [topics[rng.int(0, reach - 1)]] : [])];
      const config: PracticeConfig = { title: topicIds.length ? (getQuestion(allQuestions().find((question) => question.topicId === focus)!.id)?.topicName ?? "Trening") : "Trening mieszany", subject, topicIds: Array.from(new Set(topicIds)), difficulty: "medium", mode: rng.int(0, 4) === 0 ? "test" : "learning", count: rng.pick([6, 8, 10, 10, 12]) };
      const id = createPracticeDraft(state, config, rng.int(0, 3) === 0 ? "recommended" : "custom");
      const practice = state.practices.find((candidate) => candidate.id === id)!;
      const at = sessionAt(daysBack);
      const { answers, end } = answerAll(practice.questionIds, at, practice.mode === "learning");
      practice.answers = answers;
      practice.status = "completed";
      practice.createdAt = at.toISOString();
      practice.updatedAt = end.toISOString();
      practice.completedAt = end.toISOString();
      practice.elapsedMs = end.getTime() - at.getTime();
      practice.current = practice.questionIds.length - 1;
      const score = scoreAnswers(practice.questionIds, answers);
      state.activity.push({ id: uid("act"), profileId: profile.id, at: practice.completedAt, kind: "practice_completed", title: `Ukończono trening: ${practice.title}`, detail: `${score.correct}/${practice.questionIds.length} poprawnych · ${score.percent}%`, href: `/dashboard/training/${practice.id}`, subject });
    }
  }

  // What the tutors made (Korepetytor AI › Materiały): a few of those practices were built in a
  // conversation or by a routine, and one conversation moved two topics to the front of the plan.
  {
    const made = state.practices.filter((practice) => practice.status === "completed" && practice.subject === "math").slice(-24).filter((_, index) => index % 4 === 0);
    made.forEach((practice, index) => {
      practice.origin = plan !== "free" && index % 3 === 2 ? "routine" : "ai";
      practice.reason = practice.origin === "routine" ? "Rutyna „Matematyka po szkole”" : undefined;
    });
    const chatAt = new Date(now.getTime() - 6 * DAY);
    chatAt.setHours(19, 12, 0, 0);
    const front = bySubject.math.slice(Math.max(0, bySubject.math.length - 8), Math.max(0, bySubject.math.length - 6));
    const built = made.find((practice) => practice.origin === "ai" && new Date(practice.createdAt) > chatAt);
    const at = (minutes: number) => new Date(chatAt.getTime() + minutes * 60_000).toISOString();
    const chat: DashboardState["chats"][number] = { id: uid("chat"), profileId: profile.id, agentId: "tutor", title: "Plan na listopad", messages: [], createdAt: at(0), updatedAt: at(3) };
    chat.messages.push({ id: uid("msg"), role: "user", text: "Ułóż mi plan z matematyki na listopad", at: at(0) });
    if (front.length) chat.messages.push({ id: uid("msg"), role: "assistant", text: "Do egzaminu zostało sporo czasu, więc zacznijmy od tematów, które najczęściej wracają w arkuszach i z którymi idzie Ci najwolniej. Proponuję przesunąć je na początek kolejki.", at: at(1), actions: [{ id: "a0", action: { type: "prioritize", topicIds: front }, state: "done" }], steps: ["Czytam Twoje wyniki", "Sprawdzam roadmapę"] });
    if (built) {
      chat.messages.push({ id: uid("msg"), role: "user", text: "Dobra. Mam 20 minut, ułóż trening", at: at(2) });
      chat.messages.push({ id: uid("msg"), role: "assistant", text: `Gotowe: **${built.title}**, ${tasks(built.questionIds.length)}. Zacznij od pierwszego bez podpowiedzi — sprawdzimy, gdzie jesteś.`, at: at(3), actions: [{ id: "a0", action: { type: "create_practice", config: { title: built.title, subject: built.subject, topicIds: built.topicIds, difficulty: built.difficulty, mode: built.mode, count: built.questionIds.length }, practiceId: built.id }, state: "done" }], steps: ["Wybieram tematy", "Układam trening"] });
    }
    if (chat.messages.length > 1) state.chats.push(chat);
  }

  // A practice left halfway yesterday, for "Kontynuuj naukę".
  {
    const id = createPracticeDraft(state, { title: "Funkcja kwadratowa", subject: "math", topicIds: bySubject.math.filter((topicId) => topicId.includes("funkcja-kwadratowa")), difficulty: "medium", mode: "learning", count: 10 }, "recommended", { reason: "Temat w nauce." });
    const practice = state.practices.find((candidate) => candidate.id === id)!;
    const at = sessionAt(1);
    const { answers, end } = answerAll(practice.questionIds.slice(0, 4), at, true);
    practice.answers = answers;
    practice.current = 4;
    practice.createdAt = at.toISOString();
    practice.updatedAt = end.toISOString();
    practice.elapsedMs = end.getTime() - at.getTime();
    state.activity = state.activity.filter((event) => event.kind !== "practice_started");
    state.activity.push({ id: uid("act"), profileId: profile.id, at: practice.createdAt, kind: "practice_started", title: `Rozpoczęto trening: ${practice.title}`, href: `/dashboard/training/session/${practice.id}`, subject: "math" });
  }

  // No simulation in the sample history (2026-11-16): the sample papers are not real CKE sessions, and a
  // sitting of a bank paper needs that paper's own tasks from the bank, which a seed can't make up.

  // Two saved custom practices.
  state.templates.push(
    { id: uid("tpl"), profileId: profile.id, createdAt: new Date(now.getTime() - 20 * DAY).toISOString(), runs: 3, title: "Ciągi przed sprawdzianem", subject: "math", topicIds: bySubject.math.filter((topicId) => topicId.includes(".ciagi.")), difficulty: "medium", mode: "test", count: 10 },
    { id: uid("tpl"), profileId: profile.id, createdAt: new Date(now.getTime() - 12 * DAY).toISOString(), runs: 1, title: "Czasy w angielskim", subject: "english", topicIds: bySubject.english.filter((topicId) => topicId.includes(".czasy.")), difficulty: "easy", mode: "learning", count: 8 },
  );

  // One custom agent.
  state.agents.push({ id: uid("agent"), name: "Trener matury", face: "flower", color: "#f472b6", purpose: "Pilnuje matematyki: układa zadania z moich słabych tematów i sprawdza rozwiązania.", permissions: ["explain", "check", "test", "pick"], createdAt: new Date(now.getTime() - 30 * DAY).toISOString() });

  // A short conversation, answered by the same responder as a live one.
  {
    const chatAt = new Date(now.getTime() - 3 * DAY);
    const chat = { id: uid("chat"), profileId: profile.id, agentId: "tutor", title: "Twoje postępy", messages: [] as DashboardState["chats"][number]["messages"], createdAt: chatAt.toISOString(), updatedAt: chatAt.toISOString() };
    for (const text of ["Jak mi idzie?", "Wytłumacz mi ciąg arytmetyczny"]) {
      chat.messages.push({ id: uid("msg"), role: "user", text, at: new Date(chatAt.getTime() + chat.messages.length * 60_000).toISOString() });
      const reply = respond(state, chat, text, null);
      chat.messages.push({ id: uid("msg"), role: "assistant", text: reply.text, suggestions: reply.suggestions, at: new Date(chatAt.getTime() + chat.messages.length * 60_000).toISOString() });
    }
    chat.updatedAt = chat.messages.at(-1)!.at;
    state.chats.push(chat);
  }

  // A weekly study routine where the plan allows one.
  if (plan !== "free") {
    state.routines.push({ id: uid("routine"), profileId: profile.id, type: "study", title: "Matematyka po szkole", days: [1, 3, 5], time: "18:00", subject: "math", minutes: 20, agentId: "tutor", active: true, createdAt: new Date(now.getTime() - 14 * DAY).toISOString(), lastRunAt: new Date(now.getTime() - DAY).toISOString(), runs: 5 });
  }

  // Statuses at the end of it, for the roadmap feed.
  const stats = topicStatsMap(state, profile);
  for (const [topicId, entry] of Object.entries(stats)) {
    if (entry.status === "mastered") {
      const at = entry.lastAt ?? now.toISOString();
      state.activity.push({ id: uid("act"), profileId: profile.id, at, kind: "topic_status", title: `${getQuestion(allQuestions().find((question) => question.topicId === topicId)?.id ?? "")?.topicName ?? ""}: Opanowany`, href: `/dashboard/roadmap/topics/${encodeURIComponent(topicId)}` });
    }
  }

  state.practices.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  state.activity.sort((a, b) => b.at.localeCompare(a.at));
  state.usage = { day: "", sessions: 0, week: "", weekSessions: 0 };
  syncMemoryDraft(state);
  return state;
}
