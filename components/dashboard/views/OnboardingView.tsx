"use client";

import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  AtSign,
  Bell,
  BookOpen,
  CalendarDays,
  CircleCheck,
  CircleQuestionMark,
  Clock,
  Ellipsis,
  Globe,
  GraduationCap,
  ImageUp,
  KeyRound,
  ListChecks,
  Loader,
  Loader2,
  Mail,
  MonitorSmartphone,
  Search,
  ShieldCheck,
  SignalHigh,
  User,
  Users,
  Wallet,
  Check,
  ChevronRight,
} from "lucide-react";
import { PAUSED_LINE } from "@/components/dashboard/BillingNotice";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { PageGlow, PageGrid } from "@/components/dashboard/PageGlow";
import { ANNOUNCEMENT_LIGHT, AnnouncementDots } from "@/components/dashboard/announcementLight";
import { Dialog, Field, field } from "@/components/dashboard/kit";
import { NameField } from "@/components/dashboard/NameField";
import { SUBJECT_TINT } from "@/components/dashboard/pieces";
import { pluralWord, topicsCount } from "@/lib/dashboard/content";
import { daysUntil } from "@/lib/dashboard/engine";
import { PlanColumn } from "@/components/dashboard/PlanColumns";
import { Button, ToggleGroup } from "@/components/dashboard/ui";
import { Confetti } from "@/components/training/Confetti";
import { E8Icon } from "@/components/ui/E8Icon";
import { AccentTile, type Accent } from "@/components/ui/FeaturePill";
import { Logo } from "@/components/ui/Logo";
import { MaturaIcon } from "@/components/ui/MaturaIcon";
import { InstagramIcon, TikTokIcon, XIcon } from "@/components/ui/SocialIcons";
import { CHAPTERS, SUBJECT_DATA, SUBJECT_IDS, SUBJECT_SHORT, TOPICS, examName, inScope, type CurriculumTopic } from "@/lib/dashboard/curriculum";
import { completeOnboarding, finishPasskeyPrompt, getState, setNotification, takePendingShare, updateAccount, useDashboardState } from "@/lib/dashboard/store";
import { dropKeptProfile, keepProfile, keptProfile } from "@/lib/dashboard/onboardingProfile";
import { isPersonName, tidyName } from "@/lib/dashboard/personName";
import { pushSupported, requestPush, type PushOutcome } from "@/lib/dashboard/push";
import { useAccount } from "@/lib/dashboard/account";
import { useAccountEmail } from "@/lib/dashboard/accountEmail";
import { PasskeyAnnouncement } from "@/components/dashboard/PasskeyAnnouncement";
import { signOutAndLeave } from "@/lib/dashboard/session";
import { DRAFT_STEPS, continueAt, resumeAt, type DraftAnswers, type DraftStep, type OnboardingDraft } from "@/lib/dashboard/onboardingDraft";
import type { MeOp } from "@/lib/dashboard/data/me";
import { UNCONFIRMED, confirmPayment } from "@/lib/dashboard/confirmCheckout";
import { clearCheckoutOpened, markCheckoutOpened, syncAgain } from "@/lib/dashboard/stripeSync";
import { avatarSaved, saveAnswers, sendOps, startSync, useSyncStatus } from "@/lib/dashboard/sync";
import { syncPlan } from "@/lib/dashboard/syncPlan";
import type { Confidence, Level, PlanTier, Profile, SubjectId } from "@/lib/dashboard/types";
import { AVATAR_ACCEPT, AVATAR_ERRORS, AvatarError, avatarFromFile } from "@/lib/dashboard/avatar";
import { isExamSessionDay, mainSession } from "@/lib/examDates";
import { YEARLY_DISCOUNT_NOTE, tierPlans } from "@/lib/pricing";
import type { IconComponent } from "@/lib/icon";
import { cn } from "@/lib/cn";

/*
 * The onboarding (fullPlatform.md §6–7), laid out after dub's
 * (screenshots in Design/platform/onBoarding):
 *
 *   The frame     a white page with dub's 60px grid fading out over its
 *                 first 320px and the aurora band drifting along the top
 *                 edge, the Examax logo centred above one question at a
 *                 time, "Zalogowano jako …" in the bottom-left corner and
 *                 the help button in the bottom-right. No step list and no
 *                 counter: each screen is the question and its answer. A
 *                 step fades out before the next one rises in.
 *
 *   The steps     welcome → profile (firstStepAfterContinue: name, age, photo
 *                 and profile type in one form) → exam (8thorMatura) → the
 *                 matura's level (basicOrAdvanced, matura only) → confidence →
 *                 known topics (whatYouKnow) → how they found Examax →
 *                 reminders (noCategory) → the passkey (the device's own sheet
 *                 starts at once; user, 1 Dec 2026) → the plan
 *                 (pricingOnboarding) → preparing → ready (finalReview).
 *
 * Each step is an entry in the browser's history (`?krok=…`), so Back works
 * as it does on dub, where every step is its own page. The answers live in
 * this page until "Przejdź do panelu" writes them to the store in one go. A
 * signed-in account also saves `{ step, answers }` as it goes (E4 state 3,
 * lib/dashboard/onboardingDraft.ts), so a reload or a later visit opens where
 * it was left; the dev tool student starts over, as before. Nothing here signs anyone in or out or takes a payment;
 * the passkey step enrols a real passkey through Supabase, on examax.app only.
 */

type Step = "welcome" | "profile" | "exam" | "level" | "subject" | "date" | "confidence" | "topics" | "source" | "reminders" | "plan" | "preparing" | "ready";

const STEPS: Step[] = ["welcome", "profile", "exam", "level", "subject", "date", "confidence", "topics", "source", "reminders", "plan", "preparing", "ready"];

/** The passkey's state on the summary: added in this step, already on the account before it, or none. */
type PasskeyState = "added" | "existing" | "none";

const isStep = (value: string): value is Step => (STEPS as string[]).includes(value);

type Exam = "e8" | "matura" | "exploring";

/** §7 step 2: the exam an age most likely points to — 13–15 the eighth-grade exam, 16–20 the matura. */
function examForAge(age: number | null): Exclude<Exam, "exploring"> | null {
  if (age === null) return null;
  return age >= 13 && age <= 15 ? "e8" : age >= 16 && age <= 20 ? "matura" : null;
}
type Period = "monthly" | "yearly";
type Status = NonNullable<Profile["status"]>;

const AGE = { min: 13, max: 99 };

/**
 * Everything that can be pressed shows the pointing hand (Tailwind 4 leaves
 * buttons on the arrow); a disabled button keeps its "not allowed" cursor.
 * Set on the frame, and on the passkey announcement, which renders outside it.
 */
const POINTER = "[&_a]:cursor-pointer [&_button:not(:disabled)]:cursor-pointer";

/** dub's onboarding easing (its slide-up-fade): a fast start that settles. */
const EASE = [0.16, 1, 0.3, 1] as const;

const CONFIDENCE: Array<{ value: Confidence; label: string }> = [
  { value: 0, label: "Dopiero zaczynam" },
  { value: 1, label: "Podstawy już znam" },
  { value: 2, label: "Jest dobrze" },
  { value: 3, label: "Czuję się całkiem pewnie" },
  { value: 4, label: "Znam materiał bardzo dobrze" },
];

const isoDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const DAY_MONTH_YEAR = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric" });
/** "4 maja 2027": the chosen day as the date step and the summary name it. */
const dateLabel = (day: string) => DAY_MONTH_YEAR.format(new Date(`${day}T12:00:00`));

/** The date step's answer: a main session so many years ahead (0 = "W tym roku"), or a day of the student's own. */
type DateChoice = 0 | 1 | 2 | 3 | "other";

/** The ISO day an answer stands for; null before a day of one's own is typed. */
function chosenDay(exam: Exclude<Exam, "exploring">, choice: DateChoice | null, other: string) {
  if (choice === null) return null;
  if (choice === "other") return /^\d{4}-\d{2}-\d{2}$/.test(other) ? other : null;
  return mainSession(exam, choice).date;
}

const SOURCES: Array<{ label: string; icon: IconComponent }> = [
  { label: "Od znajomych", icon: Users },
  { label: "TikTok", icon: TikTokIcon },
  { label: "Instagram", icon: InstagramIcon },
  { label: "X", icon: XIcon },
  { label: "Google", icon: Search },
  { label: "Inne", icon: Ellipsis },
];

const PREPARING = ["Tworzymy profil", "Układamy roadmapę", "Dobieramy pierwsze rekomendacje", "Konfigurujemy środowisko nauki"];

const SAVE_FAILED = "Nie udało się zapisać odpowiedzi. Spróbuj ponownie.";
/** How long the preparation screen and the way to Stripe wait for the save; the finish checks it again and waits longer. */
const SCREEN_SAVE_MS = 8_000;

const STATUS_LABEL: Record<Status, string> = { student: "Uczeń", graduate: "Absolwent" };

const PERIOD_LABEL: Record<Period, string> = { monthly: "miesięcznie", yearly: "rocznie" };
const planName = (plan: PlanTier) => tierPlans.find((candidate) => candidate.id === plan)?.name ?? plan;

/** A plan paid for: its period is null when only the account's plan is known, `pending` while the bank confirms it. */
type Payment = { plan: PlanTier; period: Period | null; pending: boolean };

/** The chapters an exam covers, with their topics. */
const chaptersIn = (scope: Parameters<typeof inScope>[1]) =>
  CHAPTERS.map((chapter) => ({ ...chapter, topics: chapter.topics.filter((topic) => inScope(topic, scope) && !topic.exams.every((tag) => tag === "mu")) })).filter((chapter) => chapter.topics.length > 0);

/** What a save would write, to tell whether anything changed since the last one. */
const fingerprintOf = (v: { firstName: string; lastName: string; age: string; status: Status; exam: Exam; level: Level; extendedSubject: SubjectId | null; dateChoice: DateChoice | null; otherDate: string; confidence: Confidence | null; known: string[]; source: string | null; reminders: { push: boolean; email: boolean }; avatar: string | null }) =>
  JSON.stringify([v.firstName, v.lastName, v.age, v.status, v.exam, v.level, v.extendedSubject, v.dateChoice, v.otherDate, v.confidence, v.known, v.source, v.reminders, v.avatar]);

/** "1 rok", "2 lata", "5 lat", "22 lata". */
function years(value: number) {
  if (value === 1) return "rok";
  const tens = value % 100;
  const ones = value % 10;
  return ones >= 2 && ones <= 4 && (tens < 12 || tens > 14) ? "lata" : "lat";
}

/** "pon–pt o 18:00" — the reminder schedule from Settings' defaults. */
function scheduleLabel(days: number[], time: string) {
  const sorted = [...days].sort();
  const span = sorted.length === 7 ? "codziennie" : sorted.join() === "1,2,3,4,5" ? "pon–pt" : `${sorted.length} dni w tygodniu`;
  return `${span} o ${time}`;
}

/** The steps that apply to these answers, in order: the level and extended subject only for the matura, no date while still choosing. */
/** The answers a draft keeps, from the onboarding's own values: never the name, the e-mail or the age (L4), a bad date left out. */
function toDraftAnswers(v: Omit<Required<DraftAnswers>, "otherDate"> & { otherDate: string }): DraftAnswers {
  return { ...v, otherDate: /^\d{4}-\d{2}-\d{2}$/.test(v.otherDate) ? v.otherDate : "" };
}

function pathTo(target: Step, a: { exam: Exam; level: Level }): Step[] {
  const applies = (candidate: Step) =>
    (candidate !== "level" || a.exam === "matura") && (candidate !== "subject" || (a.exam === "matura" && a.level === "extended")) && (candidate !== "date" || a.exam !== "exploring");
  const end = STEPS.indexOf(target);
  return STEPS.slice(0, end + 1).filter(applies);
}

