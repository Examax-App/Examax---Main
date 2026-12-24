import type { SimulationProposal } from "@/lib/ai/simulation";
import type { PlannedRepeat } from "@/lib/planned";
import type { Course } from "@/lib/ai/course";
import type { QuestionKind } from "@/lib/dashboard/bank/types";

/*
 * The dashboard's data, as one student's browser holds it — everything the
 * learning platform will one day keep on the server, kept locally for now
 * (lib/dashboard/store.ts). The shapes follow fullPlatform.md: exam profiles,
 * practices and their answers, the roadmap's topic preferences, simulations,
 * the tutor's chats, memory, agents and routines, and the settings.
 *
 * Nothing here is derived. Statuses, accuracy, readiness and recommendations
 * are computed from these records (lib/dashboard/engine.ts), so finishing one
 * practice moves every page that depends on it — fullPlatform.md's "everything
 * connects" rule.
 */

export type SubjectId = "math" | "polish" | "english";

/** The exam a profile prepares for; "exploring" is the onboarding's "not sure yet". */
export type ExamKind = "e8" | "matura" | "exploring";

export type Level = "basic" | "extended";

export type PlanTier = "free" | "pro" | "max";

/** A question has one of the first four; a practice can also ask for "mixed" — every level, as an exam has. */
export type Difficulty = "easy" | "medium" | "hard" | "advanced" | "mixed";

export type PracticeMode = "learning" | "test" | "review";

/** Where a practice came from — shown on its row, and used to tell custom ones apart. */
export type PracticeOrigin = "custom" | "library" | "recommended" | "ai" | "review" | "diagnostic" | "routine" | "simulation";

/** fullPlatform.md §35, in order. */
/** A topic's standing (D-1): exactly four, everywhere — Do odkrycia → W nauce → Przećwiczony → Opanowany. */
export type TopicStatus = "not_started" | "learning" | "practiced" | "mastered";

/** The onboarding's knowledge assessment, 0 ("I know almost nothing") to 4 ("very confident"). */
export type Confidence = 0 | 1 | 2 | 3 | 4;

/** Where a topic is examined — the same tags the subject pages use (components/subjects/types.ts). */
export type ExamTag = "e8" | "mp" | "mr" | "mu";

export type ExamProfile = {
  id: string;
  exam: ExamKind;
  level: Level;
  /**
   * The one subject sat at the extended level (D2, 2026-11-21): on a Matura profile at the extended level, that subject's
   * trainings, topics and papers are PR; the others stay PP. Null on E8 and the basic level, and for "brak rozszerzenia".
   */
  extendedSubject: SubjectId | null;
  subjects: SubjectId[];
  /** "2027-05-04" — the day the plan is laid out to. */
  examDate: string;
  /** Study days a week. */
  pace: 3 | 5 | 7;
  confidence: Confidence;
  createdAt: string;
};

/** The student's own changes to a profile's roadmap (§37). */
export type TopicPrefs = {
  /** "I already know this" — counts as mastered until practice says otherwise. */
  familiar?: boolean;
  /** The topic's lesson was read to its summary: the topic is under way ("W nauce") even before any task. */
  lessonDone?: boolean;
  /** Taken off the plan; still listed under "removed", never deleted. */
  removed?: boolean;
  /** Put on the plan from outside the exam's own scope (an extended topic on a basic profile). */
  added?: boolean;
  /** Lower comes first; topics without one keep the curriculum's order. */
  priority?: number;
};

