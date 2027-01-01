"use client";

import { useStartPress } from "@/components/dashboard/useStarting";
import { TRAINING_LENGTHS } from "@/lib/dashboard/plans";
import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { useOffline } from "@/lib/dashboard/connection";
import { NeedsConnection } from "@/components/dashboard/OfflineBanner";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Layers, ListChecks, Route, ScanSearch, X } from "lucide-react";
import { tasks } from "@/lib/dashboard/content";
import { AgentFace } from "@/components/dashboard/ai/faces";
import { Badge, CHECK_DISC, Callout, SELECTABLE, SELECTED, type BadgeTone } from "@/components/dashboard/kit";
import { Frost, useStartPractice, useStudy } from "@/components/dashboard/pieces";
import { TwinkleField } from "@/components/dashboard/TwinkleField";
import { Button, InfoTip, ToggleGroup } from "@/components/dashboard/ui";
import { Modal } from "@/components/ui/Modal";
import { LimitLine, PlanLimitsTip } from "@/components/dashboard/PracticeLimit";
import { isMistakeReview, practiceRefusal } from "@/lib/dashboard/limits";
import { NO_MISTAKES, mistakesOf } from "@/lib/dashboard/mistakes";
import { useReviewMistakes } from "@/lib/dashboard/data/reviewMistakes";
import { accentStyles, type Accent } from "@/components/ui/FeaturePill";
import type { CatalogMark } from "@/lib/dashboard/catalog";
import { SUBJECT_DATA, TOPICS, inScope, topicIdFor } from "@/lib/dashboard/curriculum";
import { DIFFICULTY_LABEL, MODE_LABEL, diagnosticIds, diagnosticTitle, practiceLimit } from "@/lib/dashboard/engine";
import type { TrainingSpec } from "@/lib/dashboard/library";
import type { DashboardState, ExamProfile, PracticeConfig, PracticeMode, PracticeOrigin } from "@/lib/dashboard/types";
import type { IconComponent } from "@/lib/icon";
import { useMediaQuery } from "@/lib/hooks";
import { cn } from "@/lib/cn";

/*
 * What Trening's library (TrainingLibraryView) and its marketplace
 * (DiscoverView) share: dub's program card (categories.png), its labelled
 * facts, the marks a card can carry, and the preview that opens before a
 * training starts — nothing starts on one click.
 */

export type Fact = { label: string; icon: IconComponent; value: string; href?: string };

/** One way to start, as a row in the preview: what it is, its size, and what it does. */
export type Choice = { id: string; label: string; detail: string; recommended?: boolean; /** Starts a training, and gives its id; the popup stays until it is on the screen. */ start?: () => Promise<string | null>; /** Opens something else; the popup closes first. */ run?: () => void };

/** What the preview shows and starts. With `choices`, the preview offers those rows (the recommended one picked) instead of its mode and length. */
export type Preview = { title: string; description: string; spec: TrainingSpec; mark: React.ReactNode; choices?: Choice[] };

/** The spec's topic ids inside the student's exam, or null when it asks for topics and none of them is in scope. */
function scopedTopics(spec: TrainingSpec, profile: ExamProfile): string[] | null {
  if (!spec.topics?.length) return [];
  const subject = spec.subject ?? profile.subjects[0] ?? "math";
  const ids = spec.topics.map((name) => topicIdFor(subject, name)).filter((id) => inScope(TOPICS[id], profile));
  return ids.length ? ids : null;
}

/** Whether a library entry belongs on this student's page: their subject, and at least one topic in their exam. */
export function fits(spec: TrainingSpec, profile: ExamProfile) {
  if (spec.kind === "diagnostic") return true;
  if (spec.subject && !profile.subjects.includes(spec.subject)) return false;
  return scopedTopics(spec, profile) !== null;
}

/**
 * What an entry starts: the diagnostic quiz's cross-section, or the entry's
 * own settings — its topics inside the student's exam, or all of them when
 * the marketplace offers one from another level.
 */
