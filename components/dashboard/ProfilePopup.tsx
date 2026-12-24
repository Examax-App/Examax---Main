"use client";

import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { useId, useState } from "react";
import { Check, Compass } from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { CHECKBOX_ON, EXAM_TILE, Select, field } from "@/components/dashboard/kit";
import { SubjectMark } from "@/components/dashboard/pieces";
import { Button, ToggleGroup } from "@/components/dashboard/ui";
import { E8Icon } from "@/components/ui/E8Icon";
import { MaturaIcon } from "@/components/ui/MaturaIcon";
import { Sheet } from "@/components/ui/Sheet";
import { SUBJECT_DATA, SUBJECT_IDS } from "@/lib/dashboard/curriculum";
import { formatDateLong } from "@/lib/dashboard/engine";
import { addExamProfile, updateExamProfile } from "@/lib/dashboard/store";
import type { ExamKind, ExamProfile, SubjectId } from "@/lib/dashboard/types";
import { E8_DATE, EXAM_SESSIONS, MATURA_DATE, type ExamSession } from "@/lib/examDates";
import { cn } from "@/lib/cn";

/*
 * A profile added — or edited — in the app's right side sheet (dub's partner
 * and customer drawers), with the fields of dub's "Create a workspace" modal
 * (dashboardScreens/image copy 21.png): the exam as the segmented control
 * beside its official mark, the level, the subjects as checkbox rows, the
 * date (the next official session, editable) beside the pace, and the black
 * button in the sheet's footer. The X, Escape and the backdrop cancel.
 * Settings › Profile egzaminów and the rail's switcher open this same one.
 */

const LABEL = "mb-1.5 block text-[13px] font-medium text-charcoal";
const SELECT = field({ size: "h-9 w-full pl-3 pr-9 text-left text-sm", className: "cursor-pointer truncate" });

const isoDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
/** The next official session for an exam (lib/examDates.ts, approximate until CKE publishes the timetable). */
const sessionFor = (exam: ExamKind) => isoDay(exam === "e8" ? E8_DATE : MATURA_DATE);

/** An exam's sessions; a student still choosing sees the matura's, as the default date is its main session. */
const sessionsFor = (exam: ExamKind) => EXAM_SESSIONS[exam === "e8" ? "e8" : "matura"];
const MONTH = new Intl.DateTimeFormat("pl-PL", { month: "long", year: "numeric" });
/** "4 maja 2027 · termin główny", or the month alone for a session CKE has not dated yet. */
const sessionLabel = (session: ExamSession) => `${session.dated ? formatDateLong(session.date) : MONTH.format(new Date(`${session.date}T00:00:00`))} · ${session.name}`;

export function ProfilePopup({ editing, onClose }: { editing: ExamProfile | "new" | null; onClose: () => void }) {
  const id = useId();
  // The sheet stays mounted so it can slide in and out: the last profile is kept through the slide-out, and each opening starts a fresh form.
  const [previous, setPrevious] = useState(editing);
  const [shown, setShown] = useState(editing);
  const [opening, setOpening] = useState(0);
  if (editing !== previous) {
    setPrevious(editing);
    if (editing !== null) {
      setShown(editing);
      setOpening((count) => count + 1);
    }
  }
  const profile = shown && shown !== "new" ? shown : null;
  const formId = `${id}-form`;

  return (
    <Sheet
      open={editing !== null}
      onClose={onClose}
      title={profile ? "Edytuj profil" : "Nowy profil"}
      bar
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Anuluj
          </Button>
          <Button type="submit" form={formId}>
            {profile ? "Zapisz" : "Dodaj profil"}
          </Button>
        </>
      }
    >
      <ProfileForm key={opening} id={formId} profile={profile} onDone={onClose} />
    </Sheet>
  );
}