export function OnboardingView({
  resume,
  checkout,
  finished = false,
  shared: sharedWaiting = false,
}: {
  /** A signed-in account's saved onboarding (E4 state 3), read on the server; absent for the dev tool student. */
  resume?: { id: string; firstName: string; draft: OnboardingDraft | null };
  /** Back from Stripe Checkout (E4c): a sandbox session id to confirm, or "cancel". Checked on the server page. */
  checkout?: string;
  /** The account's onboarding was saved before (PAY7): its answers are the server's, shown but never written over with this page's defaults. */
  finished?: boolean;
  /** A shared training was opened before signing in (/t/<code>): the last step leads to it. */
  shared?: boolean;
} = {}) {
  const router = useDashboardRouter();
  const state = useDashboardState();
  const { settings } = state;
  // The signed-in address from the server (F2): never a demo value; null when unknown.
  const email = useAccountEmail();
  const reduce = useReducedMotion();
  // What the draft holds, read once: the first paint is already the step it resumes at.
  // A draft saved at the old full-page passkey step (before 6 Dec 2026) opens on the plan, where the passkey popup now sits.
  const [saved] = useState(() => {
    if (!resume?.draft) return null;
    const own = (at: DraftStep) => (at === "passkey" ? "plan" : at);
    return { answers: resume.draft.answers, at: own(resumeAt(resume.draft)), then: own(continueAt(resume.draft)) };
  });
  const a: DraftAnswers = saved?.answers ?? {};

  // Back from Stripe (E4c): a paid return opens on the preparation screen, which confirms it; a cancelled one on the plan step.
  const [returning] = useState(() => ((saved || finished) && checkout && checkout !== "cancel" ? checkout : null));
  const opening: Step | null = saved || finished ? (returning ? "preparing" : checkout === "cancel" || !saved ? "plan" : saved.at) : null;
  const [step, setStep] = useState<Step>(opening ?? "welcome");
  /** The step this visit opened on. */
  const [firstStep] = useState(step);
  const reached = useRef(new Set<Step>(finished ? ["plan"] : saved ? pathTo(returning ? "plan" : opening!, { exam: a.exam ?? "matura", level: a.level ?? "basic" }) : ["welcome"]));
  /** Resumed on the profile step: the step the student had reached, where "Dalej" goes. Null once it went there, or with nothing to go back to. */
  const [resumeTo, setResumeTo] = useState(opening === "profile" && saved && saved.then !== "profile" ? saved.then : null);
  /** Set when a step was opened from the summary: finishing it goes back there. */
  const [editing, setEditing] = useState(false);
  /** The finish celebrates on arrival from "preparing", not on returns from the summary's "Zmień". */
  const [celebrate, setCelebrate] = useState(false);

  const [firstName, setFirstName] = useState(saved ? (resume?.firstName ?? "") : "");
  // Back from Stripe: what the draft never holds, kept by this tab (PAY7). The step shown doesn't use it, so the first paint is the server's.
  const [kept] = useState(() => (resume && saved && checkout ? keptProfile(resume.id) : null));
  const [lastName, setLastName] = useState(kept?.lastName ?? "");
  /** Set once the student types in the surname's field: only then does an empty one clear a saved surname (23 Dec 2026). */
  const surnameTouched = useRef(false);
  const [age, setAge] = useState(kept?.age ?? "");
  const [avatar, setAvatar] = useState<string | null>(kept?.avatar ?? null);
  const [status, setStatus] = useState<Status>(a.status ?? "student");
  const [exam, setExam] = useState<Exam>(a.exam ?? "matura");
  const [level, setLevel] = useState<Level>(a.level ?? "basic");
  // The subject sat at the extended level (D2): asked only for the Matura at the extended level.
  const [extendedSubject, setExtendedSubject] = useState<SubjectId | null>(a.extendedSubject ?? null);
  const extended = exam === "matura" && level === "extended";
  // The date step's answer (null before it is given) and, for "Inny termin", the day typed.
  const [dateChoice, setDateChoice] = useState<DateChoice | null>(a.dateChoice ?? null);
  const [otherDate, setOtherDate] = useState(a.otherDate ?? "");
  const when = exam === "exploring" ? null : chosenDay(exam, dateChoice, otherDate);
  const [confidence, setConfidence] = useState<Confidence | null>(a.confidence ?? null);
  const [known, setKnown] = useState<string[]>(a.known ?? []);
  const [source, setSource] = useState<string | null>(a.source ?? null);
  const [reminders, setReminders] = useState(a.reminders ?? { push: false, email: false });
  // Push: asking the browser, the popup after a dismissed or blocked prompt, a subscribe that failed after "granted".
  const [pushAsking, setPushAsking] = useState(false);
  const [pushBlocked, setPushBlocked] = useState<"default" | "denied" | null>(null);
  const [pushFailed, setPushFailed] = useState(false);
  const [passkey, setPasskey] = useState<PasskeyState>("none");
  /** The passkey popup (F2: replaces the full-page step), over the plan step right after the reminders, or from the summary. */
  const [passkeyOpen, setPasskeyOpen] = useState(false);
  const { account } = useAccount();
  const [plan, setPlanChoice] = useState<PlanTier>(a.plan ?? "free");
  const [period, setPeriod] = useState<Period>(a.period ?? "monthly");

  const go = useCallback((next: Step, { replace = false }: { replace?: boolean } = {}) => {
    reached.current.add(next);
    setStep(next);
    window.history[replace ? "replaceState" : "pushState"](null, "", next === "welcome" ? window.location.pathname : `?krok=${next}`);
    window.scrollTo({ top: 0 });
  }, []);

  // Back and Forward move between the steps already seen. Without a saved
  // draft a reload or a shared link starts at the welcome; with one, the
  // steps before the resumed one are put back into the history, so Back
  // walks through them as if they had just been answered.
  useEffect(() => {
    // The address from Stripe stays until the payment is confirmed, so a reload meanwhile confirms it again (PAY7).
    const here = returning ? `?checkout=${returning}` : null;
    window.history.replaceState(null, "", finished ? (here ?? "?krok=plan") : window.location.pathname);
    if (!finished) for (const seen of reached.current) if (seen !== "welcome") window.history.pushState(null, "", `?krok=${seen}`);
    if (here && !finished) window.history.pushState(null, "", here);
    const onPop = () => {
      const params = new URLSearchParams(window.location.search);
      if (params.has("checkout")) return;
      const param = params.get("krok") ?? "welcome";
      if (isStep(param) && reached.current.has(param) && param !== "preparing") {
        setStep(param);
        setPushBlocked(null);
        window.scrollTo({ top: 0 });
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [finished, returning]);

  // A signed-in account's onboarding saves as it goes (E4 state 3): the step and the answers, never the name (its own
  // column) or the e-mail, a beat after the last change. The database clears it once the onboarding is finished.
  const savedName = useRef(resume?.firstName ?? "");
  /** The answers as the account has them (their fingerprint); null before the server accepted or gave them. */
  const savedAs = useRef<string | null>(null);
  /** The answers last handed to the sync, accepted or not. */
  const sentAs = useRef<string | null>(null);
  useEffect(() => {
    // Once the onboarding is saved there is no draft.
    if (!resume || finished || savedAs.current !== null || !(DRAFT_STEPS as readonly string[]).includes(step)) return;
    const timer = window.setTimeout(() => {
      const answers = toDraftAnswers({ status, exam, level, extendedSubject, dateChoice, otherDate, confidence, known, source, reminders, plan, period });
      const ops: MeOp[] = [{ op: "onboardingDraft", draft: { step: step === "profile" && resumeTo ? resumeTo : (step as DraftStep), answers } }];
      const name = tidyName(firstName).slice(0, 40);
      if (isPersonName(name) && name !== savedName.current) {
        ops.unshift({ op: "profile", firstName: name });
        savedName.current = name;
      }
      // Through the sync's outbox (E8), so offline it waits; without a server copy here, sent as before.
      if (!sendOps(ops)) void fetch("/api/dashboard/me", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ops }), keepalive: true }).catch(() => undefined);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [resume, finished, step, resumeTo, firstName, age, status, exam, level, extendedSubject, dateChoice, otherDate, confidence, known, source, reminders, plan, period]);

  /** The step after `from`: the flow's order, or straight back to the summary when editing from it. */
  const advance = (from: Step, next: Step) => {
    // Changing the exam from the summary walks through what depends on it (level, the extended subject, date) before going back.
    const chained = (from === "exam" && (next === "level" || next === "date")) || (from === "level" && (next === "subject" || next === "date")) || (from === "subject" && next === "date");
    if (editing && !chained) {
      setEditing(false);
      go("ready");
      return;
    }
    go(next);
  };

  /** From the profile step: on to the exam, or, resumed, to the step reached before, with the ones between put into the history so Back walks through them. */
  const leaveProfile = () => {
    if (!resumeTo) return advance("profile", "exam");
    const path = pathTo(resumeTo, { exam, level });
    for (const seen of path.slice(path.indexOf("profile") + 1, -1)) {
      reached.current.add(seen);
      window.history.pushState(null, "", `?krok=${seen}`);
    }
    setResumeTo(null);
    go(resumeTo);
  };

  const edit = (target: Step) => {
    setEditing(true);
    setCelebrate(false);
    setFinishFailed(false);
    go(target);
  };

  const scope = useMemo(() => ({ exam, level, extendedSubject: extended ? extendedSubject : null, subjects: [...SUBJECT_IDS] }), [exam, level, extended, extendedSubject]);
  const chapters = useMemo(() => chaptersIn(scope), [scope]);
  // A chapter that falls out of scope (an exam changed from the summary) drops out of the answer too.
  const knownInScope = known.filter((id) => chapters.some((chapter) => chapter.id === id));

  const ageNumber = Number(age);
  const ageValid = age.trim() !== "" && Number.isInteger(ageNumber) && ageNumber >= AGE.min && ageNumber <= AGE.max;
  const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();

  /*
   * Everything the onboarding gathered goes to the account in ONE save (E4c): the answers and the account's status and
   * photo in the same tick, so the store's sync sends them as one request. It runs on the preparation screen, and
   * again at the finish only if something was changed from the summary since.
   */
  const fingerprint = () => fingerprintOf({ firstName, lastName, age, status, exam, level, extendedSubject, dateChoice, otherDate, confidence, known, source, reminders, avatar });
  /** Whether the account's own answers are on this page: always, except back from Stripe after the onboarding was saved, until they are read. */
  const [answersKnown, setAnswersKnown] = useState(!finished);
  const unsaved = () => (savedAs.current === null ? !finished : savedAs.current !== fingerprint());
  const commitAnswers = (pending: boolean) => {
    completeOnboarding({
      firstName: tidyName(firstName),
      // The profile step can't be passed without an age: with none, this page never had the surname or the age.
      // Nor does an empty field nobody touched say there is none: after a reload it opens empty over a saved surname.
      lastName: ageValid && (lastName.trim() || surnameTouched.current) ? tidyName(lastName) : undefined,
      age: ageValid ? ageNumber : undefined,
      exam,
      level,
      extendedSubject: extended ? extendedSubject : null,
      subjects: [...SUBJECT_IDS],
      confidence: confidence ?? 1,
      examDate: exam === "exploring" ? null : (when ?? mainSession(exam, 0).date),
      knownTopics: chapters.filter((chapter) => knownInScope.includes(chapter.id)).flatMap((chapter) => chapter.topics.map((topic) => topic.id)),
      source,
      reminders,
    }, { pending });
    updateAccount({ status, ...(avatar ? { avatar } : {}) });
  };
  /** True once the account has the answers. Only then does the student go on to the panel, which would send them back here (E4). */
  const saveAll = async (timeoutMs?: number) => {
    const print = fingerprint();
    if (!(await save(print, timeoutMs))) return false;
    savedAs.current = print;
    dropKeptProfile();
    return true;
  };
  /**
   * The same save before the browser leaves for Stripe (23 Dec 2026), the onboarding still pending: a student who pays and
   * closes the window has everything on the account. The photo has its own request, so it is waited for too; one the
   * server didn't take is said once and never keeps anyone from paying.
   */
  const photoFailed = useRef<string | null>(null);
  const saveBeforePayment = async () => {
    if (!(await save(`pending ${fingerprint()}`, SCREEN_SAVE_MS, true))) return false;
    if (!avatar?.startsWith("data:") || (await avatarSaved(avatar, SCREEN_SAVE_MS)) || photoFailed.current === avatar) return true;
    photoFailed.current = avatar;
    return false;
  };
  const save = (print: string, timeoutMs?: number, pending = false) =>
    saveAnswers(
      () => {
        sentAs.current = print;
        commitAnswers(pending);
      },
      { changed: sentAs.current !== print, account: Boolean(resume), pending, timeoutMs },
    );

  /** An onboarding saved before (PAY7): its answers read from the account, for the summary and its "Zmień". */
  const readSaved = () => {
    const account = getState();
    const own = account.profiles.find((candidate) => candidate.id === account.activeProfileId);
    if (account.onboarding === "pending" || !own) return;
    const prefs = account.topicPrefs[own.id] ?? {};
    const answers = {
      firstName: account.profile.firstName,
      lastName: account.profile.lastName,
      age: account.profile.age ? String(account.profile.age) : "",
      status: account.profile.status ?? "student",
      exam: own.exam as Exam,
      level: own.level,
      extendedSubject: own.extendedSubject ?? null,
      dateChoice: "other" as DateChoice,
      otherDate: own.examDate,
      confidence: own.confidence,
      known: chaptersIn({ exam: own.exam, level: own.level, extendedSubject: own.extendedSubject ?? null, subjects: own.subjects })
        .filter((chapter) => chapter.topics.every((topic) => prefs[topic.id]?.familiar))
        .map((chapter) => chapter.id),
      source: account.profile.source ?? null,
      reminders: { push: account.settings.reminders.push, email: account.settings.reminders.email },
      avatar: account.profile.avatar ?? null,
    };
    setFirstName(answers.firstName);
    setLastName(answers.lastName);
    setAge(answers.age);
    setStatus(answers.status);
    setExam(answers.exam);
    setLevel(answers.level);
    setExtendedSubject(answers.extendedSubject);
    setDateChoice(answers.dateChoice);
    setOtherDate(answers.otherDate);
    setConfidence(answers.confidence);
    setKnown(answers.known);
    setSource(answers.source);
    setReminders(answers.reminders);
    setAvatar(answers.avatar);
    savedAs.current = fingerprintOf(answers);
    setAnswersKnown(true);
  };

  // Back from Stripe: what the server confirmed (E4c). "pending" (BLIK, a transfer) waits for the bank.
  const [confirmed, setConfirmed] = useState<Payment | null>(null);
  // Paid, but never came back here (the tab closed on Stripe's page): the account's own plan says so (PAY7).
  const sync = useSyncStatus();
  const paid: Payment | null = confirmed ?? (resume && sync === "server" && state.plan !== "free" ? { plan: state.plan, period: null, pending: false } : null);
  const paidLine = paid ? (paid.pending ? `Płatność w toku. Plan ${planName(paid.plan)} włączy się po jej potwierdzeniu.` : `Płatność przyjęta. Masz plan ${planName(paid.plan)}.`) : null;
  /** Paid, the window closed, opened again: said above the first step shown (23 Dec 2026). Back from Stripe, the loading screen and the finish say it. */
  const paidBefore = !returning && !editing && step === firstStep && step !== "plan" ? paidLine : null;
  /** Why the payment isn't confirmed: Stripe says it wasn't paid, or nobody could tell. */
  const [issue, setIssue] = useState<"refused" | "unknown" | null>(null);
  const [attempt, setAttempt] = useState(0);
  /** The preparation screen's work: the checkout confirmed (when back from Stripe), then the one save. False when the payment isn't confirmed. */
  const prepare = async () => {
    if (returning && !confirmed) {
      const result = await confirmPayment(returning);
      if (result.status === "ended" && finished) {
        // An old address opened again: nothing to confirm any more.
        window.location.replace("/dashboard");
        return new Promise<boolean>(() => {});
      }
      if (result.status !== "paid" && result.status !== "pending") {
        setIssue(result.status === "unknown" ? "unknown" : "refused");
        return false;
      }
      setConfirmed({ plan: result.plan, period: result.period, pending: result.status === "pending" });
      if (result.status === "paid") clearCheckoutOpened();
      // The account's first read may have started before the payment was stored: the plan is read once more after it, so Start never opens on Free.
      await Promise.race([startSync().then(syncPlan), new Promise((resolve) => setTimeout(resolve, 10_000))]);
    }
    if (finished && savedAs.current === null) {
      await Promise.race([startSync(), new Promise((resolve) => setTimeout(resolve, 10_000))]);
      readSaved();
    } else if (unsaved()) await saveAll(SCREEN_SAVE_MS);
    return true;
  };
  /** On to the panel with the payment still unknown: the next read of the plan asks Stripe again. */
  const leaveUnconfirmed = async () => {
    if (unsaved() && !(await saveAll())) return false;
    void syncAgain().then(syncPlan);
    router.push("/dashboard");
    return true;
  };

  /*
   * A paid plan picked opens Stripe Checkout (E4c), once the account has every answer, or says why it didn't and stays on
   * this step: it is never accepted without a payment (23 Dec 2026). The draft is saved at this step with this pick too,
   * so a cancelled payment resumes here.
   */
  const [checkoutBusy, setCheckoutBusy] = useState<PlanTier | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  /** Paid already, but the plan couldn't be read (a 409): null, or whether "Sprawdź ponownie" is asking now. */
  const [recheck, setRecheck] = useState<"offered" | "running" | null>(null);
  const recheckPlan = async () => {
    setRecheck("running");
    await syncAgain();
    await syncPlan();
    const found = getState().plan !== "free";
    if (found) setCheckoutError(null);
    // Found: the plan step moves on by itself.
    setRecheck(found ? null : "offered");
  };
  const startCheckout = async (picked: PlanTier) => {
    setCheckoutBusy(picked);
    setCheckoutError(null);
    setRecheck(null);
    const failed = "Nie udało się otworzyć płatności. Spróbuj ponownie.";
    try {
      // Saved already (the finish's "Zmień", or Back from it): no draft, only what changed since goes to the account (PAY7).
      const isSaved = finished || savedAs.current !== null;
      const answersSaved = isSaved ? !unsaved() || (await saveAll(SCREEN_SAVE_MS)) : await saveBeforePayment();
      const draft = { step: "plan" as DraftStep, answers: toDraftAnswers({ status, exam, level, extendedSubject, dateChoice, otherDate, confidence, known, source, reminders, plan: picked, period }) };
      // The dev tool student keeps no draft.
      const draftSaved = !answersSaved || isSaved || !resume || (await fetch("/api/dashboard/me", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ops: [{ op: "onboardingDraft", draft }] satisfies MeOp[] }) })).ok;
      if (!answersSaved || !draftSaved) {
        setCheckoutError(SAVE_FAILED);
        setCheckoutBusy(null);
        return;
      }
      const response = await fetch("/api/stripe/create-checkout-session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan: picked, period, from: "onboarding" }) });
      const body = (await response.json().catch(() => null)) as { url?: unknown; error?: unknown; owner?: unknown } | null;
      if (response.ok && typeof body?.url === "string") {
        markCheckoutOpened();
        if (resume && !isSaved) keepProfile(resume.id, { lastName, age, avatar });
        window.location.assign(body.url);
        return;
      }
      if (response.status === 409) {
        // Paid already, and this page didn't know: the plan is read again, and the plan step moves on by itself.
        await syncAgain();
        await syncPlan();
        if (getState().plan !== "free") return setCheckoutBusy(null);
        if (body?.owner === "user") setRecheck("offered");
      }
      setCheckoutError(typeof body?.error === "string" ? body.error : failed);
    } catch {
      setCheckoutError(failed);
    }
    setCheckoutBusy(null);
  };
  // Back to this page from Stripe with the browser's Back (a restored page): the button spins no more.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => event.persisted && setCheckoutBusy(null);
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  // Paid already: the plan step has nothing to ask, and no second checkout can open from it (PAY7).
  const skipPlan = step === "plan" && paid !== null && checkoutBusy === null;
  useEffect(() => {
    if (skipPlan) go(finished || savedAs.current !== null ? "ready" : "preparing", { replace: true });
  }, [skipPlan, finished, go]);

  const [finishing, setFinishing] = useState(false);
  const [finishFailed, setFinishFailed] = useState(false);
  const finish = async () => {
    if (finishing) return;
    setFinishing(true);
    setFinishFailed(false);
    if (unsaved() && !(await saveAll())) {
      setFinishing(false);
      setFinishFailed(true);
      return;
    }
    // A share link opened before the onboarding opens first, in the builder. One opened before signing in waits in a cookie only the server reads: a full load.
    if (sharedWaiting) return window.location.assign("/dashboard/enter");
    const shared = takePendingShare();
    router.push(shared ? `/dashboard/training/new?t=${shared}` : "/dashboard");
  };

  /**
   * The reminders' answer is saved to the account at once (the store writes through to it), then the passkey step,
   * unless the account already has a passkey. Offering it closes Start's one-time passkey announcement for good.
   */
  const chooseReminders = (picked: { push: boolean; email: boolean }) => {
    setReminders(picked);
    setNotification("reminders", "push", picked.push);
    setNotification("reminders", "email", picked.email);
    if (editing) return advance("reminders", "plan");
    go("plan");
    // The passkey popup comes up over the plan (F2), unless the account already has a key; it is offered once.
    if (account?.passkeys.length) {
      setPasskey("existing");
      finishPasskeyPrompt(false);
    } else setPasskeyOpen(true);
  };

  /** Push, from the student's click (the card's "Włącz" or the popup's "Zezwól"): granted goes straight on. */
  const pickPush = () => {
    setPushFailed(false);
    setPushAsking(true);
    void requestPush().then((outcome: PushOutcome) => {
      setPushAsking(false);
      if (outcome === "on") {
        setPushBlocked(null);
        chooseReminders({ push: true, email: false });
      } else if (outcome === "default" || outcome === "denied") setPushBlocked(outcome);
      else {
        setPushBlocked(null);
        setPushFailed(outcome === "failed");
      }
    });
  };

  return (
    <Frame email={email} pinHint={step !== "plan"} onBack={step === "welcome" || step === "preparing" || (finished && !editing) ? undefined : () => window.history.back()}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} exit={{ opacity: 0, y: -6 }} transition={{ duration: reduce ? 0 : 0.18, ease: "easeIn" }}>
          {paidBefore ? (
            <p role="status" className="mb-6 text-pretty text-center text-base font-medium text-midnight-ink">
              {paidBefore}
            </p>
          ) : null}
          {step === "welcome" ? <WelcomeStep onNext={() => go("profile")} /> : null}

          {step === "profile" ? (
            <ProfileStep
              email={email ?? ""}
              firstName={firstName}
              onFirstName={setFirstName}
              lastName={lastName}
              onLastName={(value) => {
                surnameTouched.current = true;
                setLastName(value);
              }}
              age={age}
              onAge={setAge}
              ageValid={ageValid}
              avatar={avatar}
              onAvatar={setAvatar}
              status={status}
              onStatus={setStatus}
              onNext={leaveProfile}
            />
          ) : null}

          {step === "exam" ? (
            <ExamStep
              suggested={examForAge(ageValid ? ageNumber : null)}
              onPick={(picked) => {
                if (picked !== exam) {
                  setDateChoice(null);
                  setOtherDate("");
                }
                setExam(picked);
                advance("exam", picked === "matura" ? "level" : picked === "e8" ? "date" : "confidence");
              }}
            />
          ) : null}

          {step === "level" ? (
            <LevelStep
              onPick={(picked) => {
                setLevel(picked);
                advance("level", exam === "matura" && picked === "extended" ? "subject" : "date");
              }}
            />
          ) : null}

          {step === "subject" && extended ? (
            <SubjectStep
              onPick={(picked) => {
                setExtendedSubject(picked);
                advance("subject", "date");
              }}
            />
          ) : null}

          {step === "date" && exam !== "exploring" ? <DateStep exam={exam} choice={dateChoice} onChoice={setDateChoice} other={otherDate} onOther={setOtherDate} onNext={() => advance("date", "confidence")} /> : null}

          {step === "confidence" ? <ConfidenceStep value={confidence} onChange={setConfidence} onNext={() => advance("confidence", "topics")} /> : null}

          {step === "topics" ? (
            <TopicsStep
              chapters={chapters}
              value={knownInScope}
              onToggle={(id) => setKnown((current) => (current.includes(id) ? current.filter((candidate) => candidate !== id) : [...current, id]))}
              onNext={() => advance("topics", "source")}
              onSkip={() => {
                setKnown([]);
                advance("topics", "source");
              }}
            />
          ) : null}

          {step === "source" ? (
            <SourceStep
              value={source}
              onPick={(picked) => {
                setSource(picked);
                advance("source", "reminders");
              }}
            />
          ) : null}

          {step === "reminders" ? (
            <RemindersStep
              email={email}
              schedule={scheduleLabel(settings.reminders.days, settings.reminders.time)}
              asking={pushAsking}
              failed={pushFailed}
              onPush={pickPush}
              onPick={chooseReminders}
            />
          ) : null}

          {step === "plan" ? (
            <PlanStep
              recommended={exam === "matura" && level === "extended" ? "max" : "pro"}
              period={period}
              onPeriod={setPeriod}
              busy={checkoutBusy}
              error={checkoutError}
              onRecheck={recheck ? () => void recheckPlan() : undefined}
              rechecking={recheck === "running"}
              onPick={(picked) => {
                setPlanChoice(picked);
                if (picked !== "free") void startCheckout(picked);
                else if (editing) advance("plan", "ready");
                else go("preparing");
              }}
            />
          ) : null}

          {step === "preparing" ? <PreparingStep
              key={attempt}
              confirming={!!returning}
              payment={confirmed ? `${confirmed.pending ? "Płatność rozpoczęta" : "Płatność przyjęta"}: plan ${planName(confirmed.plan)}` : null}
              issue={issue}
              work={prepare}
              onBack={() => {
                setIssue(null);
                go("plan", { replace: true });
              }}
              onRetry={() => {
                setIssue(null);
                setAttempt((value) => value + 1);
              }}
              onLeave={leaveUnconfirmed}
              onDone={() => {
                setCelebrate(true);
                go("ready", { replace: true });
              }}
            /> : null}

          {step === "ready" ? (
            <ReadyStep
              name={fullName}
              avatar={avatar}
              seed={email ?? fullName}
              celebrate={celebrate}
              payment={paidLine}
              rows={[
                // Not read (offline): the account's answers are left out rather than shown wrong.
                ...(answersKnown ? [
                { icon: User, title: "Profil", value: [fullName, ageValid ? `${ageNumber} ${years(ageNumber)}` : null, STATUS_LABEL[status]].filter(Boolean).join(" · "), cta: "Zmień", onClick: () => edit("profile") },
                { icon: GraduationCap, title: "Egzamin", value: [extended ? "Matura rozszerzona" : examName({ exam, level }), extended && extendedSubject ? SUBJECT_DATA[extendedSubject].name.toLowerCase() : null, when ? dateLabel(when) : null].filter(Boolean).join(" · "), cta: "Zmień", onClick: () => edit("exam") },
                { icon: SignalHigh, title: "Poziom wiedzy", value: CONFIDENCE[confidence ?? 1].label, cta: "Zmień", onClick: () => edit("confidence") },
                {
                  icon: ListChecks,
                  title: "Znane działy",
                  value: knownInScope.length ? chapters.filter((chapter) => knownInScope.includes(chapter.id)).map((chapter) => chapter.name).join(", ") : "Nie wybrano żadnych tematów",
                  cta: knownInScope.length ? "Zmień" : "Zaznacz",
                  onClick: () => edit("topics"),
                },
                {
                  icon: Bell,
                  title: "Przypomnienia",
                  value: reminders.push || reminders.email ? `${reminders.push ? "Push" : "E-mail"}, ${scheduleLabel(settings.reminders.days, settings.reminders.time)}` : "Wyłączone",
                  cta: reminders.push || reminders.email ? "Zmień" : "Włącz",
                  onClick: () => edit("reminders"),
                },
                { icon: KeyRound, title: "Klucz dostępu", value: passkey === "added" ? "Dodany na tym urządzeniu" : passkey === "existing" ? "Dodany" : "Nie dodano", cta: passkey === "none" ? "Dodaj" : null, onClick: () => setPasskeyOpen(true) },
                ] : []),
                {
                  icon: Wallet,
                  title: "Plan",
                  // The account's own plan, never the one only picked.
                  value: [planName(paid?.plan ?? state.plan), paid?.period && PERIOD_LABEL[paid.period]].filter(Boolean).join(", ") + (paid?.pending ? " · płatność w toku" : ""),
                  // Paid here, the plan is changed in Subskrypcja, not by the onboarding.
                  cta: paid ? null : "Zmień",
                  onClick: () => edit("plan"),
                },
              ]}
              onFinish={() => void finish()}
              finishing={finishing}
              failed={finishFailed}
            />
          ) : null}
        </motion.div>
      </AnimatePresence>
      {passkeyOpen ? (
        <PasskeyAnnouncement
          onClose={(outcome) => {
            setPasskeyOpen(false);
            if (outcome) setPasskey(outcome);
          }}
        />
      ) : null}

      <Dialog
        open={pushBlocked !== null}
        onClose={() => setPushBlocked(null)}
        title="Powiadomienia są wyłączone"
        description={pushBlocked === "denied" ? "Odblokuj powiadomienia w ustawieniach strony w przeglądarce." : undefined}
        className={POINTER}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPushBlocked(null)}>
              Wybierz inną opcję
            </Button>
            <Button onClick={pickPush} disabled={pushAsking} aria-busy={pushAsking}>
              Zezwól
            </Button>
          </>
        }
      />
    </Frame>
  );
}