export function launch(spec: TrainingSpec, title: string, profile: ExamProfile, state: DashboardState): { config: PracticeConfig; origin: PracticeOrigin; questionIds?: string[] } {
  const limit = practiceLimit(state);
  if (spec.kind === "diagnostic") {
    const diagnostic = diagnosticIds(profile, state, Math.min(spec.count, limit));
    return { config: { title: diagnosticTitle(diagnostic.subject), subject: diagnostic.subject, topicIds: [], difficulty: "medium", mode: "test", count: Math.min(spec.count, limit) }, origin: "diagnostic", questionIds: diagnostic.ids };
  }
  const subject = spec.subject ?? profile.subjects[0] ?? "math";
  const config: PracticeConfig = {
    title,
    subject,
    topicIds: scopedTopics(spec, profile) ?? (spec.topics ?? []).map((name) => topicIdFor(subject, name)),
    difficulty: spec.difficulty ?? state.settings.difficulty,
    mode: spec.mode,
    count: Math.min(spec.count, limit),
  };
  return { config, origin: spec.mode === "review" ? "review" : "library" };
}

/** The two facts under an entry: its size and mode, then its subject (or, on a featured slide, where the diagnostic's result goes). */
export function factsFor(spec: TrainingSpec, state: DashboardState, link = false): [Fact, Fact] {
  const size: Fact = { label: "Zestaw", icon: ListChecks, value: `${tasks(Math.min(spec.count, practiceLimit(state)))} · ${MODE_LABEL[spec.mode]}` };
  if (spec.kind === "diagnostic") return [size, link ? { label: "Wynik trafia do", icon: Route, value: "Roadmapa", href: "/dashboard/roadmap" } : { label: "Przedmiot", icon: Layers, value: "Wszystkie" }];
  if (!spec.subject) return [size, { label: "Przedmiot", icon: Layers, value: "Twoja roadmapa" }];
  const subject = SUBJECT_DATA[spec.subject];
  return [size, { label: "Przedmiot", icon: subject.icon, value: subject.name }];
}

/** The entry's icon and accent: its subject's, or the Diagnoza category's for the diagnostic quiz. */
export function iconFor(spec: Pick<TrainingSpec, "kind" | "subject">): { icon: IconComponent; accent: Accent } {
  return spec.kind === "diagnostic" ? { icon: ScanSearch, accent: "sapphire" } : SUBJECT_DATA[spec.subject ?? "math"];
}

/** The entry's subject as the dashboard draws it everywhere (SubjectMark's tinted chip), at dub's logo size. */
export function SubjectIcon({ spec, size = "lg" }: { spec: Pick<TrainingSpec, "kind" | "subject">; size?: "md" | "lg" }) {
  const { icon: Icon, accent } = iconFor(spec);
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center border border-black/5", accentStyles[accent].chip, size === "lg" ? "size-12 rounded-[13px]" : "size-10 rounded-[11px]")}>
      <Icon className={size === "lg" ? "size-7" : "size-6"} strokeWidth={2.5} />
    </span>
  );
}

/**
 * A marketplace entry's mark, drawn exactly as the library's SubjectIcon: the
 * training's own icon on its tinted chip, at dub's logo size. The specials
 * ("ink" marks) take the Diagnoza category's sapphire — no solid black
 * tiles, so Odkrywaj and the library read as one grid.
 */
export function CatalogMarkView({ mark, size = "lg" }: { mark: CatalogMark; size?: "md" | "lg" }) {
  const Icon = mark.icon;
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center border border-black/5", accentStyles[mark.tone === "ink" ? "sapphire" : mark.accent].chip, size === "lg" ? "size-12 rounded-[13px]" : "size-10 rounded-[11px]")}>
      <Icon className={size === "lg" ? "size-7" : "size-6"} strokeWidth={2.5} />
    </span>
  );
}