/** The sheet's fields, as one form the footer's button submits. */
function ProfileForm({ id, profile, onDone }: { id: string; profile: ExamProfile | null; onDone: () => void }) {
  const router = useDashboardRouter();
  const { notify } = useDashboard();
  const [exam, setExam] = useState<ExamKind>(profile?.exam ?? "matura");
  const [level, setLevel] = useState<ExamProfile["level"]>(profile?.level ?? "basic");
  // D2: the subject sat at the extended level; "none" (brak rozszerzenia) keeps every subject on the basic level.
  const [extendedSubject, setExtendedSubject] = useState<SubjectId | "none">(profile?.extendedSubject ?? "none");
  const extended = exam === "matura" && level === "extended";
  const [subjects, setSubjects] = useState<SubjectId[]>(profile?.subjects ?? ["math"]);
  // The date follows the exam until the student sets one.
  const [date, setDate] = useState<string | null>(profile?.examDate ?? null);
  const [pace, setPace] = useState(String(profile?.pace ?? 5));
  const examDate = date ?? sessionFor(exam);
  // A saved date that is no session of this exam stays, as its own first option, rather than changing unasked.
  const sessions = sessionsFor(exam);
  const dateOptions = [...(sessions.some((session) => session.date === examDate) ? [] : [{ value: examDate, label: formatDateLong(examDate) }]), ...sessions.map((session) => ({ value: session.date, label: sessionLabel(session) }))];
  // Changing the exam lets go of a session picked for the other one, so the date follows the exam again.
  const pickExam = (next: ExamKind) => {
    if (date && sessions.some((session) => session.date === date) && !sessionsFor(next).some((session) => session.date === date)) setDate(null);
    setExam(next);
  };

  const save = () => {
    const patch = { exam, level, extendedSubject: extended && extendedSubject !== "none" ? extendedSubject : null, subjects, pace: Number(pace) as ExamProfile["pace"], examDate };
    if (profile) {
      updateExamProfile(profile.id, patch);
      notify("Zapisano profil. Roadmapa przeliczyła się sama.");
    } else {
      addExamProfile(patch);
      notify("Dodano profil egzaminu. Roadmapa jest gotowa.");
      router.push("/dashboard/roadmap");
    }
    onDone();
  };

  const Mark = exam === "e8" ? E8Icon : exam === "matura" ? MaturaIcon : null;
  // Enter saves from anywhere but a button, which keeps its own press.
  const enterSaves = (event: React.KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== "Enter" || (event.target as HTMLElement).closest("button")) return;
    event.preventDefault();
    event.currentTarget.requestSubmit();
  };

  return (
    <form
      id={id}
      onKeyDown={enterSaves}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      className="flex flex-col p-5"
    >
      <div>
        <span className={LABEL}>Egzamin</span>
        <div className="flex items-center gap-3">
          {/* The official marks are drawn for a light ground: a white tile, a muted grey one in the dark theme. */}
          <span aria-hidden className={cn("grid size-10 shrink-0 place-items-center rounded-lg border border-ash", EXAM_TILE)}>
            {Mark ? <Mark className="h-5 w-7" /> : <Compass className="size-[18px] text-steel [html[data-dashboard-theme=dark]_&]:text-[#525252]" strokeWidth={1.75} />}
          </span>
          <ToggleGroup<ExamKind>
            stretch
            label="Egzamin"
            value={exam}
            onChange={pickExam}
            className="min-w-0 flex-1"
            options={[
              { value: "matura", label: "Matura" },
              { value: "e8", label: "Ósmoklasisty" },
              { value: "exploring", label: "Nie wiem" },
            ]}
          />
        </div>
      </div>
      {/* The level folds away for an exam without one, so the fields below glide instead of jumping. */}
      <div inert={exam !== "matura"} className={cn("grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none", exam === "matura" ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
        <div className="overflow-hidden">
          <div className="pt-4">
            <span className={LABEL}>Poziom</span>
            <ToggleGroup<ExamProfile["level"]>
              stretch
              label="Poziom"
              value={level}
              onChange={setLevel}
              options={[
                { value: "basic", label: "Podstawowy" },
                { value: "extended", label: "Rozszerzony" },
              ]}
            />
          </div>
          {/* The extended subject folds in under the level the same way, only at the extended level. */}
          <div inert={!extended} className={cn("grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none", extended ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
            <div className="overflow-hidden">
              <div className="pt-4">
                <label htmlFor={`${id}-extended`} className={LABEL}>
                  Przedmiot rozszerzony
                </label>
                <Select
                  id={`${id}-extended`}
                  value={extendedSubject}
                  onChange={(value) => setExtendedSubject(value as SubjectId | "none")}
                  trigger={SELECT}
                  options={[...SUBJECT_IDS.map((subject) => ({ value: subject, label: SUBJECT_DATA[subject].name })), { value: "none", label: "Brak rozszerzenia" }]}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="mt-4">
        <span className={LABEL}>Przedmioty</span>
        {/* One list of checkbox rows; the last subject can't be unticked. */}
        <div role="group" aria-label="Przedmioty" className="flex flex-col divide-y divide-ash overflow-hidden rounded-lg border border-ash">
          {SUBJECT_IDS.map((subject) => {
            const checked = subjects.includes(subject);
            return (
              <button
                key={subject}
                type="button"
                role="checkbox"
                aria-checked={checked}
                onClick={() => {
                  const next = checked ? subjects.filter((candidate) => candidate !== subject) : [...subjects, subject];
                  if (next.length) setSubjects(SUBJECT_IDS.filter((candidate) => next.includes(candidate)));
                }}
                className="flex h-9 items-center gap-3 px-3 text-left text-sm outline-none transition-colors hover:bg-canvas-muted focus-visible:bg-canvas-muted"
              >
                <span aria-hidden className={cn("grid size-4 shrink-0 place-items-center rounded border transition-colors", checked ? CHECKBOX_ON : "border-smoke bg-white [html[data-dashboard-theme=dark]_&]:bg-transparent")}>
                  {checked ? <Check className="size-3" strokeWidth={3} /> : null}
                </span>
                <SubjectMark subject={subject} size="xs" />
                <span className="text-charcoal">{SUBJECT_DATA[subject].name}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <label htmlFor={`${id}-date`} className={LABEL}>
            Data egzaminu
          </label>
          <Select id={`${id}-date`} value={examDate} onChange={setDate} trigger={SELECT} options={dateOptions} />
        </div>
        <div className="min-w-0">
          <label htmlFor={`${id}-pace`} className={LABEL}>
            Tempo nauki
          </label>
          <Select id={`${id}-pace`} value={pace} onChange={setPace} trigger={SELECT} options={[{ value: "3", label: "3 dni w tygodniu" }, { value: "5", label: "5 dni w tygodniu" }, { value: "7", label: "Codziennie" }]} />
        </div>
      </div>
      <p className="mt-1.5 text-xs text-fog">Orientacyjna. Harmonogram ogłasza CKE.</p>
    </form>
  );
}