export type Answer = {
  /** What the student gave: a choice letter, a number, or text. */
  value: string;
  correct: boolean;
  points: number;
  /** The highest hint level opened before answering. */
  hints: number;
  /** Whether "Wyjaśnij z AI" was used on it. */
  ai: boolean;
  /** Learning mode's second try, after a wrong first one. Only the first try is scored. */
  retry?: { value: string; correct: boolean };
  /** A CKE open answer: recorded, waiting for CKE's marking — answered, but not scored (no points either way). */
  pending?: boolean;
  /** A CKE open answer the student marked against CKE's own levels (self-marking, kept in this browser until the bank takes it): `points` is their pick. */
  self?: boolean;
  /** Self-marking row by row (a criterion or a stage of CKE's zasady, lib/dashboard/selfMark.ts): the pick per row, null where none yet. */
  selfParts?: Array<number | null>;
  at: string;
  /** Time spent on the question, in milliseconds. */
  ms: number;
};

export type PracticeConfig = {
  title: string;
  subject: SubjectId;
  /** Empty means "all topics" — a balanced mix. */
  topicIds: string[];
  difficulty: Difficulty;
  mode: PracticeMode;
  count: number;
  /** "Pomoc AI" in the builder; missing means all on. Test mode uses none of it (§13). */
  assist?: AiAssist;
  /** The builder's "Poziom egzaminu" on a Matura profile (D2): this practice's level; missing means the subject's own (`subjectLevel`). */
  level?: Level;
  /** The builder's "Typy zadań": only these kinds (start_session's filters.types, KIND_TYPES); missing means every kind. */
  kinds?: QuestionKind[];
  /** The builder's other settings, only those set (lib/dashboard/setup.ts); missing means every default. */
  setup?: TrainingSetup;
  /** Retired: a 6-character share code from older builds (sharing is link-only now). Never written; read only by the data source's `findTrainingByCode`. */
  shareCode?: string;
};

/** Settings a training keeps from the builder: Zadania, Proporcje, Ustawienia zaawansowane, Pomoc AI. */
export type TrainingSetup = {
  papers?: string[];
  years?: number[];
  /** Per cent per topic, in topicIds' order, 100 together. */
  split?: { shares: number[]; order: "mixed" | "sequence" };
  /** Missing: from the easiest. */
  order?: "random" | "paper";
  /** "Tylko nowe". Missing: new ones first. */
  onlyNew?: true;
  formulas?: "hidden";
  points?: "hidden";
  help?: { explain: "steps" | "short" | "examples" | "off"; hints: "3" | "2" | "1" | "off"; similar: "on" | "off"; chat: "during" | "after" | "off" };
};

/** What the student lets the session offer: "Wyjaśnij z AI", hints (§23), "Daj inny przykład" (§24). */
export type AiAssist = { explain: boolean; hints: boolean; similar: boolean };

/** A topic whose status moved when a practice or simulation was finished — the "roadmap updates" on its results. */
export type TopicChange = { topicId: string; from: TopicStatus; to: TopicStatus; progressFrom: number; progressTo: number };

export type Practice = PracticeConfig & {
  id: string;
  profileId: string;
  origin: PracticeOrigin;
  questionIds: string[];
  answers: Record<string, Answer>;
  /** The question on screen, so a return opens exactly there (§25). */
  current: number;
  status: "in_progress" | "completed";
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  /** Time on the clock, paused or not. */
  elapsedMs: number;
  /** The custom practice it was started from. */
  templateId?: string;
  /** Why it was suggested, for recommended and AI practices. */
  reason?: string;
  /** What finishing it changed on the roadmap. */
  changes?: TopicChange[];
  /** A diagnostic's roadmap as it was asked for, in order: what each task was picked for (engine `pickTopics`, POL 14). */
  pickOrder?: string[];
  /** A diagnostic's finish: the topic the roadmap now starts from, when its wrong topics moved to the front (5b). */
  roadmapFront?: string;
  /** Answers typed but not yet submitted, so a return finds them (§25). */
  drafts?: Record<string, string>;
  /** Each draft as the server last had it: tells which side has changed since, when the session is read back (progress.ts). */
  draftsSent?: Record<string, string>;
  /** Tasks added through "Daj inny przykład": they count toward the day's questions even in a review of mistakes (lib/dashboard/limits.ts). */
  added?: number;
  /** Hints opened per question before it was checked, so the tutor's chat goes on from the last one. */
  hintsShown?: Record<string, number>;
  /** D-4's retry, retired 2026-11-13 (one try only): read for practices saved before, never written. */
  firstTries?: Record<string, string>;
  /** The bank's session behind it (H1): set when it starts, so a restore from the server finds it and never adds it twice. */
  bankSessionId?: string;
  /** Restored from the server (H1): each task's row in this session, so a self-mark reaches this session's row even when a newer session holds the same task. */
  sessionTasks?: Record<string, string>;
};

