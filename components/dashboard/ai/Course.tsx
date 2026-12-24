"use client";

import { useOpenSession, useStartPress } from "@/components/dashboard/useStarting";
import { startUnderWay } from "@/lib/dashboard/starting";
import Link from "next/link";
import { Check } from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { useStartPractice } from "@/components/dashboard/pieces";
import { buttonClass, Button } from "@/components/dashboard/ui";
import { TextShimmer } from "@/components/ui/TextShimmer";
import { courseReason, type Course } from "@/lib/ai/course";
import { connectionDown, useOffline } from "@/lib/dashboard/connection";
import { tasks } from "@/lib/dashboard/content";
import { stepReply, stepState } from "@/lib/dashboard/courses";
import { TOPICS } from "@/lib/dashboard/curriculum";
import { DataError } from "@/lib/dashboard/data/contract";
import { refreshPracticeUsage } from "@/lib/dashboard/data/practiceUsage";
import { dataSource } from "@/lib/dashboard/data/source";
import { scoreAnswers, stepsStopped } from "@/lib/dashboard/engine";
import { practiceRefusal, refusalFromError } from "@/lib/dashboard/limits";
import { createPractice, getState, openStep, useDashboardState } from "@/lib/dashboard/store";
import type { Chat, ChatMessage, Practice } from "@/lib/dashboard/types";
import { cn } from "@/lib/cn";

/*
 * A course in the conversation (AI-TEACH item 3): its steps in their order on the card every other proposal has. A
 * step's name opens its explanation, written once and kept here; beside it, its CKE tasks as an ordinary training.
 */

/** Starts a step's own tasks, or the ones left of it: those still in the bank, in the course's order. */
function useStartStep() {
  const open = useOpenSession();
  const { notify, notifyLimit } = useDashboard();
  const { press, busy } = useStartPress();
  const run = async (course: Course, n: number, ids: string[]): Promise<string | null> => {
    const under = startUnderWay();
    if (connectionDown()) {
      notify("Wymaga połączenia", "error");
      return null;
    }
    const step = course.steps[n];
    const state = getState();
    const local = practiceRefusal(state, { count: ids.length });
    if (local) {
      notifyLimit(local);
      return null;
    }
    try {
      const session = await dataSource.getQuestions({ subject: course.subject, exam: course.exam, ...(course.level ? { level: course.level } : {}), topicKeys: [], difficulty: "mixed", count: ids.length, mode: "learning", taskIds: ids, skipMissing: true });
      const picked = (session.order ?? session.tasks).map((task) => task.id);
      void refreshPracticeUsage();
      // A concept's course practises the topic it belongs to, as the roadmap knows it.
      const key = TOPICS[course.topic.key] ? course.topic.key : course.topic.key.slice(0, course.topic.key.lastIndexOf("."));
      const id = createPractice({ title: step.title, subject: course.subject, topicIds: TOPICS[key] ? [key] : [], difficulty: "mixed", mode: "learning", count: picked.length, ...(course.level ? { level: course.level } : {}) }, "ai", courseReason(course), picked);
      return await open(id, under);
    } catch (error) {
      const refusal = refusalFromError(error, state.plan);
      if (refusal) notifyLimit(refusal);
      else if (error instanceof DataError && error.message === "task_in_simulation") notify("Te zadania są w trwającej symulacji. Wróć do nich po jej zakończeniu.");
      else if (error instanceof DataError && error.message === "no_tasks") notify("Tych zadań nie ma już w bazie.");
      else notify("Nie udało się wczytać zadań. Spróbuj ponownie.", "error");
      return null;
    }
  };
  return { start: (course: Course, n: number, ids: string[] = course.steps[n].tasks) => void press("step", () => run(course, n, ids)), busy: busy("step") };
}

/** The app's own review of a finished step's mistakes (as in its report); it doesn't count toward the day's limit. */
function RepeatMistakes({ practice, wrong, n, primary }: { practice: Practice; wrong: string[]; n: number; primary: boolean }) {
  const offline = useOffline();
  const start = useStartPractice();
  const { press, busy } = useStartPress();
  const repeat = () => {
    const { title, subject, topicIds, difficulty, level } = practice;
    return start({ title: `Powtórka: ${title}`, subject, topicIds, difficulty, mode: "review", count: wrong.length, ...(level ? { level } : {}) }, "review", `Błędne zadania z treningu „${title}”.`, wrong);
  };
  return (
    <Button variant={primary ? "primary" : "secondary"} size="xs" busy={busy("repeat")} disabled={offline} aria-label={`Powtórz błędy z kroku ${n + 1}`} onClick={() => void press("repeat", repeat)}>
      Powtórz błędy
    </Button>
  );
}

