"use client";

import { signOutAndLeave } from "@/lib/dashboard/session";
import { ProfilePopup } from "@/components/dashboard/ProfilePopup";
import { useState } from "react";
import Link from "next/link";
import { Check, Compass, CreditCard, House, LogOut, Plus, Route, Settings, UserRound } from "lucide-react";
import { Popover, RailTooltip } from "@/components/dashboard/Floating";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { ChoiceCards, EXAM_TILE } from "@/components/dashboard/kit";
import { Avatar } from "@/components/ui/Avatar";
import { BrandMark } from "@/components/ui/BrandMark";
import { E8Icon } from "@/components/ui/E8Icon";
import { MaturaIcon } from "@/components/ui/MaturaIcon";
import { AccentTile } from "@/components/ui/FeaturePill";
import { SUBJECT_DATA, SUBJECT_IDS, examName, profileName } from "@/lib/dashboard/curriculum";
import { PLAN_LIMITS } from "@/lib/dashboard/plans";
import { activeProfile, MAX_EXAM_PROFILES, setActiveProfile, useDashboardState } from "@/lib/dashboard/store";
import type { ExamKind, ExamProfile, Level, SubjectId } from "@/lib/dashboard/types";
import type { IconComponent } from "@/lib/icon";
import { cn } from "@/lib/cn";
import { useAccountEmail } from "@/lib/dashboard/accountEmail";

/*
 * The rail's two menus: the exam profile's and the student's.
 *
 * Dub's workspace switcher becomes the exam-profile switcher (§72): each
 * profile — an exam, a level and its subjects — keeps its own roadmap,
 * analytics, progress and recommendations, so the whole dashboard is scoped
 * to the one chosen here. Its trigger is the hero film's workspace mark, the
 * Examax glyph in a black circle; the menu shows each exam with CKE's own
 * mark, never redrawn. "Dodaj egzamin" opens dub's "Create a workspace"
 * dialog (screenshot "image copy 21"). The student's menu sits at the foot.
 */

/* On the dark theme a 5% tint over the black canvas cannot be seen, so the hover and open states take twice as much there. */
const RAIL_TRIGGER =
  "group relative flex size-11 items-center justify-center rounded-lg outline-none transition-colors duration-150 hover:bg-black/5 active:bg-black/10 focus-visible:ring-2 focus-visible:ring-black/50 data-[state=open]:bg-black/10 [html[data-dashboard-theme=dark]_&]:hover:bg-black/10 [html[data-dashboard-theme=dark]_&]:active:bg-black/15 [html[data-dashboard-theme=dark]_&]:data-[state=open]:bg-black/15";

/** A profile's exam mark on a white disc — the slot dub fills with a workspace's logo. */
export function ExamMark({ exam, size = "md" }: { exam: ExamKind; size?: "sm" | "md" | "lg" }) {
  const Mark = exam === "e8" ? E8Icon : exam === "matura" ? MaturaIcon : null;
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-full ring-1 ring-black/[0.06]", Mark ? cn(EXAM_TILE, "[html[data-dashboard-theme=dark]_&]:ring-[rgb(255_255_255/0.1)]") : "bg-white", size === "lg" ? "size-10" : size === "md" ? "size-9" : "size-6")}>
      {Mark ? <Mark className={size === "lg" ? "h-5 w-7" : size === "md" ? "h-[18px] w-[26px]" : "h-3 w-[18px]"} /> : <Compass className={cn("text-steel", size === "sm" ? "size-3.5" : "size-4")} strokeWidth={1.75} />}
    </span>
  );
}