export type Planned = { at: string; repeat: PlannedRepeat | null };

/** A practice the student saved to run again (§12, "Custom Practices"). */
export type PracticeTemplate = PracticeConfig & {
  id: string;
  profileId: string;
  createdAt: string;
  runs: number;
  /** The last change (here, or the server's `updated_at`): the newer copy wins when the server's is read (S1). */
  updatedAt?: string;
  /** The server's `updated_at` this browser last took; missing on one the server has never had (sent once). */
  syncedAt?: string;
  /** "Zaplanuj": the time the student chose and "Powtarzaj"; every later time is worked out from them (lib/planned.ts). Written by its own op, never with the rest. */
  planned?: Planned | null;
};

export type SimulationAttempt = {
  id: string;
  profileId: string;
  paperId: string;
  questionIds: string[];
  startedAt: string;
  /** When the official time runs out. */
  deadline: string;
  status: "in_progress" | "completed" | "ended";
  answers: Record<string, Answer>;
  /** Milliseconds per question, for the time analysis. */
  timeMs: Record<string, number>;
  flagged: string[];
  /** The sitting's own notes ("Notatki"), each tied to a task and the minute it was written in. */
  notes?: SimulationNote[];
  current: number;
  finishedAt?: string;
  changes?: TopicChange[];
  /** The bank's session behind a bank paper's sitting, once started: how another browser finds and restores it. */
  bankSessionId?: string;
  /** Restored from the server (H1): each task's row in this session, so a self-mark reaches this session's row even when a newer session holds the same task. */
  sessionTasks?: Record<string, string>;
  /** Still sealed: the paper waits on its cover and the clock has not started ("Rozpocznij egzamin"). */
  sealed?: boolean;
  /** The student's highlighter and pen on the sheets, per page number. Like the answers, kept in this browser's local store only. */
  marks?: Record<string, PaperMark[]>;
};

/**
 * One stroke on a sheet, in the A4 page's own px (794 × 1123), as x, y pairs: Długopis ("pen") or Pióro ("nib"),
 * black, with a stylus's pressures (`p`, one per point) when there were some. "highlight" only on sheets marked
 * before the sitting lost its highlighter (2026-11-18); still drawn.
 */
export type PaperMark = { tool: "highlight" | "pen" | "nib"; points: number[]; p?: number[] };

export type SimulationNote = { id: string; questionId: string; text: string; at: string };

export type AgentPermission = "explain" | "check" | "test" | "pick" | "plan" | "review";

export type Agent = {
  id: string;
  name: string;
  face: string;
  color?: string;
  purpose: string;
  permissions: AgentPermission[];
  /** Its own voice; omitted, it speaks as Korepetytor AI is set to. */
  tone?: AiTone;
  createdAt: string;
  /** When the server took it (sync.ts); without it, this browser's own so far. */
  syncedAt?: string;
};

