"use client";

import { useStartPress } from "@/components/dashboard/useStarting";
import { useOffline } from "@/lib/dashboard/connection";
import { NeedsConnection } from "@/components/dashboard/OfflineBanner";
import { DataErrorLine, SectionSkeleton, TopicRowsSkeleton } from "@/components/dashboard/DashboardSkeleton";
import { dataSource } from "@/lib/dashboard/data/source";
import { useData } from "@/lib/dashboard/data/useData";
import { useMemo, useState } from "react";
import { tasks, topicsCount } from "@/lib/dashboard/content";
import Link from "next/link";
import { ArrowUpRight, BookOpen, CalendarDays, FileText, Layers, Lightbulb, MessageSquareText, Mic, PencilLine, Play, Plus, Timer } from "lucide-react";
import { MiniTrend, TimeChart } from "@/components/dashboard/charts";
import { Badge, CardHeader, ProgressCell, StatusBadge } from "@/components/dashboard/kit";
import { LinkRow, RecommendationRow, SUBJECT_WASH, SubjectMark, WashMark, WashPanel, useStartPractice, useStudy } from "@/components/dashboard/pieces";
import { CatalogMarkView, SubjectIcon, TrainingCard, TrainingPreview, fits, type Preview } from "@/components/dashboard/TrainingCards";
import { useTrainingBuilder } from "@/components/dashboard/TrainingBuilder";
import { Button, ButtonLink, Card, EmptyState, GhostCard, LinkTabs, MiniEmpty, PageContent, buttonClass } from "@/components/dashboard/ui";
import { factsOf } from "@/components/dashboard/views/DiscoverView";
import { Featured } from "@/components/dashboard/views/TrainingLibraryView";
import { BrandMark } from "@/components/ui/BrandMark";
import { CkeIcon } from "@/components/ui/CkeIcon";
import { catalogFor, inExam } from "@/lib/dashboard/catalog";
import { SUBJECT_DATA, TOPICS, examName, subjectLevel } from "@/lib/dashboard/curriculum";
import { DIFFICULTY_LABEL, SUBJECT_GENITIVE, chaptersFor, daySeries, diagnosticRecommendation, formatDateLong, groupProgress, recommendations, strengths, type ChapterView, trainingLength } from "@/lib/dashboard/engine";
import { FEATURED } from "@/lib/dashboard/library";
import { PAPER_BY_ID, paperSession, type Paper } from "@/lib/dashboard/papers";
import type { Difficulty, ExamProfile, SubjectId } from "@/lib/dashboard/types";
import type { IconComponent } from "@/lib/icon";
import { cn } from "@/lib/cn";

/*
 * A subject's page (fullPlatform.md §71), laid out as dub's partner program
 * page (Design/platform/dashboardScreens/image copy 7.png), top to bottom:
 *
 *   Następny krok   dub's referral-link card: the next training in a
 *                   read-only field with "Zacznij" beside it (dub's link and
 *                   Copy), the exam and the scope in the box under it, the
 *                   progress in its footer; dub's gradient panel on the
 *                   right with the subject's mark on frosted glass.
 *   Aktywność       dub's stats card (the last 30 days of answers) and its
 *                   Earnings card (Wyniki, with "Analiza" for Settings).
 *   Tabs            dub's Quickstart / Earnings / … row: Przegląd, Trening,
 *                   Roadmapa, Analiza, each in the URL.
 *   Przegląd        dub's three Quickstart cards (Ułóż trening, Korepetytor
 *                   AI, Arkusze egzaminacyjne), each drawn like dub's, then the
 *                   chapters.
 *
 * Trening carries the library's slides and cards for this subject
 * (TrainingLibraryView, DiscoverView); Roadmapa and Analiza are the four
 * sections' data narrowed to one subject.
 */

const TABS = [
  { id: "overview", label: "Przegląd" },
  { id: "practice", label: "Trening" },
  { id: "roadmap", label: "Roadmapa" },
  { id: "analytics", label: "Analiza" },
];

/** A plain-words level from the subject's progress. */
function levelFor(progress: number, answered: number) {
  if (!answered) return "Jeszcze nie sprawdzony";
  if (progress >= 70) return "Zaawansowany";
  if (progress >= 35) return "Średni";
  return "Początkujący";
}

