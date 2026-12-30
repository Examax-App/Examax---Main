import { Check } from "lucide-react";
import { Tag } from "@/components/enterprise/pieces";
import { SUBJECTS } from "@/components/progress/events";
import { SubjectMark } from "@/components/progress/SubjectMark";
import { STUDENTS, type StudentKey, type TopicState } from "@/components/tutors/data";
import { E8Icon } from "@/components/ui/E8Icon";
import { MaturaIcon } from "@/components/ui/MaturaIcon";
import { cn } from "@/lib/cn";

/** A state: a neutral pill, and a small ring, dot or tick that says how far it is. */
export function State({ mark, className, children }: { mark: "ring" | "dot" | "check"; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-paper-mist px-2 text-xs font-medium text-charcoal", className)}>
      {mark === "check" ? <Check className="size-3 text-electric-blue" strokeWidth={2.75} /> : <span className={cn("size-1.5 rounded-full", mark === "dot" ? "bg-electric-blue" : "border border-fog")} />}
      {children}
    </span>
  );
}

/** A topic's state. Only a mastered one is green, as in the app. */
export function TopicTag({ state }: { state: TopicState }) {
  if (state === "Opanowany")
    return (
      <Tag tone="green" icon={Check}>
        {state}
      </Tag>
    );
  return <State mark={state === "W nauce" ? "dot" : "ring"}>{state}</State>;
}

/** What a student learns and for which exam, with our marks. */
export function SubjectLine({ who, className }: { who: StudentKey; className?: string }) {
  const { subject, exam } = STUDENTS[who];
  const Exam = exam === "e8" ? E8Icon : MaturaIcon;
  return (
    <span className={cn("flex items-center gap-1.5 whitespace-nowrap text-xs text-steel", className)}>
      <SubjectMark subject={subject} />
      {SUBJECTS[subject].name}
      <Exam className="ml-1 h-4 w-auto" />
      <span className="sr-only">{exam === "e8" ? "egzamin ósmoklasisty" : "matura"}</span>
    </span>
  );
}