/** Something the tutor proposes to do. Each waits for the student's "Zezwól" in the pane over the composer (AI-core item 0). */
export type TutorAction =
  /** `autoStart`: allowed, and with the bank on built by the card through start_session rather than in the store. */
  | { type: "create_practice"; config: PracticeConfig; practiceId?: string; autoStart?: boolean }
  | { type: "mark_topic"; topicId: string }
  | { type: "add_topic"; topicId: string }
  | { type: "remove_topic"; topicId: string }
  | { type: "remove_chapter"; chapterId: string; topicIds: string[] }
  | { type: "prioritize"; topicIds: string[] }
  | { type: "switch_profile"; profileId: string }
  /** `failed`: allowed, but Pamięć AI was full. */
  | { type: "remember"; text: string; failed?: boolean }
  /** A course laid out by the server (lib/ai/course.ts): its steps open in the conversation. */
  | { type: "course"; course: Course }
  /** A CKE paper to sit as a simulation: "Zezwól" opens its start dialog. `failed`: allowed, but it couldn't be started any more. */
  | { type: "simulation"; paper: SimulationProposal; failed?: boolean };

/** One thing a reply asks for, with the student's answer; `id`: its item on the server ("a0", "a1"…). */
export type ChatRequest = { id: string; action: TutorAction; state: "pending" | "done" | "declined" };

/** What a student can put beside a question with "+": a subject, a practice, a simulation, a topic or their progress. */
export type ChatAttachmentKind = "subject" | "practice" | "simulation" | "topic" | "progress" | "task" | "step";

export type ChatAttachment = {
  kind: ChatAttachmentKind;
  /** The record it points at — a subject, practice, attempt, topic or answered CKE task id; empty for progress. */
  ref: string;
  label: string;
  /** A short second line: a score, a date, a range. */
  detail?: string;
  /** The bank's row behind it, which the server looks up for this student only: a finished training's or exam's session, or a task's session task. */
  bank?: string;
  /** On a step's reply: it was stopped or broke off, so the step can be written again. */
  cut?: boolean;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  at: string;
  /** What the student attached to the question; on a reply, the course's step it explains. */
  attachments?: ChatAttachment[];
  /** What the reply asks for, up to three, one of each kind (AI-core item 5). */
  actions?: ChatRequest[];
  /** The message's own id on the server (ai_messages): its rating, report and the click in the pane go there. */
  serverId?: string;
  /** Short follow-ups the student can tap. */
  suggestions?: string[];
  /** What the tutor looked at or did before answering, in order ("Czytam Twoje wyniki"). */
  steps?: string[];
  /** The student's thumbs up or down on a reply. */
  feedback?: "up" | "down";
  /** Why the student reported the reply, once they have ("Błąd w odpowiedzi"). */
  reported?: string;
  /** Said by the page in the tutor's voice and never stored (a practice's hint, its word on a result): no copy or feedback row. */
  local?: boolean;
  /** A student message the guard refused (lib/ai/guard.ts): not one of the session's messages, as the server doesn't keep it. */
  refused?: boolean;
  /** The one plain error line: what "Spróbuj ponownie" sends again, the question or the student's answer in the pane. */
  retry?: { text: string; attachments?: ChatAttachment[] } | { ask: string; item: string; allow: boolean } | { step: { id: string; n: number } };
  /** The AI tutor's reply still arriving from the route (C13): its text grows as the stream comes in. */
  streaming?: boolean;
  /** The tool at work while it streams ("get_topic_guide"), until its next words. */
  tool?: string;
  /** Ended with "Zatrzymaj": its words stand as they are. */
  stopped?: boolean;
};