/** A step's tasks: start them, go on, or the result once finished, with its mistakes to repeat, then the tasks it ended without. */
export function StepTasks({ course, at, n, primary = false }: { course: Course; at: string; n: number; primary?: boolean }) {
  const state = useDashboardState();
  const offline = useOffline();
  const { start, busy } = useStartStep();
  const { practice, wrong, left, next } = stepState(state, course, at, n);
  const count = course.steps[n].tasks.length;
  if (practice?.status === "completed") {
    const { points, max } = scoreAnswers(practice.questionIds, practice.answers);
    return (
      <span className="flex shrink-0 items-center gap-1 max-sm:flex-col-reverse max-sm:items-end">
        <Link href={`/dashboard/training/${practice.id}`} aria-label={`Wynik kroku ${n + 1}: ${points} z ${max} pkt`} className={buttonClass("ghost", "xs", "shrink-0 tabular-nums")}>
          {points}/{max} pkt
        </Link>
        {next ? (
          <Link href={`/dashboard/training/session/${next.id}`} aria-label={`Kontynuuj ${wrong.length ? "powtórkę" : "zadania"} kroku ${n + 1}`} className={buttonClass(primary ? "primary" : "secondary", "xs", "shrink-0")}>
            Kontynuuj
          </Link>
        ) : wrong.length ? (
          <RepeatMistakes practice={practice} wrong={wrong} n={n} primary={primary} />
        ) : left.length ? (
          <Button variant={primary ? "primary" : "secondary"} size="xs" busy={busy} disabled={offline} aria-label={`Dokończ zadania kroku ${n + 1}`} onClick={() => start(course, n, left)}>
            Dokończ
          </Button>
        ) : null}
      </span>
    );
  }
  if (practice)
    return (
      <Link href={`/dashboard/training/session/${practice.id}`} aria-label={`Kontynuuj zadania kroku ${n + 1}`} className={buttonClass(primary ? "primary" : "secondary", "xs", "shrink-0")}>
        Kontynuuj
      </Link>
    );
  return (
    <Button variant={primary ? "primary" : "secondary"} size="xs" busy={busy} disabled={offline} aria-label={`Rozwiąż zadania kroku ${n + 1}`} onClick={() => start(course, n)}>
      {primary ? `Rozwiąż ${tasks(count)} CKE` : "Zadania"}
    </Button>
  );
}

/** The course card's rows; before "Zezwól", and after "Nie teraz", they are only read. */
export function CourseSteps({ chat, message, course, allowed }: { chat: Chat; message: ChatMessage; course: Course; allowed: boolean }) {
  const state = useDashboardState();
  const offline = useOffline();
  const writing = chat.messages.some((candidate) => candidate.streaming);
  const stopped = stepsStopped(chat, state);
  return (
    <ol className="divide-y divide-ash">
      {course.steps.map((step, n) => {
        const { opened, reply } = stepReply(chat, message.serverId, n);
        const done = stepState(state, course, message.at, n).understood;
        const open = () => {
          if (reply) document.getElementById(`message-${reply.id}`)?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
          else if (message.serverId) openStep(chat.id, message.serverId, n);
        };
        const words = (
          <>
            <span className={cn("block text-pretty text-[13.5px] font-medium leading-5 text-charcoal", allowed && "group-enabled/step:group-hover/step:underline underline-offset-2")}>{step.title}</span>
            {/* Never the name of a skill: what the tasks have in common is their topic. */}
            <span className="mt-0.5 block text-[12.5px] leading-[18px] text-fog">{opened && !reply && writing ? <TextShimmer className="font-normal">Piszę wyjaśnienie…</TextShimmer> : `${tasks(step.tasks.length)} CKE: ${step.name ?? course.topic.name}`}</span>
          </>
        );
        return (
          <li key={n} className="flex items-center gap-3 px-3 py-2.5">
            <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-medium tabular-nums", done ? "bg-soft-blue text-electric-blue" : "border border-ash text-steel")}>
              {done ? <Check className="size-3.5" strokeWidth={2.5} /> : n + 1}
            </span>
            {allowed ? (
              <button type="button" disabled={!reply && (writing || offline || stopped)} onClick={open} className="group/step min-w-0 flex-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-black/50 disabled:cursor-default">
                <span className="sr-only">{`Krok ${n + 1}: `}</span>
                {words}
              </button>
            ) : (
              <span className="min-w-0 flex-1">{words}</span>
            )}
            {allowed ? <StepTasks course={course} at={message.at} n={n} /> : null}
          </li>
        );
      })}
    </ol>
  );
}