/* ── The frame ───────────────────────────────────────────────────────────── */

/**
 * dub's onboarding layout: the grid and aurora behind, the logo on top, the
 * step centred between two growing spacers (so it sits optically centred on
 * desktop and scrolls on a phone), and the signed-in hint — in the bottom
 * corners from 768px, a bar at the foot of the page below it.
 *
 * As on dub, the hint and the help button are fixed to the window's bottom
 * corners, so they are in view from the first glance and stay put while a
 * long step (the profile form, the topic list) scrolls under them. The plans
 * are the exception: their cards run the page's full width and would pass
 * under the corners, so there the two sit at the foot of the page instead,
 * in a 96px band of their own, below the last row rather than over it.
 */
function Frame({ email, pinHint = false, onBack, children }: { email: string | null; pinHint?: boolean; /** The step before, through the browser's history (the steps already seen). */ onBack?: () => void; children: React.ReactNode }) {
  return (
    <div className={cn("relative min-h-dvh bg-white", POINTER)}>
      <div aria-hidden className="absolute inset-0 z-0 overflow-clip">
        <PageGrid />
        <PageGlow />
      </div>

      {/* From 768px the step sits in the middle: the logo's row above it and the empty `after` below share what is left. */}
      <div className="relative flex min-h-dvh flex-col overflow-hidden md:pb-24 md:after:flex-1">
        <div className="px-4 pt-4 md:flex-1 md:px-0">
          <div className="relative flex justify-center pt-4">
            {onBack ? (
              <button
                type="button"
                onClick={onBack}
                aria-label="Wstecz"
                className="absolute left-0 top-4 flex size-8 items-center justify-center rounded-lg border border-ash bg-white text-slate shadow-sm outline-none transition-colors hover:bg-paper-mist focus-visible:ring-2 focus-visible:ring-black/50 md:left-5"
              >
                <ArrowLeft className="size-4" strokeWidth={2} aria-hidden />
              </button>
            ) : null}
            <Link href="/" aria-label="Examax — strona główna" className="block rounded-[4px] outline-none focus-visible:ring-2 focus-visible:ring-black/50">
              <Logo className="[&>span]:text-[24px] [&>svg]:h-6" />
            </Link>
          </div>
        </div>

        <div className="px-5 py-8 max-md:flex-1 md:py-16 lg:px-0">{children}</div>

        <div className="md:hidden">
          <SignedInHint email={email} />
        </div>
      </div>

      <div className="hidden md:block">
        <SignedInHint email={email} pinned={pinHint} />
        <div className={cn("bottom-0 right-0 z-40 mb-7 mr-5", pinHint ? "fixed" : "absolute")}>
          <HelpButton />
        </div>
      </div>
    </div>
  );
}