export type Chat = {
  id: string;
  /** "" for a conversation from before profiles were kept with it: shown in every profile (engine.ts `inProfile`). */
  profileId: string;
  /** "tutor" for Korepetytor AI itself, or a custom agent's id. */
  agentId: string;
  title: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
  /** A conversation opened inside a practice is about one of its questions, and is answered about that question only. */
  context?: { practiceId: string; questionId: string };
  /** "builder": opened from Nowy trening › Korepetytor AI — every reply proposes a training (refining the last one), and a proposal is never built by itself. */
  purpose?: "builder";
  /**
   * The study session this conversation is (2026-11-13): opened by the student's first message, which takes
   * one of the day's sessions; `used` is its estimated context, every message adding to it; closed when that
   * runs out or the student leaves it. A closed conversation is kept, read-only. Conversations from before
   * sessions have none and read as closed.
   */
  session?: { startedAt: string; used: number; closedAt?: string; /** Closed after three refused messages: not even a course's steps open in it. */ guarded?: boolean };
  /** The conversation's id on the server (ai_chats), from the first word of the AI tutor route's first answer. */
  remoteId?: string;
  /** Read from the server's list: its messages aren't in this browser yet, and come when it is opened (lib/dashboard/chats.ts). */
  unread?: boolean;
  /** Development only: the limit the test mode's #limit shows in this conversation; nothing else is marked. */
  testLimit?: "day" | "month" | "full";
  /** The AI tutor asked to see the learning history and the student hasn't answered yet: the server message that asked. */
  ask?: { id: string; item: string };
};

export type RoutineType = "study" | "review" | "reminder";

export type Routine = {
  id: string;
  profileId: string;
  type: RoutineType;
  title: string;
  /** ISO weekdays, 1 = Monday … 7 = Sunday. Empty with `beforeExamDays` set. */
  days: number[];
  time: string;
  /** A reminder that runs this many days before the exam instead of weekly. */
  beforeExamDays?: number;
  subject: SubjectId;
  minutes: number;
  agentId: string;
  active: boolean;
  createdAt: string;
  lastRunAt?: string;
  runs: number;
};

export type MemorySection = "learning" | "preferences" | "behavior";

export type MemoryItem = {
  id: string;
  section: MemorySection;
  text: string;
  /** "auto" items are written by Examax from activity; "user" ones by the student. */
  source: "auto" | "user";
  /** Stable key for an auto item, so it is updated rather than duplicated. */
  key?: string;
  updatedAt: string;
  /** When the server last had this item (E6: memory syncs on Max); missing for one it never had. */
  syncedAt?: string;
};

export type ActivityKind =
  | "practice_started"
  | "practice_completed"
  | "simulation_completed"
  | "simulation_ended"
  | "topic_status"
  | "roadmap_change"
  | "profile"
  | "routine_run"
  | "memory";

export type ActivityEvent = {
  id: string;
  profileId: string;
  at: string;
  kind: ActivityKind;
  title: string;
  detail?: string;
  href?: string;
  subject?: SubjectId;
};

export type NotificationKey = "verification" | "practice" | "progress" | "reminders" | "features" | "announcements";

export type Appearance = "light" | "dark" | "system";

/** How Korepetytor AI speaks: warm and patient, straight to the point, or cheering the student on. */
export type AiTone = "warm" | "direct" | "motivating";

/** Korepetytor AI › Osobowość and Pamięć. */
export type AiSettings = {
  tone: AiTone;
  /** Offer follow-ups under a reply. */
  proactive: boolean;
  /** Use what is remembered when answering. */
  useMemory: boolean;
  /** Write memory from practice results on its own. */
  autoMemory: boolean;
  /** Whether Korepetytor AI may read the learning history: ask each conversation, always, or never (round C2). */
  historyAccess: "ask" | "allow" | "deny";
  /** Choices kept with "Zapamiętaj wybór" in the permission pane; a kind that isn't here is asked each time. */
  permissions: Partial<Record<"training" | "roadmap" | "memory", "allow" | "deny">>;
};

export type Settings = {
  appearance: Appearance;
  /** How much help a hint may give, 1 (a direction) to 3 (a detailed explanation) — §23. */
  hintLevel: 1 | 2 | 3;
  explanationStyle: "short" | "steps" | "examples";
  ai: AiSettings;
  difficulty: Difficulty;
  length: number;
  reminders: { push: boolean; email: boolean; time: string; days: number[] };
  notifications: Record<NotificationKey, { email: boolean; push: boolean }>;
  /** Wygląd › Dostępność: a larger text size, and less motion than the system asks for. */
  textSize?: "standard" | "large";
  reduceMotion?: boolean;
  /** An optional daily goal in minutes, off by default (no pressure, fullPlatform §86). */
  dailyGoal?: number | null;
};