export function SubjectView({ subject, tab }: { subject: SubjectId; tab: string }) {
  const openBuilder = useTrainingBuilder();
  const { state, profile, log, stats } = useStudy();
  const start = useStartPractice();
  const data = SUBJECT_DATA[subject];
  const current = TABS.some((entry) => entry.id === tab) ? tab : "overview";
  const chapters = useMemo(() => chaptersFor(profile, state, stats, subject), [profile, state, stats, subject]);
  // The curriculum comes from the data source (`topics`); the rows below still merge the student's stats locally.
  const level = subjectLevel(profile, subject);
  const topicRows = useData(() => dataSource.getTopics({ subject, ...(profile.exam === "exploring" ? {} : { exam: profile.exam }), ...(profile.exam === "matura" ? { level } : {}) }), [subject, profile.exam, level], "topics");

  const topics = chapters.flatMap((chapter) => chapter.topics);
  const subjectLog = log.filter((record) => record.subject === subject);
  const progress = groupProgress(topics, stats);
  const mastered = topics.filter((topic) => stats[topic.id]?.status === "mastered" && !stats[topic.id]?.declared).length;
  const accuracy = subjectLog.length ? Math.round((subjectLog.filter((record) => record.correct).length / subjectLog.length) * 100) : null;
  // The last 30 days in ten three-day steps: daily points are mostly zeros and read as spikes.
  const days = daySeries(state, profile.id, 30, subject).map((point) => point.answered);
  const buckets = Array.from({ length: 10 }, (_, index) => days.slice(index * 3, index * 3 + 3).reduce((sum, value) => sum + value, 0));
  const recent = days.reduce((sum, value) => sum + value, 0);

  // D1: the first read shows the section's loading screen, the same as this segment's loading.tsx, so the route's skeleton never hands over to another shape.
  if (topicRows.initial) return <SectionSkeleton shape="rows" />;
  if (!profile.subjects.includes(subject)) {
    return (
      <PageContent title={data.name}>
        <EmptyState
          title="Tego przedmiotu nie ma w Twoim profilu"
          description="Dodaj go w ustawieniach profilu egzaminu, a pojawi się na roadmapie i w treningach."
          card={() => <GhostCard icon={BookOpen} />}
          actions={<ButtonLink href="/dashboard/settings/exam">Ustawienia profilu</ButtonLink>}
        />
      </PageContent>
    );
  }

  return (
    <PageContent
      title={
        <span className="flex items-center gap-2.5">
          <SubjectMark subject={subject} />
          {data.name}
        </span>
      }
      controls={
        <Button variant="secondary" icon={Plus} onClick={() => openBuilder({ subject })}>
          Nowy trening
        </Button>
      }
      wide
    >
      <div className="flex flex-col gap-4">
        <NextStep subject={subject} chapters={chapters.length} topics={topics.length} progress={progress} />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <ActivityCard subject={subject} values={buckets} total={recent} />
          <Card className="flex flex-col p-5" as="section">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm text-steel">Wyniki</h2>
              <ButtonLink href={`/dashboard/subjects/${subject}?tab=analytics`} variant="secondary" size="sm">
                Analiza
              </ButtonLink>
            </div>
            <dl className="mt-auto flex flex-col gap-2 pt-5 text-sm">
              {[
                ["Poprawność", accuracy === null ? "—" : `${accuracy}%`],
                ["Opanowane", `${mastered} z ${topics.length}`],
                ["Obecny poziom", levelFor(progress, subjectLog.length)],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-4">
                  <dt className="text-charcoal">{label}</dt>
                  <dd className="font-semibold tabular-nums text-charcoal">{value}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>
      </div>

      <LinkTabs className="mt-8" tabs={TABS.map((entry) => ({ ...entry, href: `/dashboard/subjects/${subject}?tab=${entry.id}` }))} current={current} />

      {current === "overview" ? (
        <div className="mt-5 flex flex-col gap-4">
          <Quickstart subject={subject} profile={profile} chapters={chapters} onBuild={() => openBuilder({ subject })} />
          {/* Matura ustna (Polish and English only): coming soon (the user, 2026-11-14), shown but not clickable. OralDrill stays built for when it opens. */}
          {(subject === "polish" || subject === "english") && profile.exam === "matura" ? (
            <div aria-disabled="true">
              <Card className="flex flex-wrap items-center gap-4 p-4" as="section">
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-lg border border-ash bg-white">
                  <Mic className="size-5 text-charcoal" strokeWidth={1.75} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-charcoal">Matura ustna</span>
                  <span className="block text-sm text-steel">Losowe zadanie, czas na przygotowanie i wypowiedź, kryteria do samooceny.</span>
                </span>
                <Badge tone="neutral">Wkrótce</Badge>
              </Card>
            </div>
          ) : null}
          {/* No "Wypracowanie" card (D1, 2026-11-20): its prompt was Examax's own, not CKE's. */}
          <Card className="p-4" as="section">
            <CardHeader title="Działy" action={<Link href={`/dashboard/roadmap/chapters?subject=${subject}`} className={buttonClass("secondary", "xs")}>Otwórz w roadmapie</Link>} />
            {topicRows.status === "loading" ? <TopicRowsSkeleton rows={chapters.length || 5} /> : topicRows.status === "error" ? <DataErrorLine className="py-2" onRetry={topicRows.retry} /> : (
            <ul className="flex flex-col">
              {chapters.map((chapter) => (
                <li key={chapter.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-ash/70 py-2.5 last:border-b-0">
                  <span className="flex min-w-0 flex-1 items-center gap-2.5">
                    <chapter.icon className="size-4 shrink-0 text-steel" strokeWidth={1.75} aria-hidden />
                    <span className="truncate text-sm text-charcoal">{chapter.name}</span>
                  </span>
                  <span className="text-xs tabular-nums text-fog">
                    {chapter.done}/{chapter.topics.length} opanowane
                  </span>
                  <ProgressCell value={chapter.progress} className="w-40" />
                </li>
              ))}
            </ul>
            )}
          </Card>
        </div>
      ) : null}

      {current === "practice" ? <SubjectPractice subject={subject} onStart={start} /> : null}

      {current === "roadmap" ? (
        <div className="mt-5 flex flex-col gap-3">
          {chapters.map((chapter) => (
            <Card key={chapter.id} className="overflow-hidden" as="section">
              <div className="flex items-center gap-3 border-b border-ash px-4 py-3">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-charcoal">{chapter.name}</span>
                <ProgressCell value={chapter.progress} className="w-36" />
              </div>
              <ul>
                {chapter.topics.map((topic) => (
                  <li key={topic.id} className="border-b border-ash/70 last:border-b-0">
                    <Link href={`/dashboard/roadmap/topics/${encodeURIComponent(topic.id)}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 outline-none transition-colors hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/50">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-charcoal">{topic.name}</span>
                        {topic.concepts.length ? <span className="block truncate text-xs text-fog">{topic.concepts.join(" · ")}</span> : null}
                      </span>
                      <StatusBadge status={stats[topic.id]?.status ?? "not_started"} declared={stats[topic.id]?.declared} />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      ) : null}

      {current === "analytics" ? <SubjectAnalytics subject={subject} /> : null}
    </PageContent>
  );
}

function SubjectPractice({ subject, onStart }: { subject: SubjectId; onStart: ReturnType<typeof useStartPractice> }) {
  const { state, profile, log, stats } = useStudy();
  const offline = useOffline();
  const { press, busy } = useStartPress();
  const recs = recommendations(state, profile, stats, log).filter((item) => item.config.subject === subject && item.source !== "diagnostic");
  const templates = state.templates.filter((template) => template.profileId === profile.id && template.subject === subject);
  const difficulties: Difficulty[] = ["easy", "medium", "hard"];
  const [picked, setPicked] = useState<Preview | null>(null);
  const featured = FEATURED.filter((item) => item.subject === subject && fits(item, profile));
  const catalog = catalogFor(profile).filter((item) => item.subject === subject && inExam(item, profile));
  return (
    <div className="@container mt-5 flex flex-col gap-10">
      {featured.length ? <Featured items={featured} state={state} onOpen={(item) => setPicked({ title: item.title, description: item.description, spec: item, mark: <SubjectIcon spec={item} size="md" /> })} /> : null}
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Card className="p-4" as="section">
        <CardHeader title="Polecane ćwiczenia" />
        {recs.length ? (
          <ul className="flex flex-col gap-2">
            {recs.map((item) => (
              <RecommendationRow key={item.id} item={item} primary={false} />
            ))}
          </ul>
        ) : (
          <MiniEmpty icon={BookOpen}>Nic nowego do polecenia w tym przedmiocie. Ułóż własny trening obok.</MiniEmpty>
        )}
      </Card>
      <div className="flex flex-col gap-4">
        <Card className="p-4" as="section">
          <CardHeader title="Szybki trening" />
          <div className="flex flex-col gap-2">
            {difficulties.map((difficulty) => (
              <NeedsConnection key={difficulty}>
                <Button
                  variant="secondary"
                  busy={busy(difficulty)}
                  disabled={offline}
                  onClick={() => void press(difficulty, () => onStart({ title: `${SUBJECT_DATA[subject].name} · ${DIFFICULTY_LABEL[difficulty].toLowerCase()}`, subject, topicIds: [], difficulty, mode: "learning", count: Math.min(10, trainingLength(state)) }, "custom"))}
                >
                  {DIFFICULTY_LABEL[difficulty]} · {tasks(10)}
                </Button>
              </NeedsConnection>
            ))}
          </div>
        </Card>
        <Card className="p-4" as="section">
          <CardHeader title="Własne treningi" />
          {templates.length ? (
            <ul>
              {templates.map((template) => (
                <li key={template.id}>
                  <LinkRow href="/dashboard/training/custom" meta={tasks(template.count)}>
                    {template.title}
                  </LinkRow>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-fog">Zapisane treningi z tego przedmiotu pojawią się tutaj.</p>
          )}
        </Card>
      </div>
    </div>

      {catalog.length ? (
        <section aria-labelledby="subject-trainings" className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <h2 id="subject-trainings" className="text-[18px] font-semibold text-charcoal">
              Treningi
            </h2>
            <Link href={`/dashboard/training/discover?kategoria=${subject}`} className="rounded-md text-sm font-medium text-charcoal outline-none transition-colors hover:text-fog focus-visible:ring-2 focus-visible:ring-black/50">
              Zobacz wszystkie
            </Link>
          </div>
          <ul className="grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-3 lg:gap-6">
            {catalog.map((item) => (
              <li key={item.id}>
                <TrainingCard title={item.title} description={item.description} mark={<CatalogMarkView mark={item.mark} />} facts={factsOf(item, state)} onOpen={() => setPicked({ title: item.title, description: item.description, spec: item, mark: <CatalogMarkView mark={item.mark} size="md" /> })} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <TrainingPreview picked={picked} onClose={() => setPicked(null)} />
    </div>
  );
}

function SubjectAnalytics({ subject }: { subject: SubjectId }) {
  const { state, profile, stats } = useStudy();
  const series = daySeries(state, profile.id, 30, subject);
  const values = series.map((point) => point.answered);
  const max = Math.max(4, Math.ceil(Math.max(...values) / 4) * 4);
  const { strong, weak } = strengths(Object.fromEntries(Object.entries(stats).filter(([topicId]) => topicId.startsWith(`${subject}.`))));
  return (
    <div className="mt-5 flex flex-col gap-4">
      <Card className="p-5" as="section">
        <CardHeader title="Rozwiązane zadania, 30 dni" />
        <TimeChart values={values} max={max} ticks={[max, (max * 3) / 4, max / 2, max / 4, 0].map((tick) => String(Math.round(tick)))} label="Odpowiedzi" />
      </Card>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <TopicList title="Najpewniejsze tematy" entries={strong.slice(0, 6)} empty="Pojawią się po kilku treningach." />
        <TopicList title="Do poprawy" entries={weak.slice(0, 6)} empty="Brak słabych tematów — tak trzymaj." />
      </div>
    </div>
  );
}

function TopicList({ title, entries, empty }: { title: string; entries: ReturnType<typeof strengths>["strong"]; empty: string }) {
  return (
    <Card className="p-4" as="section">
      <CardHeader title={title} />
      {entries.length ? (
        <ul>
          {entries.map((entry) => (
            <li key={entry.topicId}>
              <LinkRow href={`/dashboard/roadmap/topics/${encodeURIComponent(entry.topicId)}`} meta={`${Math.round(entry.accuracy * 100)}%`}>
                {TOPICS[entry.topicId]?.name ?? entry.topicId}
              </LinkRow>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-fog">{empty}</p>
      )}
    </Card>
  );
}

/* ── Następny krok ───────────────────────────────────────────────────────── */

/** dub's referral-link card: the next training where dub has the link, the exam and scope under it, the subject's mark on the right. */
function NextStep({ subject, chapters, topics, progress }: { subject: SubjectId; chapters: number; topics: number; progress: number }) {
  const { state, profile, stats, log } = useStudy();
  const start = useStartPractice();
  const { press, busy } = useStartPress();
  const offline = useOffline();
  const data = SUBJECT_DATA[subject];
  const recs = recommendations(state, profile, stats, log);
  // This subject's own diagnostic until it is finished, whatever the profile's order (Start and Roadmapa keep that one).
  const diagnostic = state.diagnosticsDone?.[profile.id]?.includes(subject) ? undefined : diagnosticRecommendation(state, subject);
  const next = diagnostic ?? recs.find((item) => item.config.subject === subject && item.source !== "diagnostic");
  const title = next?.title ?? `${data.name} · trening mieszany`;
  const onStart = () =>
    next
      ? start(next.config, next.source === "diagnostic" ? "diagnostic" : "recommended", next.reason)
      : start({ title, subject, topicIds: [], difficulty: state.settings.difficulty, mode: "learning", count: Math.min(10, trainingLength(state)) }, "custom", undefined, undefined, undefined, true);

  return (
    <section aria-labelledby="subject-next" className="relative overflow-hidden rounded-cards border border-ash bg-white">
      <SubjectWash subject={subject} />
      {/* B3d (2026-11-20), as Roadmapa's: 32/28 padding, at least 192px so the art keeps 24px clear; the label in fog, then the
          topic, the exam and scope and how far along, with the button beside them, 32px after the text, centred on it. */}
      <div className="relative flex min-h-[192px] w-full flex-col justify-center px-8 py-7 md:max-w-[min(600px,58%)]">
        <div className="flex items-center justify-between gap-4">
          <h2 id="subject-next" className="text-[13px] font-medium text-fog">
            Następny krok
          </h2>
          <Link href={`/dashboard/roadmap/chapters?subject=${subject}`} className="flex items-center gap-0.5 rounded-md text-sm text-steel outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
            Roadmapa
            <ArrowUpRight className="size-3.5" strokeWidth={1.75} aria-hidden />
          </Link>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-8 gap-y-3">
          <div className="min-w-0">
            <p className="line-clamp-2 text-pretty text-lg font-medium leading-7 text-charcoal">{title}</p>
            <ul className="mt-1.5 flex flex-col gap-1 text-[13px] text-fog">
              <li className="flex items-center gap-1.5">
                <CalendarDays className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
                <span className="truncate">
                  {/* This subject's own level (D2): the extended subject reads "rozszerzona", the others "podstawowa". */}
                  {examName(subjectLevel(profile, subject) === "extended" ? profile : { exam: profile.exam, level: "basic" })} · {formatDateLong(profile.examDate)}
                </span>
              </li>
              <li className="flex items-center gap-1.5">
                <Layers className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
                <span className="truncate">
                  {topicsCount(topics)} w {chapters} {chapters === 1 ? "dziale" : "działach"}
                </span>
              </li>
              <li>
                <span className="font-medium text-charcoal">{progress}%</span> materiału za Tobą
              </li>
            </ul>
          </div>
          <NeedsConnection className="inline-flex shrink-0 rounded-lg">
            <Button size="md" icon={Play} busy={busy("next")} className="shrink-0" onClick={() => void press("next", onStart)} disabled={offline}>
              Zacznij
            </Button>
          </NeedsConnection>
        </div>
      </div>
    </section>
  );
}

/** The card's right half: the subject's wash, its mark on the frosted tile, two of its category icons as ghosts. */
function SubjectWash({ subject }: { subject: SubjectId }) {
  const data = SUBJECT_DATA[subject];
  return (
    <WashPanel colors={SUBJECT_WASH[subject]} ghosts={[data.categories[0]?.icon ?? data.icon, data.categories[1]?.icon ?? data.icon]}>
      <WashMark subject={subject} />
    </WashPanel>
  );
}

/* ── Aktywność ───────────────────────────────────────────────────────────── */

/** Each subject's line colour (PRODUCT.md: Matematyka blue, Polski green, Angielski lavender), at the chart's strength rather than the chip's. */
const SUBJECT_INK: Record<SubjectId, string> = { math: "#2563eb", polish: "#16a34a", english: "#7c3aed" };

/** dub's stats card: the month's answers as Postępy's chart draws them in small — straight, one hue, the dot on today — or its "No activity yet" over a faint line. */
export function ActivityCard({ subject, color, values, total }: { subject?: SubjectId; color?: string; values: number[]; total: number }) {
  return (
    <Card className="relative flex min-h-40 flex-col overflow-hidden p-5" as="section">
      {total ? (
        <>
          <h2 className="text-sm text-steel">Odpowiedzi · 30 dni</h2>
          <p className="mt-2 text-2xl font-medium tabular-nums text-charcoal">{total}</p>
          {/* The trend has its own band at the foot of the card, 12px or more under the number, so the line never crosses it. */}
          <div className="mt-auto pt-3">
            <MiniTrend values={values} color={color ?? (subject ? SUBJECT_INK[subject] : "#2563eb")} className="h-16" />
          </div>
        </>
      ) : (
        <>
          <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden className="absolute inset-x-0 bottom-0 h-12 w-full">
            <path d="M0 29 L14 24 L26 26 L40 15 L54 20 L68 12 L82 13 L100 3" fill="none" stroke="var(--color-ash)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          </svg>
          <div className="relative m-auto flex flex-col items-center text-center">
            <PencilLine className="size-5 text-steel" strokeWidth={1.75} aria-hidden />
            <h2 className="mt-2 text-sm font-semibold text-charcoal">Brak aktywności</h2>
            <p className="mt-1 text-sm text-steel">Po pierwszym treningu pojawią się tu statystyki</p>
          </div>
        </>
      )}
    </Card>
  );
}

/* ── Przegląd ────────────────────────────────────────────────────────────── */

/** The sitting the third card opens: the student's own exam and level in this subject, else any simulation paper in it (the data source's, the bank's while it is on). */
function usePaperFor(subject: SubjectId, profile: ExamProfile) {
  const level = subjectLevel(profile, subject);
  const exam = profile.exam === "e8" ? "e8" : "matura";
  const rows = useData(() => dataSource.getPapers({ exam, level }), [exam, level], "papers");
  return useMemo(() => {
    const papers = (rows.data ?? []).filter((row) => row.simulation && row.subject === subject).map((row) => PAPER_BY_ID[row.slug]).filter((paper): paper is Paper => !!paper);
    return papers.find((paper) => paper.exam === "e8" || paper.level === level) ?? papers[0];
  }, [rows.data, subject, level]);
}

/** dub's Quickstart: three grey cards on a white tray, a drawing over the title, two lines and the action. */
function Quickstart({ subject, profile, chapters, onBuild }: { subject: SubjectId; profile: ExamProfile; chapters: ChapterView[]; onBuild: () => void }) {
  const paper = usePaperFor(subject, profile);
  const icons = [...new Set(chapters.map((chapter) => chapter.icon))];
  return (
    <section aria-label="Na start" className="grid grid-cols-1 gap-2 rounded-cards border border-ash bg-white p-2 md:grid-cols-3">
      <QuickCard
        art={<IconGrid icons={icons.length ? icons : [SUBJECT_DATA[subject].icon]} />}
        title="Ułóż trening"
        description="Wybierz działy, poziom i liczbę zadań. Zestaw ułoży się z zadań w stylu CKE."
        action={
          <Button variant="secondary" size="lg" className="w-full" onClick={onBuild}>
            Nowy trening
          </Button>
        }
      />
      <QuickCard
        art={<TutorOrbit />}
        title="Korepetytor AI"
        description="Wyjaśni zadanie krok po kroku, sprawdzi rozwiązanie i podpowie, co powtórzyć."
        action={
          <ButtonLink variant="secondary" size="lg" className="w-full" href={`/dashboard/tutor?q=${encodeURIComponent(`Co warto teraz powtórzyć z ${SUBJECT_GENITIVE[subject]}?`)}`}>
            Zapytaj korepetytora
          </ButtonLink>
        }
      />
      <QuickCard
        art={paper ? <PaperArt subject={subject} session={paperSession(paper)} minutes={paper.minutes} /> : <TutorOrbit />}
        title="Arkusze egzaminacyjne"
        description="Pełny arkusz w czasie egzaminu, bez podpowiedzi. Wynik zobaczysz w punktach."
        action={
          <ButtonLink variant="secondary" size="lg" className="w-full" href={paper ? `/dashboard/simulations?paper=${paper.id}` : "/dashboard/simulations"}>
            Rozwiąż arkusz
          </ButtonLink>
        }
      />
    </section>
  );
}

export function QuickCard({ art, title, description, action }: { art: React.ReactNode; title: string; description: string; action: React.ReactNode }) {
  return (
    <article className="flex flex-col items-center rounded-[10px] bg-canvas-muted px-6 pb-6 pt-8 text-center">
      <div aria-hidden className="flex h-40 items-center justify-center">
        {art}
      </div>
      <h3 className="mt-6 text-base font-semibold text-charcoal">{title}</h3>
      <p className="mt-1.5 max-w-[19rem] text-pretty text-sm text-steel">{description}</p>
      <div className="mt-auto w-full max-w-[19rem] pt-6">{action}</div>
    </article>
  );
}

/** Where the grid carries an icon, as dub's channel grid does: a loose diagonal over twelve cells. */
const GRID_SLOTS = [1, 3, 4, 6, 9, 11];

/** dub's "Share your link" drawing: a 4×3 grid of tiles, half of them carrying the subject's chapter icons. */
export function IconGrid({ icons }: { icons: IconComponent[] }) {
  return (
    <div className="grid grid-cols-4 pl-px pt-px">
      {Array.from({ length: 12 }, (_, cell) => {
        const slot = GRID_SLOTS.indexOf(cell);
        const Icon = slot >= 0 ? icons[slot % icons.length] : null;
        return (
          <span key={cell} className={cn("-ml-px -mt-px grid size-11 place-items-center rounded-[10px] border border-ash", Icon ? "bg-white" : "bg-transparent")}>
            {Icon ? <Icon className="size-[18px] text-charcoal" strokeWidth={1.75} /> : null}
          </span>
        );
      })}
    </div>
  );
}

/** dub's "Program resources" drawing: the brand at the centre, six circles round it, three of them carrying what the tutor does. */
const ORBIT: Array<{ angle: number; icon: IconComponent | null }> = [
  { angle: -120, icon: FileText },
  { angle: -60, icon: null },
  { angle: 180, icon: null },
  { angle: 0, icon: Lightbulb },
  { angle: 120, icon: MessageSquareText },
  { angle: 60, icon: null },
];

export function TutorOrbit() {
  return (
    <div className="relative size-40">
      {ORBIT.map(({ angle, icon: Icon }) => {
        const radians = (angle * Math.PI) / 180;
        return (
          <span
            key={angle}
            className={cn("absolute grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-ash", Icon ? "bg-white" : "bg-transparent")}
            style={{ left: `calc(50% + ${(Math.cos(radians) * 60).toFixed(1)}px)`, top: `calc(50% + ${(Math.sin(radians) * 60).toFixed(1)}px)` }}
          >
            {Icon ? <Icon className="size-[18px] text-charcoal" strokeWidth={1.75} /> : null}
          </span>
        );
      })}
      <span className="absolute left-1/2 top-1/2 grid size-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[#0a0a0a] text-[#ffffff] shadow-[0_0_0_6px_var(--color-white),0_0_0_7px_var(--color-ash)]">
        <BrandMark className="h-5 w-auto" />
      </span>
    </div>
  );
}

/** dub's "Receive earnings" drawing: a payout card in its frame, here the exam sheet, with the clock tied under it. */
export function PaperArt({ subject, session, minutes }: { subject: SubjectId; session: string; minutes: number }) {
  return (
    <div className="flex flex-col items-center">
      <div className="rounded-2xl border border-ash bg-white/60 p-1.5">
        <div className="w-48 rounded-xl border border-ash bg-white p-3 text-left shadow-subtle">
          <div className="flex items-center justify-between">
            <SubjectMark subject={subject} size="lg" />
            <CkeIcon className="h-7 w-auto" />
          </div>
          <p className="mt-5 text-[11px] font-semibold text-charcoal">Arkusz</p>
          <p className="mt-0.5 font-mono text-[11px] text-steel">
            {session} · {minutes} min
          </p>
        </div>
      </div>
      <span className="h-3 w-px bg-ash" />
      <span className="grid size-8 place-items-center rounded-lg border border-ash bg-white">
        <Timer className="size-4 text-charcoal" strokeWidth={1.75} />
      </span>
    </div>
  );
}