export function ExamSwitcher() {
  const state = useDashboardState();
  const { notify } = useDashboard();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const profile = activeProfile(state);
  const plan = PLAN_LIMITS[state.plan].name;

  return (
    <>
      <RailTooltip label="Examax" description={`${profileName(profile)} · ${examName(profile)} · plan ${plan}`} disabled={open}>
        <Popover
          open={open}
          onOpenChange={setOpen}
          side="right"
          label="Twoje egzaminy"
          className="w-72"
          trigger={(props) => (
            <button type="button" {...props} data-tour="profile" aria-label={`Examax — ${profileName(profile)}. Zmień profil egzaminu`} className={RAIL_TRIGGER}>
              <span aria-hidden className="grid size-8 place-items-center rounded-full bg-[#171717] transition-transform duration-150 group-active:scale-95">
                <BrandMark className="h-[15px] text-[#ffffff]" />
              </span>
            </button>
          )}
        >
          <div className="text-sm">
            <div className="flex flex-col gap-2.5 border-b border-ash p-3">
              <div className="flex items-center gap-2.5">
                <ExamMark exam={profile.exam} size="lg" />
                <div className="min-w-0">
                  <p className="truncate font-medium leading-5 text-charcoal">{profileName(profile)}</p>
                  <p className="truncate text-xs leading-tight text-fog">
                    {examName(profile)} · plan {plan}
                  </p>
                </div>
              </div>
              <div className="flex gap-1">
                <MenuChip href="/dashboard/settings/exam" icon={Settings} onPick={() => setOpen(false)}>
                  Ustawienia
                </MenuChip>
                <MenuChip href="/dashboard/roadmap" icon={Route} onPick={() => setOpen(false)}>
                  Roadmapa
                </MenuChip>
              </div>
            </div>
            <div className="p-1">
              <p className="px-2 py-2 text-xs font-medium text-fog">Profile egzaminów</p>
              <ul className="flex flex-col gap-0.5">
                {state.profiles.map((candidate) => {
                  const current = candidate.id === profile.id;
                  return (
                    <li key={candidate.id}>
                      <button
                        type="button"
                        aria-pressed={current}
                        onClick={() => {
                          setOpen(false);
                          if (current) return;
                          setActiveProfile(candidate.id);
                          notify(`Przełączono na profil: ${profileName(candidate)}.`);
                        }}
                        className={cn(
                          "relative flex w-full items-center gap-2 rounded-md px-2 py-2 pr-8 text-left outline-none transition-colors duration-75 hover:bg-ash/50 active:bg-ash/80 focus-visible:ring-2 focus-visible:ring-black/50",
                          current && "bg-ash/50",
                        )}
                      >
                        <ExamMark exam={candidate.exam} size="sm" />
                        <span className="min-w-0">
                          <span className="block truncate text-charcoal">{profileName(candidate)}</span>
                          <span className="block truncate text-xs text-fog">{examName(candidate)}</span>
                        </span>
                        {current ? <Check className="absolute right-3 size-4 text-charcoal" strokeWidth={2} aria-hidden /> : null}
                      </button>
                    </li>
                  );
                })}
                {state.profiles.length < MAX_EXAM_PROFILES ? (
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        setAdding(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-steel outline-none transition-colors duration-75 hover:bg-ash/50 hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50"
                    >
                      <span aria-hidden className="grid size-6 place-items-center rounded-full border border-dashed border-smoke">
                        <Plus className="size-3.5" strokeWidth={2} />
                      </span>
                      Dodaj egzamin
                    </button>
                  </li>
                ) : null}
              </ul>
            </div>
          </div>
        </Popover>
      </RailTooltip>
      <ProfilePopup editing={adding ? "new" : null} onClose={() => setAdding(false)} />
    </>
  );
}

function MenuChip({ href, icon: Icon, onPick, children }: { href: string; icon: IconComponent; onPick: () => void; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      onClick={onPick}
      className="flex items-center gap-2 rounded-lg border border-ash px-2 py-1 text-slate outline-none transition-colors duration-75 hover:bg-paper-mist active:bg-ash/80 focus-visible:ring-2 focus-visible:ring-black/50"
    >
      <Icon className="size-4 text-graphite" strokeWidth={1.75} aria-hidden />
      {children}
    </Link>
  );
}

/** The exam, level and subjects of a new profile (§72) — also used by the onboarding's profile step. */
export function ProfileFields({ value, onChange }: { value: Pick<ExamProfile, "exam" | "level" | "subjects">; onChange: (value: Pick<ExamProfile, "exam" | "level" | "subjects">) => void }) {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="mb-2 text-sm font-medium text-charcoal">Egzamin</p>
        <ChoiceCards<ExamKind>
          label="Egzamin"
          columns={3}
          value={value.exam}
          onChange={(exam) => onChange({ ...value, exam })}
          options={[
            { value: "e8", title: "Ósmoklasisty", detail: "Matematyka, polski, angielski", mark: <ExamMark exam="e8" size="sm" /> },
            { value: "matura", title: "Matura", detail: "Podstawa lub rozszerzenie", mark: <ExamMark exam="matura" size="sm" /> },
            { value: "exploring", title: "Jeszcze wybieram", detail: "Elastyczny profil", mark: <ExamMark exam="exploring" size="sm" /> },
          ]}
        />
      </div>
      {value.exam === "matura" ? (
        <div>
          <p className="mb-2 text-sm font-medium text-charcoal">Poziom</p>
          <ChoiceCards<Level>
            label="Poziom"
            value={value.level}
            onChange={(level) => onChange({ ...value, level })}
            options={[
              { value: "basic", title: "Podstawowy", detail: "Obowiązkowy dla każdego" },
              { value: "extended", title: "Rozszerzony", detail: "Dokłada tematy z rozszerzenia" },
            ]}
          />
        </div>
      ) : null}
      <div>
        <p className="mb-2 text-sm font-medium text-charcoal">Przedmioty</p>
        <div role="group" aria-label="Przedmioty" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {SUBJECT_IDS.map((subject: SubjectId) => {
            const data = SUBJECT_DATA[subject];
            const checked = value.subjects.includes(subject);
            return (
              <button
                key={subject}
                type="button"
                role="checkbox"
                aria-checked={checked}
                onClick={() => {
                  const subjects = checked ? value.subjects.filter((candidate) => candidate !== subject) : [...value.subjects, subject];
                  if (subjects.length) onChange({ ...value, subjects: SUBJECT_IDS.filter((candidate) => subjects.includes(candidate)) });
                }}
                className={cn(
                  "flex h-11 items-center gap-2.5 rounded-lg border px-3 text-left text-sm outline-none transition-[border-color,box-shadow] focus-visible:ring-2 focus-visible:ring-black/50",
                  checked ? "border-charcoal ring-1 ring-charcoal" : "border-ash hover:border-smoke",
                )}
              >
                <AccentTile icon={data.icon} accent={data.accent} size="xs" />
                <span className="min-w-0 flex-1 truncate text-charcoal">{data.name}</span>
                <span aria-hidden className={cn("grid size-4 shrink-0 place-items-center rounded border transition-colors", checked ? "border-charcoal bg-charcoal text-white" : "border-smoke")}>
                  {checked ? <Check className="size-3" strokeWidth={3} /> : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** The student's picture if they chose one, otherwise their initials. */
export function StudentAvatar({ size = "rail", className }: { size?: "rail" | "md" | "lg" | "fill"; className?: string }) {
  const state = useDashboardState();
  const email = useAccountEmail();
  const name = `${state.profile.firstName} ${state.profile.lastName}`.trim() || email || "";
  if (state.profile.avatar) {
    const box = { rail: "size-7", md: "size-8", lg: "size-12", fill: "size-full" }[size];
    // A data URL the student picked in Settings › Ogólne; next/image cannot optimise it.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={state.profile.avatar} alt="" draggable={false} className={cn("select-none rounded-full object-cover", box, className)} />;
  }
  // The initials are part of the picture, not text: ⌘A on the page leaves them unselected.
  return <Avatar name={name} size={size} className={cn("select-none", className)} />;
}

const USER_ITEM =
  "flex w-full items-center gap-x-4 rounded-md px-2.5 py-1.5 text-left text-sm text-steel outline-none transition-colors duration-75 hover:bg-ash/50 active:bg-ash/80 focus-visible:ring-2 focus-visible:ring-black/50";

export function UserMenu() {
  const state = useDashboardState();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const name = `${state.profile.firstName} ${state.profile.lastName}`.trim();
  const accountEmail = useAccountEmail();

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      side="top"
      label="Twoje konto"
      className="min-w-56"
      trigger={(props) => (
        <button type="button" {...props} aria-label="Twoje konto" className={RAIL_TRIGGER}>
          <StudentAvatar size="md" />
        </button>
      )}
    >
      <div className="flex flex-col gap-px p-2">
        <div className="px-2 pb-2">
          <p className="truncate text-sm font-medium text-charcoal">{name || "Twoje konto"}</p>
          {accountEmail ? <p className="truncate text-sm text-fog">{accountEmail}</p> : null}
        </div>
        <Link href="/dashboard/settings" onClick={close} className={USER_ITEM}>
          <UserRound className="size-4 text-fog" strokeWidth={1.75} aria-hidden />
          Ustawienia konta
        </Link>
        <Link href="/dashboard/settings/billing" onClick={close} className={USER_ITEM}>
          <CreditCard className="size-4 text-fog" strokeWidth={1.75} aria-hidden />
          Subskrypcja
        </Link>
        {/* The platform guide lives in Ustawienia (Przewodnik po panelu), not in this menu (2026-11-18). */}
        <Link href="/" onClick={close} className={USER_ITEM}>
          <House className="size-4 text-fog" strokeWidth={1.75} aria-hidden />
          Strona główna
        </Link>
        <button
          type="button"
          onClick={() => {
            close();
            // The dev tool student has no account to sign out of: the sample account closes instead (D2), and a real
            // Main session under it stays signed in. Imported here only, so it never reaches the production build.
            if (process.env.NODE_ENV === "development" && document.cookie.split("; ").includes("examax-dev-student=1")) {
              void import("@/lib/dashboard/sampleAccount").then(({ closeSampleAccount }) => closeSampleAccount());
              return;
            }
            // A real account: data released, signed out in the browser, one full navigation to "/" (session.ts).
            void signOutAndLeave();
          }}
          className={USER_ITEM}
        >
          <LogOut className="size-4 text-fog" strokeWidth={1.75} aria-hidden />
          Wyloguj się
        </button>
      </div>
    </Popover>
  );
}