/**
 * "Zalogowano jako …" and the way out (F2, 6 Dec 2026), a few pixels
 * higher than dub's 20px so it clears the page's bottom edge, with "Wyloguj się" beside dub's one button. Both sign out
 * first (lib/dashboard/session.ts `signOutAndLeave`): "Wyloguj się" lands on "/", "Zaloguj się na inne konto" on
 * /login, so a signed-in session never sends the visitor back here. The address is the account's own from the server;
 * unknown, the line isn't shown.
 */
function SignedInHint({ email, pinned = false }: { email: string | null; pinned?: boolean }) {
  const [leaving, setLeaving] = useState<"/" | "/login" | null>(null);
  const leave = (to: "/" | "/login") => {
    if (leaving) return;
    setLeaving(to);
    // The sample account closes instead, as from the account menu (RailMenus.tsx): a real Main session under it stays
    // signed in. Imported here only, so it never reaches the production build.
    if (process.env.NODE_ENV === "development" && document.cookie.split("; ").includes("examax-dev-student=1")) {
      void import("@/lib/dashboard/sampleAccount").then(({ closeSampleAccount }) => closeSampleAccount(to === "/login" ? to : undefined)).catch(() => setLeaving(null));
      return;
    }
    void signOutAndLeave(to);
  };
  const button = "flex h-8 w-fit items-center gap-1.5 rounded-lg border border-ash bg-white px-3 text-xs font-medium text-charcoal shadow-sm outline-none transition-colors hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-black/50 disabled:opacity-60";
  return (
    <div className={cn("w-full border-t border-ash bg-white p-4 md:bottom-0", pinned ? "md:fixed" : "md:absolute", "md:left-0 md:z-40 md:mb-7 md:ml-5 md:w-auto md:border-0 md:bg-transparent md:p-0")}>
      <div className="flex w-full flex-col gap-2">
        {email ? (
          <p className="text-xs text-steel">
            Zalogowano jako <b className="break-all font-semibold text-graphite">{email}</b>
          </p>
        ) : null}
        <div className="flex items-center justify-between gap-2 md:justify-start">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={button} disabled={leaving !== null} aria-busy={leaving === "/login"} onClick={() => leave("/login")}>
              {leaving === "/login" ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
              Zaloguj się na inne konto
            </button>
            <button type="button" className={button} disabled={leaving !== null} aria-busy={leaving === "/"} onClick={() => leave("/")}>
              {leaving === "/" ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
              Wyloguj się
            </button>
          </div>
          <span className="md:hidden">
            <HelpButton />
          </span>
        </div>
      </div>
    </div>
  );
}

function HelpButton() {
  return (
    <Link
      href="/contact/support"
      target="_blank"
      aria-label="Pomoc"
      className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-ash bg-white text-slate shadow-sm outline-none transition-colors hover:bg-paper-mist focus-visible:ring-2 focus-visible:ring-black/50"
    >
      <CircleQuestionMark className="size-5" strokeWidth={2} aria-hidden />
    </Link>
  );
}

/* ── Shared pieces ───────────────────────────────────────────────────────── */

/**
 * One step: the question at 20px, one grey line under
 * it and the answer below, in a 430px column unless the step needs more. As
 * on dub's partner onboarding, the heading rises first and the answer a beat
 * after it.
 */
function StepPage({
  title,
  description,
  className,
  roomy = false,
  focusTitle = true,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  className?: string;
  /** More air between the heading, its line and the answer — the welcome's. */
  roomy?: boolean;
  /** Off where a field takes the focus itself. */
  focusTitle?: boolean;
  children: React.ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusTitle) heading.current?.focus({ preventScroll: true });
  }, [focusTitle]);
  return (
    <div className={cn("mx-auto w-full max-w-[430px]", className)}>
      <div className="animate-slide-up-fade flex w-full flex-col items-center [--offset:8px]">
        <h1 ref={heading} tabIndex={-1} className="text-balance text-center text-xl font-semibold text-midnight-ink outline-none">
          {title}
        </h1>
        {description ? <div className={cn("text-balance text-center text-base text-fog", roomy ? "mt-3 max-w-[460px]" : "mt-2")}>{description}</div> : null}
      </div>
      <div className={cn("animate-slide-up-fade w-full [--delay:120ms] [--offset:10px]", roomy ? "mt-10" : "mt-8")}>{children}</div>
    </div>
  );
}

/** A quiet text button under the step (also under a practice's question). */
export function LaterButton({ onClick, disabled, className, children }: { onClick: () => void; disabled?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn("mx-auto flex w-fit rounded-md text-center text-sm font-medium text-fog outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50 disabled:pointer-events-none", className)}
    >
      {children}
    </button>
  );
}

/** The primary button with an arrow that steps forward and grows a little on hover. */
function ArrowButton({ size = "lg", variant = "primary", className, children, ...props }: { size?: "md" | "lg"; variant?: "primary" | "secondary"; className?: string; children: React.ReactNode } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children">) {
  return (
    <Button size={size} variant={variant} className={cn("group w-full", className)} {...props}>
      {children}
      <ArrowRight className="size-4 transition-transform duration-200 ease-out group-hover:translate-x-0.5 group-hover:scale-110 group-disabled:translate-x-0 group-disabled:scale-100" strokeWidth={2} aria-hidden />
    </Button>
  );
}

/** dub's onboarding inputs: a neutral-300 hairline, darkening on focus. */
const INPUT_TONE = "border-smoke hover:border-pebble focus-visible:border-steel";

/* ── Welcome ─────────────────────────────────────────────────────────────── */

/** The first screen: the question and the way in, with more air between them than the other steps. */
function WelcomeStep({ onNext }: { onNext: () => void }) {
  return (
    <StepPage roomy title="Skonfigurujmy Twój Examax" description="Odpowiedz na kilka krótkich pytań. Przygotujemy Twój panel, roadmapę i pierwsze rekomendacje.">
      <Button size="lg" className="w-full" autoFocus onClick={onNext}>
        Dalej
      </Button>
    </StepPage>
  );
}

/* ── Profile ─────────────────────────────────────────────────────────────── */