export type Passkey = { id: string; name: string; createdAt: string };

export type Session = { id: string; device: string; startedAt: string; current: boolean };

export type LoginEvent = { id: string; at: string; method: string; device: string };

export type Security = {
  passwordChangedAt: string | null;
  passkeys: Passkey[];
  providers: { google: boolean; microsoft: boolean };
  sessions: Session[];
  logins: LoginEvent[];
};

export type Profile = {
  firstName: string;
  lastName: string;
  email: string;
  age: number | null;
  /** A data URL, chosen in Settings › Ogólne. */
  avatar: string | null;
  /** "How did you discover Examax?" */
  source: string | null;
  /** The onboarding's profile type: still at school, or a graduate retaking or raising the matura. */
  status?: "student" | "graduate";
};

export type DashboardState = {
  version: 1;
  /** The read of every answer this state goes with (lib/dashboard/answers.ts); none in the sample account or before the first. */
  answersAt?: string;
  createdAt: string;
  profile: Profile;
  onboarding: "pending" | "done" | "skipped";
  tour: "pending" | "running" | "done";
  /** The post-onboarding "Secure your account with a passkey" (§5). */
  passkeyPrompt: "pending" | "done";
  /** Korepetytor AI's three-step introduction, shown on the first visit to its section. */
  aiIntro: "pending" | "done";
  plan: PlanTier;
  profiles: ExamProfile[];
  activeProfileId: string;
  topicPrefs: Record<string, Record<string, TopicPrefs>>;
  /** The subjects whose diagnostic quiz is finished, per exam profile: the server's (/me) and this browser's own. */
  diagnosticsDone: Record<string, SubjectId[]>;
  practices: Practice[];
  templates: PracticeTemplate[];
  simulations: SimulationAttempt[];
  chats: Chat[];
  agents: Agent[];
  routines: Routine[];
  memory: MemoryItem[];
  /** Keys of auto memory the student removed, so it is not written back. */
  memoryDismissed: string[];
  activity: ActivityEvent[];
  /** Study sessions opened today (Korepetytor AI's daily limit), keyed by local day; the week's count is kept but no longer limits (29 Nov). */
  usage: { day: string; sessions: number; week: string; weekSessions: number };
  /**
   * Whether `plan` is one the server said (or a dev preview set), not the fresh store's default: until it is, nothing
   * shows plan limits, so a slow or failed read never shows a lower plan (E5, 29 Nov).
   */
  planKnown?: boolean;
  /** The last plan read (`/me?parts=ai`) failed (network or non-2xx): Subskrypcja shows its error line instead of a skeleton. Never saved. */
  planReadFailed?: boolean;
  /** Korepetytor AI's numbers as the server holds them (private.plan_settings, the /me snapshot); absent until read, then the defaults stand. */
  ai?: AiAllowance;
  settings: Settings;
  security: Security;
};

/**
 * What the server says about Korepetytor AI (my_ai_usage, docs/database/SCHEMA.md §4c): every plan's sessions a day and
 * messages a session, and this student's month as a share of its budget. Never a token count.
 */
export type AiAllowance = {
  plans: Record<PlanTier, { sessionsDaily: number; messagesPerSession: number }>;
  /** The month's budget used, 0–100. */
  monthPercent: number;
  /** No call fits the month any more: every AI entry point shows "Limit wyczerpany do odnowienia". */
  monthExhausted: boolean;
  /** YYYY-MM-DD, the 1st of next month (Europe/Warsaw). */
  renewsOn: string;
  /** Study sessions the server has counted today (Europe/Warsaw). */
  sessionsToday?: number;
};