/** A labelled fact: the small grey label, then the icon and value — or a link out, as dub's website fact. */
export function FactList({ facts, narrowFirstOnly = false, className }: { facts: Fact[]; narrowFirstOnly?: boolean; className?: string }) {
  return (
    <dl className={cn("flex flex-wrap gap-x-8 gap-y-4", className)}>
      {facts.map(({ label, icon: Icon, value, href }, index) => (
        <div key={label} className={cn("min-w-0", narrowFirstOnly && index > 0 && "hidden @xs:block")}>
          <dt className="text-xs font-medium text-silver">{label}</dt>
          <dd className="mt-2 flex min-h-6 items-center">
            {href ? (
              <Link href={href} className="pointer-events-auto relative z-30 flex items-center gap-1 rounded-md text-sm font-medium text-charcoal outline-none transition-colors hover:text-steel focus-visible:ring-2 focus-visible:ring-black/50">
                <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                <span className="truncate">{value}</span>
                <ArrowUpRight className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
              </Link>
            ) : (
              <span className="flex min-w-0 items-center gap-1.5 text-sm text-charcoal">
                <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                <span className="truncate">{value}</span>
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** dub's program card (categories.png): the mark (and a status badge across from it), name, two lines, facts. */
export function TrainingCard({ title, description, mark, badge, facts, onOpen }: { title: string; description: string; mark: React.ReactNode; badge?: React.ReactNode; facts: Fact[]; onOpen: () => void }) {
  return (
    <article className="@container relative flex h-full flex-col rounded-xl border border-ash bg-white p-4 transition-[filter] duration-150 hover:drop-shadow-[0_2px_4px_#222a350d] sm:p-6">
      <button type="button" onClick={onOpen} aria-haspopup="dialog" aria-label={`Podgląd: ${title}`} className="absolute inset-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-black/50 focus-visible:ring-offset-2" />
      <div className="pointer-events-none flex items-start justify-between gap-4">
        {mark}
        {badge}
      </div>
      <div className="pointer-events-none mt-6 flex flex-col sm:mt-8">
        <h3 className="text-base font-semibold text-charcoal">{title}</h3>
        <p className="mt-1 line-clamp-2 text-sm text-fog">{description}</p>
        <FactList facts={facts} narrowFirstOnly className="mt-5" />
      </div>
    </article>
  );
}

/** Each accent's chip colour as a #rrggbb, for the launch card's frost. */
const ACCENT_HUE: Partial<Record<Accent, string>> = { blue: "#60a5fa", green: "#4ade80", lavender: "#a78bfa", sapphire: "#3b82f6" };

/** The badge an accent wears over the launch card's title. */
const ACCENT_TONE: Partial<Record<Accent, BadgeTone>> = { blue: "blue", sapphire: "blue", green: "green", lavender: "violet" };

/** The lengths offered at the start, within the plan's limit, with the entry's own among them. */
function lengthsFor(count: number, limit: number) {
  return [...new Set([...TRAINING_LENGTHS, count].filter((value) => value <= limit))].sort((a, b) => a - b);
}

const MODES: PracticeMode[] = ["learning", "review", "test"];

/** What Korepetytor AI says about each mode before it starts — one line, in its own voice. */
const MODE_LINE: Record<PracticeMode, string> = {
  learning: "Podpowiem, gdy utkniesz — krok po kroku.",
  review: "Wrócimy do zadań, w których był błąd.",
  test: "Bez pomocy, jak na egzaminie. Omówimy wynik na końcu.",
};

/** dub's 132px tile from its announcement modal: white, lifted on five soft shadows, lit along its foot. */
export const HERO_TILE =
  "relative grid size-[132px] shrink-0 place-items-center rounded-[31px] bg-white shadow-[0_114px_46px_rgb(0_0_0/0.01),0_64px_39px_rgb(0_0_0/0.05),0_29px_29px_rgb(0_0_0/0.09),0_7px_16px_rgb(0_0_0/0.1),inset_0_-4px_2px_#ffffff] [html[data-dashboard-theme=dark]_&]:bg-[#1c1c1c] [html[data-dashboard-theme=dark]_&]:shadow-[0_7px_16px_rgb(0_0_0/0.45),inset_0_1px_0_rgb(255_255_255/0.07)]";

/**
 * The card a slide or a training opens before anything starts — dub's
 * announcement modal (the partner payouts' stablecoin card) as it is: a
 * 192px picture with the training's mark on dub's white tile, here on the
 * subject's frost under dub's shimmering dots; then the badges, the name and
 * its two lines; Korepetytor AI's one line about the chosen mode as dub's
 * callout; the two settings in dub's bordered box, as its toggles; and one
 * full-width way in, with Enter. The diagnostic quiz keeps its own set and
 * its test mode, so it has no settings.
 */
export function TrainingPreview({ picked, onClose, note }: { picked: Preview | null; onClose: () => void; note?: React.ReactNode }) {
  const { state, profile } = useStudy();
  const start = useStartPractice();
  const { press, busy } = useStartPress();
  const starting = busy("go");
  const offline = useOffline();
  const preview = picked ? launch(picked.spec, picked.title, profile, state) : null;
  const titleId = useId();
  // The choices start from the entry's own, and again for every entry opened.
  const [choice, setChoice] = useState<{ key: string; mode: PracticeMode; count: number } | null>(null);
  const key = picked ? `${picked.title}:${picked.spec.mode}:${picked.spec.count}` : "";
  const mode = choice?.key === key ? choice.mode : (preview?.config.mode ?? "learning");
  const fixed = picked?.spec.kind === "diagnostic";
  // "Powtórka": the student's own mistakes, so never more than there are.
  const reviewing = mode === "review" && !fixed && !picked?.choices;
  const verified = useReviewMistakes(reviewing && preview ? preview.config.subject : null).data;
  const mistakes = reviewing && preview && verified !== undefined ? mistakesOf(state, verified, preview.config)?.length : undefined;
  const most = Math.min(practiceLimit(state), mistakes || Infinity);
  const wanted = choice?.key === key ? choice.count : (preview?.config.count ?? 10);
  const count = Math.min(wanted, most);
  const lengths = preview ? lengthsFor(mistakes ? count : preview.config.count, most) : [];
  const accent = picked ? iconFor(picked.spec).accent : "blue";
  const hue = ACCENT_HUE[accent] ?? "#60a5fa";
  const router = useDashboardRouter();
  const keys = useMediaQuery("(hover: hover) and (pointer: fine)");
  // The same training already under way: the way in is back to it, and starting over is the second choice.
  const choices = picked?.choices;
  const [chosen, setChosen] = useState<{ key: string; id: string } | null>(null);
  const option = choices ? (choices.find((entry) => chosen?.key === key && entry.id === chosen.id) ?? choices.find((entry) => entry.recommended) ?? choices[0]) : undefined;
  const running = picked && !choices ? state.practices.find((practice) => practice.status === "in_progress" && practice.profileId === profile.id && practice.title === picked.title) : undefined;
  const [fresh, setFresh] = useState<string | null>(null);
  // A practice already made but not yet opened (a routine's, say) starts fresh: "Rozpocznij", the normal line — "Kontynuuj · N" only from one answer.
  const waiting = running && fresh !== key ? running : undefined;
  const done = waiting ? Object.keys(waiting.answers).length : 0;
  const resume = done ? waiting : undefined;
  // Focus rests on the card itself once it opens, so Enter starts it without a ring drawn round the button for a mouse user.
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (key) card.current?.focus({ preventScroll: true });
  }, [key]);

  // The plan's practice limits (lib/dashboard/limits.ts), said here in place of the start rather than as a toast under the dialog.
  // Going back to a practice under way, or a choice that runs its own start, isn't a new quiz.
  const startOrigin = fixed ? preview?.origin : mode === "review" ? "review" : "library";
  const refusal = picked && preview && !option && !resume && !waiting ? practiceRefusal(state, { count: fixed ? preview.config.count : count, mistakeReview: !!startOrigin && isMistakeReview({ mode: fixed ? preview.config.mode : mode, origin: startOrigin }) }) : null;
  const nothing = mistakes === 0 && !resume && !waiting;
  const go = () => {
    if (!picked || !preview || refusal || nothing) return;
    if (option) {
      const begin = option.start;
      if (begin) return void press("go", begin);
      onClose();
      option.run?.();
      return;
    }
    if (waiting) {
      router.push(`/dashboard/training/session/${waiting.id}`);
      return;
    }
    void press("go", () => start(fixed ? preview.config : { ...preview.config, mode, count }, fixed ? preview.origin : mode === "review" ? "review" : "library", picked.description, preview.questionIds));
  };

  return (
    // While its training starts it can't be closed, as "Nowy trening": a training that started counts.
    <Modal open={!!picked} onClose={starting ? () => undefined : onClose} labelledBy={titleId} className="overflow-hidden rounded-largecards motion-safe:animate-scale-in-fade [--from-scale:0.97]">
      {picked && preview ? (
        <div
          ref={card}
          tabIndex={-1}
          className="outline-none"
          onKeyDown={(event) => {
            if (event.key === "Enter" && !(event.target as HTMLElement).closest("button")) {
              event.preventDefault();
              go();
            }
          }}
        >
          <div className="relative isolate flex h-48 items-center justify-center overflow-hidden bg-canvas-muted">
            <Frost tint={hue} from="below" />
            {/* dub's picture is colour edge to edge; here the subject's light fills the floor and both lower corners, and lifts towards the top. */}
            <div aria-hidden className="absolute inset-0 [html[data-dashboard-theme=dark]_&]:opacity-50" style={{ backgroundImage: `radial-gradient(75% 85% at 50% 115%, ${hue}99, transparent 70%), radial-gradient(50% 70% at -5% 105%, ${hue}66, transparent 70%), radial-gradient(50% 70% at 105% 105%, ${hue}66, transparent 70%), radial-gradient(70% 60% at 50% -20%, ${hue}26, transparent 70%)` }} />
            <TwinkleField className="opacity-90 [mask-image:radial-gradient(95%_110%_at_50%_100%,#000_35%,transparent_80%)] [html[data-dashboard-theme=dark]_&]:opacity-25" />
            <div className={HERO_TILE}>
              <span className="scale-[1.75]">{picked.mark}</span>
            </div>
            <button type="button" onClick={starting ? undefined : onClose} aria-label="Zamknij" className="absolute right-3 top-3 grid size-8 place-items-center rounded-full text-steel outline-none transition-colors hover:bg-white/70 hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50 [html[data-dashboard-theme=dark]_&]:hover:bg-[rgb(255_255_255/0.08)]">
              <X className="size-4" strokeWidth={2} aria-hidden />
            </button>
          </div>

          <div className="flex flex-col gap-2 p-6 sm:p-8">
            <div className="flex items-center gap-1.5">
              <Badge tone={ACCENT_TONE[accent] ?? "blue"}>{fixed ? "Diagnoza" : SUBJECT_DATA[preview.config.subject].name}</Badge>
              <Badge>{fixed ? "Wszystkie przedmioty" : `Poziom: ${DIFFICULTY_LABEL[preview.config.difficulty].toLowerCase()}`}</Badge>
            </div>
            <h2 id={titleId} className="text-lg font-semibold text-charcoal">
              {picked.title}
            </h2>
            <p className="text-pretty text-sm leading-5 text-steel">{picked.description}</p>

            {choices ? (
              <div
                role="radiogroup"
                aria-label="Jak zacząć"
                inert={starting}
                className="mt-4 flex flex-col gap-2"
                onKeyDown={(event) => {
                  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
                  event.preventDefault();
                  const index = choices.findIndex((entry) => entry.id === option?.id);
                  const next = choices[(index + (event.key === "ArrowDown" ? 1 : choices.length - 1)) % choices.length];
                  setChosen({ key, id: next.id });
                  event.currentTarget.querySelector<HTMLElement>(`[data-choice="${next.id}"]`)?.focus();
                }}
              >
                {choices.map((entry) => {
                  const on = entry.id === option?.id;
                  return (
                    <button key={entry.id} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} data-choice={entry.id} onClick={() => setChosen({ key, id: entry.id })} className={cn("relative flex items-center gap-3 rounded-lg border px-3.5 py-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50", on ? SELECTED : SELECTABLE)}>
                      <span aria-hidden className={cn("grid size-4 shrink-0 place-items-center rounded-full border", on ? cn("border-transparent", CHECK_DISC) : "border-smoke bg-white")}>{on ? <span className="size-1.5 rounded-full bg-white" /> : null}</span>
                      <span className="min-w-0 flex-1 truncate text-sm">
                        <span className="font-medium text-charcoal">{entry.label}</span>
                        <span className="text-steel"> · {entry.detail}</span>
                      </span>
                      {entry.recommended ? <Badge tone="blue">Polecane</Badge> : null}
                    </button>
                  );
                })}
              </div>
            ) : (
            <Callout className="mt-4" icon={<AgentFace size={20} still state={mode === "test" || fixed ? "sleeping" : "default"} />}>
              <p className="text-pretty">{resume ? `Ostatnio pytanie ${Math.min(resume.current + 1, resume.questionIds.length)}. Odpowiedzi są zapisane.` : fixed ? `${tasks(preview.config.count)}, po jednym z każdego tematu. Wynik ustawi kolejność roadmapy.` : MODE_LINE[mode]}</p>
            </Callout>
            )}

            <div className="mt-2 flex flex-col gap-4">
              {fixed || waiting || choices ? null : (
                <div inert={starting} className="divide-y divide-ash rounded-lg border border-smoke">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5 pl-3.5 pr-2.5">
                    <span className="whitespace-nowrap text-sm font-medium text-charcoal">Tryb</span>
                    <ToggleGroup label="Tryb" value={mode} onChange={(value) => setChoice({ key, mode: value, count: wanted })} options={MODES.map((value) => ({ value, label: MODE_LABEL[value] }))} />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5 pl-3.5 pr-2.5">
                    <span className="flex flex-col whitespace-nowrap">
                      <span className="flex items-center gap-1.5 text-sm font-medium text-charcoal">
                        Liczba zadań
                        {/* The plan's limits behind a "?" (L2, 2026-11-20), as the builder's. */}
                        <InfoTip>
                          <PlanLimitsTip />
                        </InfoTip>
                      </span>
                      <span className="text-xs tabular-nums text-fog">około {Math.max(1, Math.round(count * 2.5))} min</span>
                    </span>
                    {/* Seven or more take the row's whole width, so they keep the box's padding on a phone. */}
                    <ToggleGroup label="Liczba zadań" stretch={lengths.length > 6} value={String(count)} onChange={(value) => setChoice({ key, mode, count: Number(value) })} options={lengths.map((value) => ({ value: String(value), label: String(value) }))} />
                  </div>
                </div>
              )}
              {note ? (
                <Callout variant="warn" size={1}>
                  <p className="text-pretty">{note}</p>
                </Callout>
              ) : null}
              {nothing ? <p className="text-center text-sm text-steel">{NO_MISTAKES}</p> : null}
              {refusal ? (
                <LimitLine refusal={refusal} className="py-2 text-center" />
              ) : (
                <NeedsConnection className="flex w-full rounded-lg" needed={!resume}>
                  <Button size="lg" className="w-full" shortcut={keys ? "↵" : undefined} busy={starting} onClick={go} disabled={nothing || (offline && !resume)}>
                    {resume ? `Kontynuuj · ${done}/${resume.questionIds.length}` : choices ? "Rozpocznij" : "Rozpocznij trening"}
                  </Button>
                </NeedsConnection>
              )}
              {resume ? (
                <button type="button" onClick={() => setFresh(key)} className="-mt-1 self-center rounded-md text-sm font-medium text-charcoal outline-none transition-colors hover:text-steel focus-visible:ring-2 focus-visible:ring-black/50">
                  Zacznij od nowa
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