/** The dub-style default picture: a neon gradient, picked from the address so it is the same each time. */
const NEON: Array<[string, string]> = [
  ["#22d3ee", "#6366f1"],
  ["#a3e635", "#22c55e"],
  ["#f472b6", "#8b5cf6"],
  ["#facc15", "#f97316"],
  ["#38bdf8", "#2563eb"],
  ["#fb7185", "#f59e0b"],
];

function neonFor(seed: string) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return NEON[hash % NEON.length];
}

function NeonAvatar({ seed, className }: { seed: string; className?: string }) {
  const [from, to] = neonFor(seed);
  return (
    <span aria-hidden className={cn("flex items-center justify-center rounded-full", className)} style={{ background: `radial-gradient(120% 120% at 25% 20%, ${from} 0%, ${to} 70%)` }}>
      <User className="size-1/3 text-white/85 transition-opacity duration-150 group-hover:opacity-0 group-focus-visible:opacity-0" strokeWidth={2} />
    </span>
  );
}

/**
 * dub's "Create your partner profile" (firstStepAfterContinue), with
 * Examax's questions: name, age, the profile picture beside its two grey
 * lines, and the profile type in dub's segmented control with its note.
 */
function ProfileStep({
  email,
  firstName,
  onFirstName,
  lastName,
  onLastName,
  age,
  onAge,
  ageValid,
  avatar,
  onAvatar,
  status,
  onStatus,
  onNext,
}: {
  email: string;
  firstName: string;
  onFirstName: (value: string) => void;
  lastName: string;
  onLastName: (value: string) => void;
  age: string;
  onAge: (value: string) => void;
  ageValid: boolean;
  avatar: string | null;
  onAvatar: (value: string | null) => void;
  status: Status;
  onStatus: (value: Status) => void;
  onNext: () => void;
}) {
  const id = useId();
  const file = useRef<HTMLInputElement>(null);
  const firstInput = useRef<HTMLInputElement>(null);
  const lastInput = useRef<HTMLInputElement>(null);
  const firstWrong = firstName.trim() !== "" && !isPersonName(firstName);
  const lastWrong = lastName.trim() !== "" && !isPersonName(lastName);
  const [pictureError, setPictureError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  // The age as it stood when typing last paused (or the field lost focus):
  // a wrong one is only called out then, never mid-number.
  const [settledAge, setSettledAge] = useState(age);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettledAge(age), 600);
    return () => window.clearTimeout(timer);
  }, [age]);
  const ageError = age.trim() !== "" && settledAge === age && !ageValid;

  const pick = async (picked: File | undefined) => {
    if (!picked) return;
    try {
      onAvatar(await avatarFromFile(picked));
      setPictureError(null);
    } catch (error) {
      setPictureError(error instanceof AvatarError ? error.message : AVATAR_ERRORS.unreadable);
    }
  };

  return (
    <StepPage title="Utwórz swój profil" focusTitle={false}>
      <form
        className="flex w-full flex-col gap-6 text-left"
        onSubmit={(event) => {
          event.preventDefault();
          if (firstWrong || !firstName.trim()) return firstInput.current?.focus();
          if (lastWrong) return lastInput.current?.focus();
          if (ageValid) onNext();
        }}
      >
        <NameField ref={firstInput} id={`${id}-first-name`} kind="first" value={firstName} onValue={onFirstName} wrong={firstWrong} tone={INPUT_TONE} autoFocus required maxLength={40} placeholder="Jan" />
        <NameField ref={lastInput} id={`${id}-last-name`} kind="last" value={lastName} onValue={onLastName} wrong={lastWrong} tone={INPUT_TONE} maxLength={40} placeholder="Kowalski" />

        <Field label="Wiek" htmlFor={`${id}-age`} error={ageError ? "Wpisz prawidłowy wiek." : null} hint={ageValid ? (examForAge(Number(age)) === "e8" ? "Pewnie przygotowujesz się do egzaminu ósmoklasisty." : examForAge(Number(age)) === "matura" ? "Pewnie przygotowujesz się do matury." : undefined) : undefined}>
          <input
            id={`${id}-age`}
            inputMode="numeric"
            autoComplete="off"
            maxLength={3}
            placeholder="Wpisz swój wiek"
            value={age}
            aria-invalid={ageError}
            onChange={(event) => onAge(event.target.value.replace(/\D/g, ""))}
            onBlur={() => setSettledAge(age)}
            className={field({ size: "h-10 w-full px-3 text-sm tabular-nums", tone: ageError ? "border-alert-red focus-visible:border-alert-red" : INPUT_TONE })}
          />
        </Field>

        <div>
          <span className="flex items-baseline gap-1.5 text-sm font-medium text-charcoal">
            Zdjęcie profilowe <span className="text-xs font-normal text-fog">(opcjonalnie)</span>
          </span>
          <div className="mt-1.5 flex items-center gap-5">
            <button
              type="button"
              onClick={() => file.current?.click()}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                void pick(event.dataTransfer.files[0]);
              }}
              aria-label={avatar ? "Zmień zdjęcie profilowe" : "Dodaj zdjęcie profilowe"}
              className={cn(
                "group relative size-20 shrink-0 overflow-hidden rounded-full border outline-none transition-[border-color,box-shadow] focus-visible:border-steel focus-visible:ring-1 focus-visible:ring-steel",
                dragging ? "border-electric-blue ring-2 ring-soft-blue" : "border-smoke",
              )}
            >
              {avatar ? (
                // eslint-disable-next-line @next/next/no-img-element -- a data URL read in the browser
                <img src={avatar} alt="" className="size-full object-cover" />
              ) : (
                <NeonAvatar seed={email} className="size-full" />
              )}
              <span aria-hidden className={cn("absolute inset-0 flex items-center justify-center bg-[rgb(0_0_0/0.4)] text-[#ffffff] transition-opacity duration-150", dragging ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100")}>
                <ImageUp className="size-5" strokeWidth={2} />
              </span>
            </button>
            <input
              ref={file}
              type="file"
              accept={AVATAR_ACCEPT}
              className="sr-only"
              tabIndex={-1}
              onChange={(event) => {
                void pick(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <div>
              <p className="text-xs font-medium text-steel">Widoczne w Twoim panelu i profilu</p>
              <p className={cn("mt-0.5 text-xs", pictureError ? "text-alert-red" : "text-fog")} role={pictureError ? "alert" : undefined}>
                {pictureError ?? "Maks. 4 MB"}
              </p>
            </div>
          </div>
        </div>

        <div>
          <span className="text-sm font-medium text-charcoal">Typ profilu</span>
          <div className="mt-1.5">
            <ToggleGroup<Status>
              stretch
              label="Typ profilu"
              value={status}
              onChange={onStatus}
              options={[
                { value: "student", label: STATUS_LABEL.student },
                { value: "graduate", label: STATUS_LABEL.graduate },
              ]}
            />
            <p className="mt-1.5 text-xs text-fog">Absolwent, jeśli poprawiasz lub podwyższasz wynik matury.</p>
          </div>
        </div>

        <div className="mt-1.5">
          <Button type="submit" size="lg" className="w-full" disabled={!firstName.trim() || !ageValid}>
            Dalej
          </Button>
          <p className="mt-4 text-center text-xs">
            <Link href="/legal/privacy#jakie-dane-zbieramy" target="_blank" className="rounded-sm text-fog underline decoration-dotted underline-offset-2 outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
              Dlaczego o to pytamy?
            </Link>
          </p>
        </div>
      </form>
    </StepPage>
  );
}

/* ── Exam ────────────────────────────────────────────────────────────────── */

const EXAMS: Array<{ value: Exam; mark: typeof E8Icon; title: string; description: string; cta: string; footer: string }> = [
  { value: "e8", mark: E8Icon, title: "Egzamin ósmoklasisty", description: "Dla uczniów, którzy kończą szkołę podstawową.", cta: "Dalej z egzaminem ósmoklasisty", footer: "Matematyka, polski i angielski" },
  { value: "matura", mark: MaturaIcon, title: "Matura", description: "Dla uczniów szkół średnich i absolwentów.", cta: "Dalej z maturą", footer: "Poziom podstawowy i rozszerzony" },
];

/** dub's "Welcome to Dub" account type cards: a white card on a grey one, whose foot carries a line of its own. */
function ExamStep({ suggested, onPick }: { suggested: Exclude<Exam, "exploring"> | null; onPick: (exam: Exam) => void }) {
  return (
    <StepPage title="Do jakiego egzaminu się przygotowujesz?" description="Dopasujemy do niego Twój plan nauki." className="max-w-[720px]">
      <div className="grid w-full gap-4 pt-2 sm:grid-cols-2">
        {EXAMS.map(({ value, mark: Mark, title, description, cta, footer }, index) => (
          <ChoiceCard
            key={value}
            index={index}
            title={title}
            description={description}
            action={
              // Two cards side by side would be two black buttons: the one the age points to is the one black button, the other outlined.
              <ArrowButton variant={value === suggested ? "primary" : "secondary"} onClick={() => onPick(value)}>{cta}</ArrowButton>
            }
            footer={
              <>
                <span aria-hidden className="flex items-center gap-0.5">
                  {SUBJECT_IDS.map((subject) => (
                    <AccentTile key={subject} icon={SUBJECT_DATA[subject].icon} accent={SUBJECT_DATA[subject].accent} />
                  ))}
                </span>
                <span className="text-xs font-semibold text-steel">{footer}</span>
              </>
            }
            tile={
              // Both cards share one look (no tint on the suggested one); the matura's mark sits a little higher, lit along its top edge.
              <div
                className={cn(
                  "flex size-12 items-center justify-center rounded-xl border border-black/5",
                  value === "matura" ? "bg-gradient-to-b from-white to-paper-mist shadow-[inset_0_1px_0_rgb(255_255_255/0.9),var(--shadow-sm)] [html[data-dashboard-theme=dark]_&]:border-white/10 [html[data-dashboard-theme=dark]_&]:shadow-[inset_0_1px_0_rgb(255_255_255/0.1),var(--shadow-sm)]" : "bg-white shadow-subtle",
                  // The mark's raster wants a light ground: a muted grey tile in the dark theme.
                  "[html[data-dashboard-theme=dark]_&]:border-white/10 [html[data-dashboard-theme=dark]_&]:bg-none [html[data-dashboard-theme=dark]_&]:bg-[#d4d4d4]",
                )}
              >
                <Mark className="h-[22px] w-8" />
              </div>
            }
          />
        ))}
      </div>
      {/* §7 step 3's third answer, quieter than the two exams: a flexible profile with every subject and no level. */}
      <button type="button" onClick={() => onPick("exploring")} className="mt-4 flex w-full items-center justify-between gap-3 rounded-xl border border-ash bg-white px-5 py-3.5 text-left text-sm outline-none transition-colors hover:bg-black/[0.02] focus-visible:ring-2 focus-visible:ring-electric-blue/50">
        <span>
          <span className="font-medium text-charcoal">Jeszcze wybieram</span>
          <span className="text-steel"> · wszystkie przedmioty, bez poziomu</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-fog" strokeWidth={2} aria-hidden />
      </button>
    </StepPage>
  );
}

/**
 * The exam step's card, shared with the extended-subject step: a white card on a grey one, its tile, title and one
 * line, the way on, and the grey foot with a line of its own. Each enters a beat after the one before.
 */
function ChoiceCard({ index, tile, title, description, action, footer }: { index: number; tile: React.ReactNode; title: string; description: string; action: React.ReactNode; footer: React.ReactNode }) {
  return (
    <div className="animate-slide-up-fade flex flex-col rounded-xl border border-ash bg-paper-mist [--offset:10px]" style={{ "--delay": `${200 + index * 90}ms` } as React.CSSProperties}>
      <div className="-m-px flex grow flex-col gap-7 rounded-xl border border-ash bg-white p-6 text-left">
        {tile}
        <div className="flex grow flex-col gap-1.5">
          <h2 className="text-lg font-semibold text-midnight-ink">{title}</h2>
          <p className="text-sm text-steel">{description}</p>
        </div>
        {action}
      </div>
      <div className="flex items-center justify-center gap-2 p-2.5">{footer}</div>
    </div>
  );
}

/* ── The matura's extended subject (D2) ──────────────────────────────────── */

const SUBJECT_CHOICES: Array<{ value: SubjectId; cta: string }> = [
  { value: "math", cta: "Dalej z matematyką" },
  { value: "polish", cta: "Dalej z polskim" },
  { value: "english", cta: "Dalej z angielskim" },
];

/** Per subject, from the curriculum: how many topics the extended level examines ("mr"), and the first few it adds to the basic one. */
const EXTENDED_SCOPE = Object.fromEntries(
  SUBJECT_IDS.map((subject) => {
    const topics = Object.values(TOPICS).filter((topic) => topic.subject === subject && topic.exams.includes("mr"));
    // What the level adds first (examined only there), then the rest of its scope.
    const named = [...topics.filter((topic) => !topic.exams.includes("mp")), ...topics.filter((topic) => topic.exams.includes("mp"))].slice(0, 3).map((topic) => topic.name);
    return [subject, { count: topics.length, line: named.join(" · ") }];
  }),
) as Record<SubjectId, { count: number; line: string }>;

/** Each subject's glyph colour on its tint: the accent's 600 on light, its 400 (the chip colour, SUBJECT_HUE) on dark. */
const SUBJECT_GLYPH: Record<SubjectId, string> = {
  math: "text-[#2563eb] [html[data-dashboard-theme=dark]_&]:text-[#60a5fa]",
  polish: "text-[#16a34a] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]",
  english: "text-[#7c3aed] [html[data-dashboard-theme=dark]_&]:text-[#a78bfa]",
};

/**
 * The subject's tinted chip at the exam marks' 48px: a light tint of its colour (SUBJECT_TINT, an alpha, so it holds in
 * the dark theme too) with the glyph in the colour itself. Never a filled square (the standing rule on solid tiles).
 */
function SubjectTile({ subject }: { subject: SubjectId }) {
  const { icon: Icon } = SUBJECT_DATA[subject];
  return (
    <span aria-hidden className={cn("grid size-12 place-items-center rounded-xl border border-black/5 [html[data-dashboard-theme=dark]_&]:border-white/10", SUBJECT_TINT[subject], SUBJECT_GLYPH[subject])}>
      <Icon className="size-6" strokeWidth={2} />
    </span>
  );
}

/** The exam step's cards (8thorMatura), three across: the one subject sat at the extended level. */
function SubjectStep({ onPick }: { onPick: (subject: SubjectId) => void }) {
  return (
    <StepPage title="Który przedmiot zdajesz na rozszerzeniu?" description="Pod niego ułożymy trening i symulacje." className="max-w-[960px]">
      <div className="grid w-full gap-4 pt-2 sm:grid-cols-3">
        {SUBJECT_CHOICES.map(({ value, cta }, index) => (
          <ChoiceCard
            key={value}
            index={index}
            tile={<SubjectTile subject={value} />}
            title={SUBJECT_DATA[value].name}
            description={EXTENDED_SCOPE[value].line}
            action={<ArrowButton onClick={() => onPick(value)}>{cta}</ArrowButton>}
            footer={<span className="text-xs font-semibold text-steel">{`${topicsCount(EXTENDED_SCOPE[value].count)} z rozszerzenia`}</span>}
          />
        ))}
      </div>
    </StepPage>
  );
}

/* ── The matura's level ──────────────────────────────────────────────────── */

/** Topics in subject turns (maths, Polish, English, maths …), so a row of chips never shows one subject only. */
function interleave(topics: CurriculumTopic[], count: number) {
  const bySubject = SUBJECT_IDS.map((subject) => topics.filter((topic) => topic.subject === subject));
  const out: CurriculumTopic[] = [];
  for (let index = 0; out.length < count && bySubject.some((list) => index < list.length); index++) {
    for (const list of bySubject) if (list[index] && out.length < count) out.push(list[index]);
  }
  return out;
}

const ALL_TOPICS = Object.values(TOPICS);
const BASIC_TOPICS = interleave(
  ALL_TOPICS.filter((topic) => topic.exams.includes("mp") && topic.chapterName !== "Lektury"),
  16,
);
/** What the extended level adds: the topics examined only there. */
const EXTENDED_TOPICS = interleave(
  ALL_TOPICS.filter((topic) => topic.exams.includes("mr") && !topic.exams.includes("mp")),
  12,
);

const LEVELS: Array<{ value: Level; icon: IconComponent; accent: Accent; title: string; description: string; cta: string; topics: CurriculumTopic[] }> = [
  {
    value: "basic",
    accent: "blue",
    icon: BookOpen,
    title: "Podstawowa",
    description: "Zakres obowiązkowy dla każdego maturzysty.",
    cta: "Dalej z podstawą",
    topics: BASIC_TOPICS,
  },
  {
    value: "extended",
    accent: "lavender",
    icon: GraduationCap,
    title: "Rozszerzona",
    description: "Szerszy zakres materiału i trudniejsze zadania.",
    cta: "Dalej z rozszerzeniem",
    topics: EXTENDED_TOPICS,
  },
];

/**
 * dub's product cards (basicOrAdvanced), laid out wider than tall and read
 * from the left: a band across the top with the level's real topics drifting
 * past in two rows, then the level, one line about it and the way on.
 */
function LevelStep({ onPick }: { onPick: (level: Level) => void }) {
  return (
    <StepPage title="Na jakim poziomie zdajesz maturę?" description="Od poziomu zależy zakres Twojej roadmapy." className="max-w-[800px]">
      <div className="grid w-full gap-4 sm:grid-cols-2">
        {LEVELS.map(({ value, icon, accent, title, description, cta, topics }, index) => (
          <div
            key={value}
            className="animate-slide-up-fade flex min-w-0 flex-col rounded-xl border border-smoke bg-white p-2 text-left [--offset:10px]"
            style={{ "--delay": `${200 + index * 90}ms` } as React.CSSProperties}
          >
            <TopicBand topics={topics} lead={value === "extended" ? "Cały zakres podstawy" : null} />
            <div className="flex grow flex-col px-3 pb-3 pt-4">
              <span className="flex items-center gap-2 text-base font-semibold text-midnight-ink">
                <AccentTile icon={icon} accent={accent} />
                {title}
              </span>
              <p className="mt-1.5 text-sm text-fog">{description}</p>
              <ArrowButton className="mt-5" onClick={() => onPick(value)}>
                {cta}
              </ArrowButton>
            </div>
          </div>
        ))}
      </div>
    </StepPage>
  );
}

/**
 * Two rows of topic names drifting in opposite directions over the passkey
 * announcement's picture — the same light, the same field of dots — faded at
 * both ends. Each name is a frosted pill with its subject's glyph; a short
 * row is repeated so the loop never shows a gap, and `lead` heads the first.
 * The band is a picture, not text: it cannot be selected or copied.
 */
function TopicBand({ topics, lead }: { topics: CurriculumTopic[]; lead: string | null }) {
  const half = Math.ceil(topics.length / 2);
  const rows = [topics.slice(0, half), topics.slice(half)].map((row) => (row.length < 6 ? [...row, ...row] : row));
  return (
    <div aria-hidden className="relative flex h-[116px] select-none flex-col justify-center gap-2 overflow-hidden rounded-lg" style={{ background: ANNOUNCEMENT_LIGHT }}>
      <AnnouncementDots />
      {rows.map((row, index) => (
        <div key={index} className="relative flex overflow-hidden [mask-image:linear-gradient(90deg,transparent,black_10%,black_90%,transparent)]">
          {[0, 1].map((copy) => (
            <div
              key={copy}
              className={cn("flex min-w-max items-center gap-2 pl-2 [--scroll:-100%] motion-safe:animate-infinite-scroll", index === 1 && "[animation-direction:reverse]")}
              style={{ "--scroll-duration": `${index === 0 ? 46 : 52}s` } as React.CSSProperties}
            >
              {lead && index === 0 ? (
                <span className="flex h-7 items-center gap-1.5 rounded-full bg-white pl-2 pr-2.5 text-xs font-semibold text-midnight-ink">
                  <Check className="size-3.5" strokeWidth={2.5} />
                  {lead}
                </span>
              ) : null}
              {row.map((topic, position) => {
                const Glyph = SUBJECT_DATA[topic.subject].icon;
                return (
                  <span key={`${topic.id}-${position}`} className="flex h-7 items-center gap-1.5 rounded-full border border-white/50 bg-white/55 pl-2 pr-2.5 text-xs font-medium text-graphite backdrop-blur-sm">
                    <Glyph className="size-3.5 text-slate" strokeWidth={2} />
                    {topic.name}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/* ── Confidence ──────────────────────────────────────────────────────────── */

/**
 * One choice of five, as rows of dub's onboarding checklist (finalReview).
 * Pointing at a row tints its tile blue and grows its meter bar by bar;
 * choosing one keeps that light blue, rimmed, with the radio filled.
 */
/**
 * One-pick rows in a hairline list (the confidence and date steps): a tile
 * that turns blue when chosen, the label, and a radio ring on the right.
 */
function RadioRows<T extends string | number>({ label, options, value, onChange, tone = "blue" }: { label: string; options: Array<{ value: T; label: string; tile: (selected: boolean) => React.ReactNode; /** A quiet note on the right ("za 165 dni"). */ end?: string }>; value: T | null; onChange: (value: T) => void; /** The chosen tile's tint: blue, or ink (the date step). */ tone?: "blue" | "ink" }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col divide-y divide-ash overflow-hidden rounded-lg border border-ash bg-canvas-muted">
      {options.map((option) => {
        const selected = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn("group flex items-center gap-3 px-3 py-2.5 text-left outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/50", selected ? "bg-white" : "hover:bg-white")}
          >
            <span
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors duration-200",
                selected ? (tone === "ink" ? "bg-midnight-ink text-white" : "bg-[#dbeafe] text-[#1d4ed8] ring-1 ring-inset ring-[#bfdbfe]") : "bg-black/5 text-charcoal group-hover:bg-soft-blue group-hover:text-electric-blue",
              )}
            >
              {option.tile(selected)}
            </span>
            <span className="min-w-0 flex-1 text-sm font-medium text-charcoal">{option.label}</span>
            {option.end ? <span className="shrink-0 text-xs tabular-nums text-fog">{option.end}</span> : null}
            <span aria-hidden className={cn("mr-1 size-4 shrink-0 rounded-full border transition-[border-width,border-color] duration-150", selected ? cn("border-[5px]", tone === "ink" ? "border-midnight-ink" : "border-[#3b82f6]") : "border-smoke bg-white group-hover:border-pebble")} />
          </button>
        );
      })}
    </div>
  );
}

/**
 * The date step's rows (B9, 2026-11-20): the next three main May sessions by name — "Maj 2027", "Maj 2028",
 * "Maj 2029", computed from the nearest one not yet past — and "Inny termin". The first carries its day count,
 * the same count as everywhere else (engine `daysUntil`, as `daysToExam`).
 */
function dateOptions(exam: "matura" | "e8"): Array<{ value: DateChoice; label: string; end?: string }> {
  const sessions = [0, 1, 2].map((ahead) => ({ ahead, date: mainSession(exam, ahead).date }));
  const days = daysUntil(sessions[0].date);
  return [
    ...sessions.map(({ ahead, date }) => ({ value: ahead as DateChoice, label: `Maj ${date.slice(0, 4)}`, end: ahead === 0 && days > 0 ? `za ${days} ${pluralWord(days, "dzień", "dni", "dni")}` : undefined })),
    { value: "other", label: "Inny termin" },
  ];
}

/** "za 6 miesięcy", or in days inside the last month. */
function untilLabel(day: string) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((new Date(`${day}T00:00:00`).getTime() - today.getTime()) / 86_400_000);
  if (days < 31) return days <= 0 ? "dziś" : `za ${days} ${pluralWord(days, "dzień", "dni", "dni")}`;
  const months = Math.round(days / 30.44);
  return `za ${months} ${pluralWord(months, "miesiąc", "miesiące", "miesięcy")}`;
}

/**
 * When the student sits the exam: this year's main May session or one to
 * three years on, or a day of their own. The choice shows the exam, its day
 * and how far off it is in a box under the list; a day of one's own that is
 * no CKE session turns the box amber and offers the nearest session, though
 * "Dalej" still takes the student's day (a later sitting, a poprawka). A
 * past day can't be taken.
 */
function DateStep({ exam, choice, onChoice, other, onOther, onNext }: { exam: Exclude<Exam, "exploring">; choice: DateChoice | null; onChoice: (choice: DateChoice) => void; other: string; onOther: (day: string) => void; onNext: () => void }) {
  const id = useId();
  const day = chosenDay(exam, choice, other);
  const session = typeof choice === "number" ? mainSession(exam, choice) : null;
  const nearest = mainSession(exam, 0);
  const today = isoDay(new Date());
  const past = choice === "other" && !!day && day < today;
  const offSession = choice === "other" && !!day && !past && !isExamSessionDay(exam, day);
  const warn = past || offSession;
  const examTitle = exam === "matura" ? "Matura" : "Egzamin ósmoklasisty";
  const calendar = () => <CalendarDays className="size-4" strokeWidth={1.75} aria-hidden />;
  return (
    <StepPage title="Kiedy piszesz egzamin?" description="Harmonogram ogłasza CKE.">
      <RadioRows label="Termin egzaminu" tone="ink" options={dateOptions(exam).map((option) => ({ ...option, tile: calendar }))} value={choice} onChange={onChoice} />
      {choice !== null ? (
        <div
          aria-live="polite"
          className={cn(
            "mt-3 flex w-full flex-col gap-2 rounded-lg border p-3 text-left text-sm transition-colors",
            warn ? "border-[#fde68a] bg-[#fffbeb] [html[data-dashboard-theme=dark]_&]:border-[#f59e0b]/25 [html[data-dashboard-theme=dark]_&]:bg-[#f59e0b]/10" : "border-ash bg-white",
          )}
        >
          {choice === "other" ? (
            <label htmlFor={`${id}-day`} className="flex items-center justify-between gap-3">
              <span className="font-medium text-charcoal">{examTitle}</span>
              <input id={`${id}-day`} type="date" value={other} min={today} onChange={(event) => onOther(event.target.value)} className={field({ size: "h-9 w-auto px-2.5 text-sm" })} />
            </label>
          ) : (
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium text-charcoal">{examTitle}</span>
              {session?.approximate ? <span className="text-xs text-fog">orientacyjnie</span> : null}
            </div>
          )}
          {day && !warn ? (
            <p className="flex items-center justify-between gap-3 text-steel">
              <span>{dateLabel(day)}</span>
              <span className="tabular-nums">{untilLabel(day)}</span>
            </p>
          ) : null}
          {warn ? (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[#78350f] [html[data-dashboard-theme=dark]_&]:text-[#fde68a]">
              <span>
                {past ? "Ta data już minęła." : "Ten dzień nie jest terminem CKE."} Najbliższy termin: {dateLabel(nearest.date)}.
              </span>
              <button type="button" onClick={() => onChoice(0)} className="rounded-sm font-medium underline decoration-dotted underline-offset-2 outline-none transition-opacity hover:opacity-70 focus-visible:ring-2 focus-visible:ring-black/50">
                Użyj tego terminu
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      <Button size="lg" className="mt-6 w-full" disabled={!day || past} onClick={onNext}>
        Dalej
      </Button>
    </StepPage>
  );
}

function ConfidenceStep({ value, onChange, onNext }: { value: Confidence | null; onChange: (value: Confidence) => void; onNext: () => void }) {
  return (
    <StepPage title="Jak oceniasz swoje przygotowanie?" description="Na tej podstawie dobierzemy pierwsze rekomendacje.">
      <RadioRows label="Poziom wiedzy" options={CONFIDENCE.map(({ value: option, label }) => ({ value: option, label, tile: (selected: boolean) => <LevelBars filled={option + 1} animate={selected} /> }))} value={value} onChange={onChange} />
      <Button size="lg" className="mt-6 w-full" disabled={value === null} onClick={onNext}>
        Dalej
      </Button>
    </StepPage>
  );
}

/** A five-bar meter, `filled` of them in full — how sure the student feels. The bars rise in turn on hover, and when chosen. */
function LevelBars({ filled, animate }: { filled: number; animate: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className="size-4" aria-hidden>
      {[4, 6.5, 9, 11.5, 14].map((height, index) => (
        <rect
          key={height}
          x={1 + index * 3}
          y={15 - height}
          width={2}
          height={height}
          rx={0.75}
          fill="currentColor"
          opacity={index < filled ? 1 : 0.22}
          className={cn("origin-bottom [transform-box:fill-box] motion-reduce:!animate-none", animate ? "animate-[bar-rise_480ms_cubic-bezier(0.16,1,0.3,1)_both]" : "group-hover:animate-[bar-rise_480ms_cubic-bezier(0.16,1,0.3,1)_both]")}
          style={{ animationDelay: `${index * 55}ms` }}
        />
      ))}
    </svg>
  );
}

/* ── Known topics ────────────────────────────────────────────────────────── */

type Chapter = (typeof CHAPTERS)[number];

/**
 * dub's "Your social and web platforms": a labelled row per chapter, its
 * topics where dub's field would be and a "Już umiem" button where it has
 * "Verify". The subjects switch above in the same sliding control as the
 * plan's billing period, and the list slides across to the next subject
 * while the panel eases to its new height.
 */
function TopicsStep({ chapters, value, onToggle, onNext, onSkip }: { chapters: Chapter[]; value: string[]; onToggle: (id: string) => void; onNext: () => void; onSkip: () => void }) {
  const reduce = useReducedMotion();
  const subjects = SUBJECT_IDS.filter((subject) => chapters.some((chapter) => chapter.subject === subject));
  const [subject, setSubject] = useState<SubjectId>(subjects[0] ?? "math");
  const [direction, setDirection] = useState(1);

  return (
    <StepPage title="Które działy już znasz?" description="Dzięki temu roadmapa zacznie się we właściwym miejscu.">
      <ToggleGroup<SubjectId>
        stretch
        label="Przedmiot"
        value={subject}
        onChange={(next) => {
          setDirection(subjects.indexOf(next) > subjects.indexOf(subject) ? 1 : -1);
          setSubject(next);
        }}
        options={subjects.map((id) => ({ value: id, label: SUBJECT_SHORT[id], mark: <AccentTile icon={SUBJECT_DATA[id].icon} accent={SUBJECT_DATA[id].accent} /> }))}
      />
      <AnimatedHeight className="-mx-1 mt-5 px-1">
        <AnimatePresence mode="popLayout" initial={false} custom={direction}>
          <motion.div
            key={subject}
            custom={direction}
            variants={{
              enter: (dir: number) => ({ x: reduce ? 0 : dir * 28, opacity: 0 }),
              center: { x: 0, opacity: 1 },
              exit: (dir: number) => ({ x: reduce ? 0 : dir * -28, opacity: 0 }),
            }}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: reduce ? 0 : 0.28, ease: EASE }}
            className="flex flex-col gap-6 py-1 text-left"
          >
            {chapters
              .filter((chapter) => chapter.subject === subject)
              .map((chapter) => {
                const checked = value.includes(chapter.id);
                return (
                  <div key={chapter.id}>
                    <p className="flex items-center gap-2 text-sm font-medium text-charcoal">
                      <chapter.icon className="size-4 shrink-0 text-fog" strokeWidth={1.75} aria-hidden />
                      {chapter.name}
                    </p>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      aria-label={chapter.name}
                      onClick={() => onToggle(chapter.id)}
                      className={cn(
                        "mt-2 flex min-h-10 w-full items-center gap-3 rounded-md border bg-white py-1 pl-3 pr-1 text-left outline-none transition-[border-color,box-shadow] focus-visible:border-steel focus-visible:ring-4 focus-visible:ring-ash",
                        checked ? "border-[#86efac]" : "border-smoke hover:border-pebble",
                      )}
                    >
                      <span className={cn("min-w-0 flex-1 text-pretty text-sm leading-5 transition-colors", checked ? "text-graphite" : "text-slate")}>{chapter.topics.map((topic) => topic.name).join(", ")}</span>
                      <span aria-hidden className={cn("flex h-8 shrink-0 items-center gap-1.5 rounded-[5px] px-2.5 text-sm transition-colors", checked ? "bg-soft-mint font-medium text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]" : "bg-paper-mist text-steel")}>
                        {checked ? <CircleCheck className="size-4 fill-vivid-green text-white" /> : <Check className="size-4" strokeWidth={2} />}
                        Już umiem
                      </span>
                    </button>
                  </div>
                );
              })}
          </motion.div>
        </AnimatePresence>
      </AnimatedHeight>
      <Button size="lg" className="mt-8 w-full" onClick={onNext}>
        Dalej
      </Button>
      <LaterButton onClick={onSkip} className="mt-6">
        Pomiń
      </LaterButton>
    </StepPage>
  );
}

/** The box follows its content's height instead of jumping to it. */
function AnimatedHeight({ className, children }: { className?: string; children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | "auto">("auto");
  useLayoutEffect(() => {
    const node = inner.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <motion.div animate={{ height }} transition={{ duration: reduce ? 0 : 0.32, ease: EASE }} className={cn("overflow-hidden", className)}>
      <div ref={inner} className="relative">
        {children}
      </div>
    </motion.div>
  );
}

/* ── How they found Examax ───────────────────────────────────────────────── */

function SourceStep({ value, onPick }: { value: string | null; onPick: (source: string) => void }) {
  return (
    <StepPage title="Skąd wiesz o Examax?" description="Dzięki temu możemy ulepszać Examax dla wszystkich.">
      <div role="radiogroup" aria-label="Skąd wiesz o Examax" className="grid grid-cols-2 gap-3">
        {SOURCES.map(({ label, icon: Icon }) => (
          <button
            key={label}
            type="button"
            role="radio"
            aria-checked={value === label}
            onClick={() => onPick(label)}
            className={cn(
              "flex h-12 items-center gap-3 rounded-lg border bg-white px-4 text-left text-sm font-medium text-charcoal outline-none transition-[background-color,border-color,box-shadow] hover:bg-canvas-muted focus-visible:ring-4 focus-visible:ring-ash active:scale-[0.99]",
              value === label ? "border-midnight-ink ring-1 ring-midnight-ink" : "border-smoke",
            )}
          >
            <Icon className="size-[18px] shrink-0 text-midnight-ink" aria-hidden />
            <span className="min-w-0 truncate">{label}</span>
          </button>
        ))}
      </div>
      <LaterButton onClick={() => onPick("")} className="mt-6">
        Pomiń
      </LaterButton>
    </StepPage>
  );
}

/* ── Reminders ───────────────────────────────────────────────────────────── */

/** dub's "Connect payouts": a grey card per channel, three facts about it, and one button. */
const noSubscribe = () => () => undefined;

function RemindersStep({
  email,
  schedule,
  asking,
  failed,
  onPush,
  onPick,
}: {
  email: string | null;
  schedule: string;
  /** The browser's permission prompt is open, or the subscription is being saved. */
  asking: boolean;
  /** The permission was given but subscribing didn't work. */
  failed: boolean;
  /** Push, called straight from the click so the browser sees the student's gesture. */
  onPush: () => void;
  onPick: (reminders: { push: boolean; email: boolean }) => void;
}) {
  const when = schedule.charAt(0).toUpperCase() + schedule.slice(1);
  // Where push can't exist (iOS Safari outside an installed app, no PushManager), the card isn't offered at all.
  const canPush = useSyncExternalStore(noSubscribe, pushSupported, () => true);
  const channels = [
    {
      key: "push",
      title: "Powiadomienia push",
      icon: Bell,
      tile: "bg-soft-blue text-electric-blue",
      facts: [
        { icon: MonitorSmartphone, text: "Na tym urządzeniu" },
        { icon: Clock, text: when },
        { icon: ShieldCheck, text: "Wymaga zgody przeglądarki" },
      ],
      reminders: { push: true, email: false },
    },
    {
      key: "email",
      title: "E-mail",
      icon: Mail,
      tile: "bg-soft-mint text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]",
      facts: [
        ...(email ? [{ icon: AtSign, text: email }] : []),
        { icon: Clock, text: when },
        { icon: Globe, text: "Działa na każdym urządzeniu" },
      ],
      reminders: { push: false, email: true },
    },
  ].filter((channel) => canPush || channel.key !== "push");

  return (
    <StepPage title="Przypominać Ci o nauce?" description="Wyślemy Ci krótkie przypomnienie o nauce. Możesz to zmienić w każdej chwili." className="max-w-[660px]">
      <div className={cn("grid gap-4", channels.length > 1 ? "sm:grid-cols-2" : "mx-auto max-w-[322px]")}>
        {channels.map(({ key, title, icon: Icon, tile, facts, reminders }) => (
          <div key={key} className="relative flex flex-col gap-3 rounded-xl border border-ash bg-paper-mist p-5 text-left">
            <span className={cn("flex size-11 items-center justify-center rounded-xl border border-black/5", tile)}>
              <Icon className="size-[22px]" aria-hidden />
            </span>
            <h2 className="text-base font-semibold text-midnight-ink">{title}</h2>
            <ul className="flex-1 space-y-3 text-sm font-medium text-steel">
              {facts.map(({ icon: FactIcon, text }) => (
                <li key={text} className="flex min-w-0 items-center gap-2.5">
                  <FactIcon className="size-4 shrink-0 text-fog" aria-hidden />
                  <span className="truncate">{text}</span>
                </li>
              ))}
            </ul>
            {/* One black button: e-mail works everywhere, so it leads; push asks the browser and is the second choice. */}
            <Button
              size="lg"
              variant={key === "email" ? "primary" : "secondary"}
              className="mt-3 w-full"
              disabled={asking}
              aria-busy={key === "push" && asking}
              onClick={() => (key === "push" ? onPush() : onPick(reminders))}
            >
              {key === "push" && asking ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              Włącz
            </Button>
            {key === "push" && failed ? (
              <p role="alert" className="text-center text-sm text-alert-red">
                Nie udało się włączyć powiadomień. Spróbuj ponownie.
              </p>
            ) : null}
          </div>
        ))}
      </div>
      <LaterButton onClick={() => onPick({ push: false, email: false })} disabled={asking} className="mt-6">
        Może później
      </LaterButton>
    </StepPage>
  );
}

/* ── The plan ────────────────────────────────────────────────────────────── */

/**
 * dub's "Choose your plan" (pricingOnboarding), with Free beside the paid
 * plans: the billing period in its toggle, the plans as one joined table —
 * hairlines between the columns, rounded only at its outer corners. The
 * light follows the tier, not the recommendation: Max is lit from above by
 * the page's own aurora, fading out within its top half; Pro catches a
 * fainter glint of it; Free has none. The recommended plan carries dub's
 * small dark "Popular" pill — Max for the extended matura, Pro for everyone
 * else — and the paid columns end in dub's "Includes …" strip.
 */
function PlanStep({ recommended, period, onPeriod, onPick, busy = null, error = null, onRecheck, rechecking = false }: { recommended: PlanTier; period: Period; onPeriod: (period: Period) => void; onPick: (plan: PlanTier) => void; /** The plan whose checkout is opening (E4c). */ busy?: PlanTier | null; error?: string | null; /** Set when the plan was paid for but couldn't be read: asks again. */ onRecheck?: () => void; rechecking?: boolean }) {
  const { purchasesPaused } = useDashboard();
  return (
    <StepPage
      title="Wybierz swój plan"
      // Free is offered once (F2, 6 Dec 2026): its own column's button. The line and the foot no longer repeat it.
      description="Znajdź plan dopasowany do siebie."
      className="max-w-screen-lg"
    >
      <div className="flex flex-col items-center gap-4">
        <ToggleGroup<Period>
          label="Okres rozliczenia"
          value={period}
          onChange={onPeriod}
          options={[
            { value: "monthly", label: "Miesięcznie" },
            { value: "yearly", label: "Rocznie", badge: <span className="rounded-md bg-gradient-to-r from-soft-blue to-[#e0e7ff] px-1.5 py-0.5 text-xs font-medium text-deep-sapphire [html[data-dashboard-theme=dark]_&]:bg-soft-blue [html[data-dashboard-theme=dark]_&]:bg-none">{YEARLY_DISCOUNT_NOTE}</span> },
          ]}
        />
        <div className="mx-auto grid w-full max-w-[1026px] gap-4 lg:grid-cols-3 lg:gap-0">
          {tierPlans.map((plan) => (
            <PlanColumn key={plan.id} plan={plan} period={period} recommended={plan.id === recommended} busy={busy === plan.id} disabled={busy !== null || (purchasesPaused && plan.id !== "free")} onPick={() => onPick(plan.id as PlanTier)} />
          ))}
        </div>
        {purchasesPaused ? <p className="text-center text-sm text-steel">{PAUSED_LINE}</p> : null}
        {error ? (
          <p role="alert" className="text-center text-sm text-alert-red">
            {error}
            {onRecheck ? (
              <>
                {" "}
                <button type="button" onClick={onRecheck} disabled={rechecking} aria-busy={rechecking} className="rounded-sm font-medium text-charcoal underline decoration-ash underline-offset-4 outline-none transition-colors hover:decoration-charcoal focus-visible:ring-2 focus-visible:ring-black/50 disabled:opacity-60">
                  Sprawdź ponownie
                </button>
              </>
            ) : null}
          </p>
        ) : null}
      </div>
      <div className="mx-auto mt-8 flex w-fit flex-col items-center justify-center gap-6 text-sm md:flex-row">
        <Link href="/enterprise" target="_blank" className="rounded-sm text-fog underline-offset-4 outline-none transition-colors hover:text-charcoal hover:underline focus-visible:ring-2 focus-visible:ring-black/50">
          Plan dla szkoły? ↗
        </Link>
        <Link href="/pricing" target="_blank" className="rounded-sm text-fog underline-offset-4 outline-none transition-colors hover:text-charcoal hover:underline focus-visible:ring-2 focus-visible:ring-black/50">
          Porównaj plany ↗
        </Link>
      </div>
    </StepPage>
  );
}

/* ── Preparing ───────────────────────────────────────────────────────────── */

/** The checklist rows of dub's finish, each spinning and then ticked in turn — unhurried, about five seconds in all. */
function PreparingStep({
  onDone,
  work,
  confirming = false,
  payment = null,
  issue = null,
  onBack,
  onRetry,
  onLeave,
}: {
  onDone: () => void;
  /** What happens while the list runs (E4c): the one save, and first the checkout's confirmation when back from Stripe. False: it wasn't confirmed, and `issue` says why. */
  work: () => Promise<boolean>;
  confirming?: boolean;
  /** The payment row once the server has confirmed it; until then the row waits. */
  payment?: string | null;
  issue?: "refused" | "unknown" | null;
  onBack: () => void;
  onRetry: () => void;
  /** False: the answers couldn't be saved, so the student stays. */
  onLeave: () => Promise<boolean>;
}) {
  const items = confirming ? [payment ?? "Potwierdzamy płatność", ...PREPARING] : PREPARING;
  const waiting = confirming && !payment;
  const [done, setDone] = useState(0);
  const [worked, setWorked] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveFailed, setLeaveFailed] = useState(false);
  const finished = useRef(onDone);
  useLayoutEffect(() => {
    finished.current = onDone;
  });

  // The work starts with the screen, once (a ref, so React's development double effect can't run it twice).
  const started = useRef(false);
  const run = useRef(work);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // A save that failed doesn't hold the screen: it waits in the sync's outbox.
    run.current().then(
      (ok) => ok && setWorked(true),
      () => setWorked(true),
    );
  }, []);

  // The rows tick on their own pace; the payment's waits for the server, the last one for the work.
  useEffect(() => {
    if (issue) return;
    if (done >= items.length) {
      const timer = window.setTimeout(() => finished.current(), 1000);
      return () => window.clearTimeout(timer);
    }
    if ((done === 0 && waiting) || (done === items.length - 1 && !worked)) return;
    const timer = window.setTimeout(() => setDone((value) => value + 1), done === 0 ? 1400 : 1250);
    return () => window.clearTimeout(timer);
  }, [done, worked, waiting, issue, items.length]);

  if (issue === "refused")
    return (
      <StepPage title="Płatność nie doszła do skutku" className="max-w-[400px]">
        <Button size="lg" className="w-full" onClick={onBack}>
          Wróć do wyboru planu
        </Button>
      </StepPage>
    );
  // It may have been paid: never back to the plans from here.
  if (issue === "unknown")
    return (
      <StepPage title={UNCONFIRMED.title} description={UNCONFIRMED.text} className="max-w-[400px]">
        <div className="flex flex-col gap-2">
          <Button size="lg" className="w-full" onClick={onRetry} disabled={leaving}>
            Sprawdź ponownie
          </Button>
          <Button
            size="lg"
            variant="secondary"
            className="w-full"
            disabled={leaving}
            aria-busy={leaving}
            onClick={() => {
              setLeaving(true);
              setLeaveFailed(false);
              void onLeave().then((left) => {
                if (left) return;
                setLeaving(false);
                setLeaveFailed(true);
              });
            }}
          >
            Przejdź do panelu
          </Button>
          {leaveFailed ? (
            <p role="alert" className="text-center text-sm text-alert-red">
              {SAVE_FAILED}
            </p>
          ) : null}
        </div>
      </StepPage>
    );

  return (
    <StepPage title="Przygotowujemy Twój panel…" className="max-w-[400px]">
      <ul aria-live="polite" className="flex flex-col divide-y divide-ash overflow-hidden rounded-lg border border-ash bg-canvas-muted">
        {items.map((label, index) => {
          const complete = index < done;
          const active = index === done;
          return (
            <li key={index} className={cn("flex items-center gap-2 px-2.5 py-2 transition-colors duration-300", complete && "bg-black/[0.02]")}>
              <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-md transition-colors duration-300", complete ? "bg-[#4ade80]" : "bg-black/5")}>
                {complete ? (
                  <Check className="animate-scale-in-fade size-4 text-[#166534] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]" strokeWidth={2.5} aria-hidden />
                ) : active ? (
                  <Loader className="size-4 animate-spin text-steel motion-reduce:animate-none" aria-hidden />
                ) : (
                  <span aria-hidden className="size-1.5 rounded-full bg-silver" />
                )}
              </span>
              <span className={cn("text-sm font-medium transition-colors duration-300", complete || active ? "text-charcoal" : "text-fog")}>
                {label}
                <span className="sr-only">{complete ? " — gotowe" : active ? " — w toku" : ""}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </StepPage>
  );
}

/* ── Ready ───────────────────────────────────────────────────────────────── */

type SummaryRow = { icon: IconComponent; title: string; value: string; cta: string | null; onClick: () => void };

/**
 * dub's finish ("The … workspace has been created"): the student's picture
 * with a green tick — a small burst of the page's accents the first time it
 * appears — the line that it is ready, the button into the panel, and the
 * setup underneath in dub's grey icon tiles, each with its own button.
 */
function ReadyStep({ name, avatar, seed, celebrate, payment, rows, onFinish, finishing = false, failed = false }: { name: string; avatar: string | null; seed: string; celebrate: boolean; /** A paid plan's line (PAY7); null on Free. */ payment: string | null; rows: SummaryRow[]; onFinish: () => void; /** Saving the onboarding before Start opens (E4). */ finishing?: boolean; /** The save didn't reach the account: the student stays and can press again. */ failed?: boolean }) {
  const [burst] = useState(celebrate);
  return (
    <div className="mx-auto flex w-full max-w-sm flex-col items-center pb-10">
      <div className="animate-slide-up-fade flex w-full flex-col items-center [--offset:10px]">
        <div className="relative mb-5">
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element -- a data URL read in the browser
            <img src={avatar} alt={name} className="size-24 rounded-full object-cover" />
          ) : (
            <NeonAvatar seed={seed} className="size-24" />
          )}
          <span className="absolute -bottom-1 -right-1 flex size-7 items-center justify-center rounded-full bg-[#4ade80] ring-4 ring-white">
            <Check className="size-4 text-[#166534] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]" strokeWidth={2.5} aria-hidden />
          </span>
          {burst ? <Confetti count={30} spread={130} seed={11} /> : null}
        </div>
        <StepTitle>Wszystko gotowe</StepTitle>
        {payment ? <p className="mt-2 text-pretty text-center text-base font-medium text-midnight-ink">{payment}</p> : null}
        <p className={cn("text-pretty text-center text-base text-fog", payment ? "mt-1" : "mt-2")}>{payment ? "Panel i roadmapa są już gotowe." : "Twój panel został przygotowany. Roadmapa i pierwsze rekomendacje są już gotowe."}</p>
        <ArrowButton size="md" className="mt-4" onClick={onFinish} disabled={finishing} aria-busy={finishing}>
          Przejdź do panelu
        </ArrowButton>
        {failed ? (
          <p role="alert" className="mt-3 text-center text-sm text-alert-red">
            {SAVE_FAILED}
          </p>
        ) : null}
      </div>

      <div className="animate-slide-up-fade mt-8 flex w-full max-w-[400px] flex-col gap-3 [--delay:250ms] [--offset:10px]">
        <h2 className="font-semibold text-midnight-ink">Podsumowanie</h2>
        <div className="flex flex-col divide-y divide-ash overflow-hidden rounded-lg border border-ash bg-canvas-muted">
          {rows.map(({ icon: Icon, title, value, cta, onClick }) => (
            <div key={title} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-2.5 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-black/5">
                  <Icon className="size-4 text-charcoal" aria-hidden />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-charcoal">{title}</div>
                  <p className="truncate text-xs font-medium text-fog">{value}</p>
                </div>
              </div>
              {cta ? (
                <button
                  type="button"
                  onClick={onClick}
                  disabled={finishing}
                  aria-label={`${cta}: ${title}`}
                  className="flex h-7 shrink-0 items-center rounded-lg border border-ash bg-white px-2.5 text-sm font-medium text-charcoal outline-none transition-[background-color,transform] hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-black/50 active:scale-[0.98]"
                >
                  {cta}
                </button>
              ) : (
                <CircleCheck className="mr-1.5 size-5 shrink-0 fill-vivid-green text-white" aria-label="Gotowe" />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The finish's own heading, focused on arrival like every step's. */
function StepTitle({ children }: { children: React.ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <h1 ref={heading} tabIndex={-1} className="text-pretty text-center text-xl font-semibold text-midnight-ink outline-none">
      {children}
    </h1>
  );
}
