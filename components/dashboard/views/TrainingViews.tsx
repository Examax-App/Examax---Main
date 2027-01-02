"use client";

import { useStartPress } from "@/components/dashboard/useStarting";
import { useOffline } from "@/lib/dashboard/connection";
import { NeedsConnection, OFFLINE_ROW } from "@/components/dashboard/OfflineBanner";
import { useReviewMistakes } from "@/lib/dashboard/data/reviewMistakes";
import { PromptText } from "@/components/dashboard/practice/Question";
import { useEffect, useMemo, useState } from "react";
import { pluralWord, tasks, topicsCount } from "@/lib/dashboard/content";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { ArrowUpDown, Bookmark, EllipsisVertical, ListChecks, ListFilter, PencilLine, Play, Plus, RefreshCcw, Repeat, ScanSearch, Sparkles, Trash2 } from "lucide-react";
import { MiniTrend } from "@/components/dashboard/charts";
import { Popover } from "@/components/dashboard/Floating";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { Chip, ConfirmDialog, StatusBadge } from "@/components/dashboard/kit";
import { ContinueCard, MenuItem, PracticeRow, RecommendationRow, SubjectMark, useStartPractice, useStudy } from "@/components/dashboard/pieces";
import { AnswersGapLine, AnswersGapPage, useAnswersGap } from "@/components/dashboard/AnswersGap";
import { useTrainingBuilder } from "@/components/dashboard/TrainingBuilder";
import { useRunTemplate } from "@/components/dashboard/useRunTemplate";
import { Button, ButtonLink, Card, EmptyState, FilterMenu, GhostCard, ListFooter, MiniEmpty, PageContent, SearchField, SelectMenu, buttonClass, Spinner } from "@/components/dashboard/ui";
import { getQuestion } from "@/lib/dashboard/bank";
import { SUBJECT_DATA, TOPICS } from "@/lib/dashboard/curriculum";
import { DIFFICULTY_LABEL, MODE_LABEL, diagnosticRecommendation, formatDate, practiceLimit, recommendations, scoreAnswers, strengths, timeAgo, windowStart } from "@/lib/dashboard/engine";
import { useHeldSessions } from "@/lib/dashboard/history";
import { OlderSessions } from "@/components/dashboard/views/RecentView";
import { deleteTemplate } from "@/lib/dashboard/store";
import type { Practice, PracticeOrigin, PracticeTemplate, SubjectId } from "@/lib/dashboard/types";

/*
 * Trening's lists (fullPlatform.md §12, §27):
 *
 *   Historia      dub's Links page (screenshot "image copy", 01): the create
 *                 button with its shortcut, Filter / sort / search, a card
 *                 per practice, and the floating "Wyświetlasz…" pager. It
 *                 lives at /training/history; /training itself is the
 *                 library (TrainingLibraryView).
 *   Polecane      the recommendations with their reasons, the diagnostic
 *                 quiz, and practices prepared by routines or the tutor
 *                 (off the sidebar now; Rozpocznij trening's slides carry
 *                 the recommendations).
 *   Zapisane      dub's Folders page (screenshot "image copy 5"): a card per
 *                 saved practice, to run again, edit or delete.
 *   Do powtórki   dub's Payouts page (screenshot 09): the pending / done pair
 *                 with its actions, then the topics and answers to go over.
 */

/** Whether a key press came from somewhere typing happens. */
function typing(target: EventTarget | null) {
  const element = target as HTMLElement | null;
  return !!element && (element.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName));
}

/** "N" opens the training builder from a list page (dub's "C"). */
function useNewShortcut() {
  const openBuilder = useTrainingBuilder();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key?.toLowerCase() !== "n" || event.metaKey || event.ctrlKey || event.altKey || typing(event.target) || document.querySelector("[role=dialog]")) return;
      event.preventDefault();
      openBuilder();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [openBuilder]);
}

const FILTER_GROUPS = [
  {
    label: "Przedmiot",
    options: (["math", "polish", "english"] as SubjectId[]).map((subject) => ({ value: subject, label: SUBJECT_DATA[subject].name, icon: SUBJECT_DATA[subject].icon })),
  },
  {
    label: "Tryb",
    options: [
      { value: "learning", label: "Nauka" },
      { value: "test", label: "Test" },
      { value: "review", label: "Powtórka" },
    ],
  },
  {
    label: "Status",
    options: [
      { value: "in_progress", label: "W toku" },
      { value: "completed", label: "Ukończone" },
    ],
  },
  {
    label: "Źródło",
    options: [
      { value: "custom", label: "Własne" },
      { value: "recommended", label: "Polecane" },
      { value: "ai", label: "Od Korepetytora AI" },
      { value: "diagnostic", label: "Quiz diagnostyczny" },
      { value: "routine", label: "Z rutyny" },
    ],
  },
];

const SORT = [
  { value: "recent", label: "Najnowsze" },
  { value: "low", label: "Najniższy wynik" },
  { value: "high", label: "Najwyższy wynik" },
  { value: "name", label: "Alfabetycznie" },
];

const PAGE = 20;

/** Made for the student, so it waits for them even before the first answer. */
const PREPARED: PracticeOrigin[] = ["ai", "routine", "diagnostic"];

/**
 * Opened and left without one answer, over a day ago: looking around, not work. Historia leaves it out (2 Jan 2027: rows
 * of the same untouched training hid the real ones); nothing is deleted.
 */
const leftUntouched = (practice: Practice, now: number) =>
  practice.status === "in_progress" &&
  !PREPARED.includes(practice.origin) &&
  !Object.keys(practice.answers).length &&
  !Object.values(practice.drafts ?? {}).some((draft) => draft.trim()) &&
  now - Date.parse(practice.updatedAt) > 24 * 60 * 60 * 1000;

/* ── Historia ────────────────────────────────────────────────────────────── */

export function TrainingHistoryView() {
  useNewShortcut();
  const openBuilder = useTrainingBuilder();
  const { state, profile } = useStudy();
  const [filters, setFilters] = useState<string[]>([]);
  const [sort, setSort] = useState("recent");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);

  const [openedAt] = useState(() => Date.now());
  const all = state.practices.filter((practice) => practice.profileId === profile.id && !leftUntouched(practice, openedAt));
  const list = useMemo(() => {
    const pick = (group: string) => filters.filter((key) => key.startsWith(`${group}:`)).map((key) => key.split(":")[1]);
    const subjects = pick("Przedmiot");
    const modes = pick("Tryb");
    const statuses = pick("Status");
    const origins = pick("Źródło");
    const needle = query.trim().toLowerCase();
    const filtered = all.filter(
      (practice) =>
        (!subjects.length || subjects.includes(practice.subject)) &&
        (!modes.length || modes.includes(practice.mode)) &&
        (!statuses.length || statuses.includes(practice.status)) &&
        (!origins.length || origins.includes(practice.origin)) &&
        (!needle || practice.title.toLowerCase().includes(needle)),
    );
    const percent = (practice: (typeof all)[number]) => scoreAnswers(practice.questionIds, practice.answers).percent;
    if (sort === "low") filtered.sort((a, b) => percent(a) - percent(b));
    if (sort === "high") filtered.sort((a, b) => percent(b) - percent(a));
    if (sort === "name") filtered.sort((a, b) => a.title.localeCompare(b.title, "pl"));
    return filtered;
  }, [all, filters, query, sort]);

  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const shown = list.slice(page * PAGE, page * PAGE + PAGE);
  const create = (
    <Button onClick={() => openBuilder()}>
      Nowy trening
    </Button>
  );

  return (
    <PageContent title="Historia treningów" info="Wszystkie treningi — ukończone i te w toku. Każdy możesz przejrzeć albo rozwiązać od nowa." wide controls={create}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <FilterMenu
            icon={ListFilter}
            groups={FILTER_GROUPS}
            value={filters}
            onChange={(value) => {
              setFilters(value);
              setPage(0);
            }}
          />
          <SelectMenu icon={ArrowUpDown} label="Sortowanie" options={SORT} value={sort} onChange={setSort} />
        </div>
        <SearchField
          label="Szukaj treningu"
          placeholder="Szukaj po nazwie…"
          className="w-full sm:w-72"
          value={query}
          onChange={(value) => {
            setQuery(value);
            setPage(0);
          }}
        />
      </div>

      {shown.length ? (
        <ul className="mt-3 flex flex-col gap-2">
          {shown.map((practice) => (
            <PracticeRow key={practice.id} practice={practice} />
          ))}
        </ul>
      ) : (
        <EmptyState
          className="mt-3"
          title={all.length ? "Nic nie pasuje do filtrów" : "Brak treningów"}
          description={all.length ? "Zmień filtry albo wyszukiwaną frazę." : "Zacznij od quizu diagnostycznego albo ułóż trening z tematów, które chcesz przećwiczyć."}
          card={() => <GhostCard icon={PencilLine} end={ListChecks} />}
          actions={
            all.length ? null : (
              <>
                {create}
                <ButtonLink href="/dashboard/training/recommended" variant="secondary">
                  Polecane
                </ButtonLink>
              </>
            )
          }
        />
      )}

      {/* The older ones, a page at a time as the end comes into view (as on Ostatnia praca). */}
      {page >= pages - 1 ? <OlderSessions /> : null}
      {/* An empty list has nothing to page through: no pager under its empty state. */}
      {/* 20 a page, said as Odkrywaj says it (C5, 2026-11-20); ListFooter hides itself when everything fits on one page. */}
      {list.length ? (
        <ListFooter
          floating
          summary={
            <>
              Wyświetlasz{" "}
              <span className="font-semibold">
                {page * PAGE + 1}–{page * PAGE + shown.length}
              </span>{" "}
              z <span className="font-semibold">{list.length}</span>
            </>
          }
          page={page}
          pages={pages}
          onPage={setPage}
        />
      ) : null}
    </PageContent>
  );
}

/* ── Polecane ────────────────────────────────────────────────────────────── */

export function RecommendedView() {
  const openBuilder = useTrainingBuilder();
  const { state, profile, log, stats } = useStudy();
  const start = useStartPractice();
  const { press, busy } = useStartPress();
  const offline = useOffline();
  const recs = useMemo(() => recommendations(state, profile, stats, log), [state, profile, stats, log]);
  const prepared = state.practices.filter((practice) => practice.profileId === profile.id && practice.status === "in_progress" && (practice.origin === "routine" || practice.origin === "ai" || practice.origin === "recommended"));
  // The card is the list's own diagnostic; once every subject's is finished, the first subject's again.
  const next = recs.find((item) => item.source === "diagnostic");
  const diagnostic = next ?? diagnosticRecommendation(state, profile.subjects[0] ?? "math");

  return (
    <PageContent title="Polecane" info="Dobierane z roadmapy, Twoich błędów i wyników. To propozycje, nie obowiązek." wide>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-4">
          {prepared.length || recs.length ? (
            // One black button on the page: the first row's.
            <ul className="flex flex-col gap-2">
              {prepared.slice(0, 4).map((practice, index) => (
                <ContinueCard key={practice.id} practice={practice} primary={index === 0} />
              ))}
              {recs.map((item, index) => (
                <RecommendationRow key={item.id} item={item} primary={!prepared.length && index === 0} />
              ))}
            </ul>
          ) : (
            <EmptyState title="Nic nowego do polecenia" description="Wszystkie tematy z roadmapy idą dobrze. Wybierz nowy temat albo zrób test, żeby to sprawdzić." card={() => <GhostCard icon={Sparkles} />} actions={<Button onClick={() => openBuilder()}>Nowy trening</Button>} />
          )}
        </div>
        <Card className="flex flex-col p-5 lg:self-start" as="section">
          <span aria-hidden className="grid size-10 place-items-center rounded-cards border border-ash bg-canvas-muted">
            <ScanSearch className="size-5 text-charcoal" strokeWidth={1.5} />
          </span>
          <h2 className="mt-4 text-base font-semibold text-charcoal">{diagnostic.title}</h2>
          <p className="mt-1 text-pretty text-sm text-steel">Przekrój materiału: po jednym zadaniu z kolejnych tematów. Po nim rekomendacje i roadmapa wiedzą, od czego zacząć.</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Chip>{tasks(diagnostic.config.count)}</Chip>
            <Chip>Tryb testu</Chip>
            <Chip>ok. {diagnostic.config.count * 2} min</Chip>
          </div>
          <NeedsConnection className="mt-5 inline-flex rounded-lg">
            <Button variant="secondary" className={offline ? undefined : "mt-5"} busy={busy("diagnostic")} disabled={offline} onClick={() => void press("diagnostic", () => start(diagnostic.config, "diagnostic", diagnostic.reason))}>
              {next ? "Rozpocznij quiz" : "Rozwiąż ponownie"}
            </Button>
          </NeedsConnection>
        </Card>
      </div>
    </PageContent>
  );
}

/* ── Własne ──────────────────────────────────────────────────────────────── */

export function CustomPracticesView() {
  const openBuilder = useTrainingBuilder();
  const { state, profile } = useStudy();
  const [query, setQuery] = useState("");
  const templates = state.templates.filter((template) => template.profileId === profile.id && template.title.toLowerCase().includes(query.trim().toLowerCase()));
  const create = (
    <Button icon={Plus} onClick={() => openBuilder({ save: true })}>
      Nowy trening
    </Button>
  );
  return (
    <PageContent title="Zapisane" info="Treningi zapisane do ponownego użycia. Każde uruchomienie losuje nowy zestaw zadań z tych samych tematów." wide controls={create}>
      <SearchField label="Szukaj" placeholder="Szukaj…" className="w-full sm:w-72" value={query} onChange={setQuery} />
      {templates.length ? (
        <ul className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {templates.map((template) => (
            <TemplateCard key={template.id} template={template} />
          ))}
        </ul>
      ) : (
        <EmptyState
          className="mt-3"
          title={query ? "Nic nie pasuje" : "Brak własnych treningów"}
          description="Zapisz trening, który chcesz powtarzać — na przykład przed sprawdzianem z jednego działu."
          card={() => <GhostCard icon={Bookmark} end={Play} />}
          actions={query ? null : create}
        />
      )}
    </PageContent>
  );
}

function TemplateCard({ template }: { template: PracticeTemplate }) {
  const openBuilder = useTrainingBuilder();
  const { notify } = useDashboard();
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const runTemplate = useRunTemplate();
  const { press, busy } = useStartPress();
  const run = () => void press("run", () => runTemplate(template));
  return (
    <li className="flex flex-col rounded-cards border border-ash bg-white p-5 transition-[border-color,box-shadow] duration-150 hover:border-smoke hover:shadow-[0_4px_12px_0_rgba(0,0,0,0.05)]">
      <div className="flex items-start justify-between gap-3">
        <span className="grid size-10 place-items-center rounded-full border border-ash bg-gradient-to-b from-white to-paper-mist">
          <SubjectMark subject={template.subject} size="xs" />
        </span>
        <Popover
          open={menu}
          onOpenChange={setMenu}
          label="Opcje"
          className="w-48 p-1"
          trigger={(props) => (
            <button type="button" {...props} aria-label="Opcje" className="grid size-8 place-items-center rounded-lg text-fog outline-none transition-colors hover:bg-paper-mist hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
              <EllipsisVertical className="size-4" aria-hidden />
            </button>
          )}
        >
          <div role="menu">
            <MenuItem icon={Play} busy={busy("run")} onClick={run}>
              Uruchom
            </MenuItem>
            <MenuItem
              icon={PencilLine}
              onClick={() => {
                setMenu(false);
                openBuilder({ template: template.id });
              }}
            >
              Edytuj
            </MenuItem>
            <MenuItem
              icon={Trash2}
              danger
              onClick={() => {
                setMenu(false);
                setConfirm(true);
              }}
            >
              Usuń
            </MenuItem>
          </div>
        </Popover>
      </div>
      <p className="mt-4 text-sm font-semibold text-charcoal">{template.title}</p>
      <p className="mt-1 text-xs text-fog">
        {SUBJECT_DATA[template.subject].name} · {template.topicIds.length ? template.topicIds.map((topicId) => TOPICS[topicId]?.name).filter(Boolean).slice(0, 3).join(", ") : "wszystkie tematy"}
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Chip>{tasks(template.count)}</Chip>
        <Chip>{MODE_LABEL[template.mode]}</Chip>
        <Chip>{DIFFICULTY_LABEL[template.difficulty]}</Chip>
      </div>
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-ash pt-3">
        <span className="text-xs text-fog">{template.runs ? `Uruchomiony ${template.runs}×` : `Zapisany ${formatDate(template.createdAt)}`}</span>
        <Button variant="secondary" size="sm" icon={Play} busy={busy("run")} onClick={run}>
          Uruchom
        </Button>
      </div>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Usunąć własny trening?"
        description="Usuniesz tylko zapisany zestaw ustawień. Historia wykonanych treningów zostaje."
        confirmLabel="Usuń"
        danger
        onConfirm={() => {
          setConfirm(false);
          deleteTemplate(template.id);
          notify("Usunięto własny trening.");
        }}
      />
    </li>
  );
}

/* ── Do powtórki ─────────────────────────────────────────────────────────── */

export function ReviewView() {
  const openBuilder = useTrainingBuilder();
  const { state, profile, log, stats } = useStudy();
  const start = useStartPractice();
  const { press, busy } = useStartPress();
  const offline = useOffline();
  const [subjects, setSubjects] = useState<string[]>([]);
  const picked = subjects.map((key) => key.split(":")[1]);
  const inScope = (subject: SubjectId) => !picked.length || picked.includes(subject);

  const since = windowStart(30);
  const recentWrong = log.filter((record) => !record.correct && new Date(record.at).getTime() >= since && inScope(record.subject));
  // An older session's tasks come with it: their text for the list below.
  useHeldSessions(recentWrong.slice(-8).filter((record) => !getQuestion(record.questionId)).map((record) => record.sourceId));
  const { weak } = strengths(stats);
  const wrongTopics = new Set(recentWrong.map((record) => record.topicId));
  const topics = Object.values(stats)
    .filter((entry) => TOPICS[entry.topicId] && inScope(TOPICS[entry.topicId].subject) && entry.status !== "mastered" && (weak.some((item) => item.topicId === entry.topicId) || wrongTopics.has(entry.topicId)))
    // Weakest first by the Poprawność the table shows (rounded as shown), then the longest since practice.
    .sort((a, b) => Math.round(a.accuracy * 100) - Math.round(b.accuracy * 100) || (a.lastAt ? Date.parse(a.lastAt) : 0) - (b.lastAt ? Date.parse(b.lastAt) : 0));
  const mastered = Object.values(stats).filter((entry) => entry.status === "mastered" && entry.answered > 0 && TOPICS[entry.topicId] && inScope(TOPICS[entry.topicId].subject)).length;
  const length = Math.min(15, practiceLimit(state));
  const wrongIds = Array.from(new Set(recentWrong.map((record) => record.questionId))).slice(-length);
  // With the bank as the source, the mistakes are the server's verified ones (`review_mistakes`, brief L), whichever
  // browser made them; a review of exactly those never counts. One subject per review: the newest mistake's.
  const serverMistakes = useReviewMistakes().data;
  const bankMistakes = serverMistakes ? serverMistakes.filter((mistake) => inScope(mistake.subject)) : null;
  const canReviewMistakes = bankMistakes ? bankMistakes.length > 0 : wrongIds.length > 0;

  // The cards' 30-day lines, a point every three days (a point a day is mostly zeros, all spikes): mistakes made, and how many topics they fell in.
  const spans = Array.from({ length: 10 }, () => ({ wrong: 0, topics: new Set<string>() }));
  for (const record of recentWrong) {
    const span = spans[Math.floor((new Date(record.at).getTime() - since) / (3 * 86_400_000))];
    if (!span) continue;
    span.wrong += 1;
    span.topics.add(record.topicId);
  }
  const cards = [
    { label: "Do powtórki", value: topicsCount(topics.length), trend: spans.map((span) => span.topics.size) },
    { label: "Błędne odpowiedzi · 30 dni", value: String(recentWrong.length), trend: spans.map((span) => span.wrong) },
  ];

  const reviewAll = () => {
    const subject = (topics[0] && TOPICS[topics[0].topicId]?.subject) || profile.subjects[0];
    void press("topics", () => start({ title: "Powtórka słabych tematów", subject, topicIds: topics.filter((entry) => TOPICS[entry.topicId]?.subject === subject).slice(0, 4).map((entry) => entry.topicId), difficulty: state.settings.difficulty, mode: "learning", count: length }, "review", "Tematy, w których zdarzają się błędy."));
  };
  const reviewMistakes = () => {
    if (bankMistakes) {
      const subject = bankMistakes[0]?.subject;
      if (!subject) return;
      const ids = bankMistakes.filter((mistake) => mistake.subject === subject).slice(0, length).map((mistake) => mistake.taskId);
      void press("mistakes", () => start({ title: "Powtórka błędnych odpowiedzi", subject, topicIds: [], difficulty: state.settings.difficulty, mode: "review", count: ids.length }, "review", "Zadania, w których była błędna odpowiedź.", ids));
      return;
    }
    const first = getQuestion(wrongIds[0]);
    if (!first) return;
    void press("mistakes", () => start({ title: "Powtórka błędnych odpowiedzi", subject: first.subject, topicIds: [], difficulty: state.settings.difficulty, mode: "review", count: wrongIds.length }, "review", "Zadania, w których była błędna odpowiedź.", wrongIds));
  };

  const gap = useAnswersGap(state, log.length);
  if (gap === "loading" || gap === "failed") return <AnswersGapPage title="Do powtórki" gap={gap} />;

  // Nothing to review yet: one empty state with one action — the diagnostic on day one — instead of zero tiles, disabled buttons and two empty cards.
  if (!topics.length && !recentWrong.length && !picked.length && !bankMistakes?.length) {
    const diagnostic = log.length ? null : recommendations(state, profile, stats, log).find((item) => item.source === "diagnostic");
    return (
      <PageContent title="Do powtórki" info="Tematy, w których zdarzają się błędy, wracają tu, aż je opanujesz." wide>
        <EmptyState
          title="Nic do powtórki"
          description={mastered ? `Opanowane tematy: ${mastered}. Gdy w treningu zrobisz błąd, temat wróci tutaj.` : "Gdy w treningu albo symulacji zrobisz błąd, temat wróci tutaj, z zadaniami, które pomogą go utrwalić."}
          card={() => <GhostCard icon={RefreshCcw} />}
          actions={diagnostic ? <NeedsConnection><Button busy={busy("diagnostic")} disabled={offline} onClick={() => void press("diagnostic", () => start(diagnostic.config, "diagnostic", diagnostic.reason))}>Quiz diagnostyczny</Button></NeedsConnection> : <Button onClick={() => openBuilder()}>Zacznij trening</Button>}
        />
      </PageContent>
    );
  }

  return (
    <PageContent title="Do powtórki" info="Tematy, w których zdarzają się błędy, wracają tu, aż je opanujesz." wide>
      <AnswersGapLine gap={gap} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <FilterMenu icon={ListFilter} groups={[FILTER_GROUPS[0]]} value={subjects} onChange={setSubjects} />
        <div className="flex flex-wrap gap-2">
          <NeedsConnection>
            <Button size="lg" variant="secondary" icon={Repeat} busy={busy("mistakes")} disabled={!canReviewMistakes || offline} onClick={reviewMistakes}>
              Powtórz błędy
            </Button>
          </NeedsConnection>
          <NeedsConnection>
            <Button size="lg" icon={RefreshCcw} busy={busy("topics")} disabled={!topics.length || offline} onClick={reviewAll}>
              Powtórz tematy
            </Button>
          </NeedsConnection>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {cards.map((card) => (
          <div key={card.label} className="flex items-end justify-between gap-4 rounded-cards border border-ash bg-white px-5 py-4">
            <span className="shrink-0 whitespace-nowrap">
              <span className="block text-sm text-steel">{card.label}</span>
              <span className="mt-2 block text-2xl font-medium tabular-nums text-charcoal">{card.value}</span>
            </span>
            <MiniTrend values={card.trend} color="#16a34a" className="h-10 min-w-0 max-w-40 flex-1" />
          </div>
        ))}
      </div>

      <Card className="mt-4 overflow-hidden">
        {/* Below md the table's columns become rows, as on Historia, so nothing is cut off. */}
        <ul className="divide-y divide-ash/70 md:hidden">
          {topics.map((entry) => {
            const topic = TOPICS[entry.topicId];
            return (
              <li key={entry.topicId} className="flex items-center gap-3 px-4 py-3">
                <SubjectMark subject={topic.subject} size="xs" />
                <span className="min-w-0 flex-1">
                  <Link href={`/dashboard/roadmap/topics/${encodeURIComponent(topic.id)}`} className="block truncate text-sm font-medium text-charcoal hover:underline">
                    {topic.name}
                  </Link>
                  <span className="mt-0.5 block truncate text-xs text-fog">{topic.chapterName}</span>
                  <span className="block truncate text-xs text-fog">{entry.lastAt ? timeAgo(entry.lastAt) : "—"}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <StatusBadge status={entry.status} declared={entry.declared} />
                  <span className="text-xs tabular-nums text-steel">{Math.round(entry.accuracy * 100)}%</span>
                </span>
                <NeedsConnection><button type="button" aria-label={`Powtórz: ${topic.name}`} aria-disabled={offline || undefined} aria-busy={busy(entry.topicId) || undefined} onClick={offline ? undefined : () => void press(entry.topicId, () => start({ title: topic.name, subject: topic.subject, topicIds: [topic.id], difficulty: state.settings.difficulty, mode: "learning", count: Math.min(8, length) }, "review", `Powtórka: ${topic.name}.`))} className={cn("grid size-8 shrink-0 place-items-center rounded-lg border border-ash text-steel outline-none transition-colors hover:bg-canvas-muted hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50", offline && OFFLINE_ROW)}>
                  {busy(entry.topicId) ? <Spinner className="size-3.5" /> : <RefreshCcw className="size-3.5" strokeWidth={2} aria-hidden />}
                </button></NeedsConnection>
              </li>
            );
          })}
        </ul>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-ash text-charcoal">
                {["Temat", "Dział", "Status", "Ostatnio", "Poprawność", ""].map((column, index) => (
                  <th key={index} scope="col" aria-sort={column === "Poprawność" ? "ascending" : undefined} className="px-4 py-2.5 font-medium">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {topics.map((entry) => {
                const topic = TOPICS[entry.topicId];
                return (
                  <tr key={entry.topicId} className="group border-b border-ash/70 transition-colors last:border-b-0 hover:bg-canvas-muted">
                    <td className="px-4 py-3">
                      <Link href={`/dashboard/roadmap/topics/${encodeURIComponent(topic.id)}`} className="flex items-center gap-2.5 font-medium text-charcoal hover:underline">
                        <SubjectMark subject={topic.subject} size="xs" />
                        {topic.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-steel">{topic.chapterName}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={entry.status} declared={entry.declared} />
                    </td>
                    <td className="px-4 py-3 text-steel">{entry.lastAt ? timeAgo(entry.lastAt) : "—"}</td>
                    <td className="px-4 py-3 tabular-nums text-steel">{Math.round(entry.accuracy * 100)}%</td>
                    <td className="px-4 py-3 text-right">
                      <button type="button" aria-disabled={offline || undefined} title={offline ? "Wymaga połączenia" : undefined} aria-busy={busy(entry.topicId) || undefined} onClick={offline ? undefined : () => void press(entry.topicId, () => start({ title: topic.name, subject: topic.subject, topicIds: [topic.id], difficulty: state.settings.difficulty, mode: "learning", count: Math.min(8, length) }, "review", `Powtórka: ${topic.name}`))} className={cn(buttonClass("secondary", "xs"), "relative", busy(entry.topicId) && "opacity-100!", "transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100", offline && "cursor-not-allowed text-silver hover:bg-white")}>
                        <span className={busy(entry.topicId) ? "opacity-0" : undefined}>Powtórz</span>
                        {busy(entry.topicId) ? <Spinner className="absolute inset-0 m-auto size-3.5" /> : null}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!topics.length ? (
          <EmptyState bordered={false} className="md:min-h-[320px]" title="Nic do powtórki" description={mastered ? `Opanowane tematy: ${mastered}. Gdy w treningu zrobisz błąd, temat wróci tutaj.` : "Gdy w treningu albo symulacji zrobisz błąd, temat wróci tutaj, z zadaniami, które pomogą go utrwalić."} card={() => <GhostCard icon={RefreshCcw} />} actions={<Button onClick={() => openBuilder()}>Zacznij trening</Button>} />
        ) : null}
        <ListFooter summary={<>Wyświetlasz <span className="font-semibold">{topics.length}</span> {pluralWord(topics.length, "temat", "tematy", "tematów")}</>} />
      </Card>

      <Card className="mt-4 p-4" as="section">
        <h2 className="mb-3 text-sm font-medium text-charcoal">Ostatnie błędy</h2>
        {recentWrong.length ? (
          <ul className="flex flex-col">
            {recentWrong
              .slice(-8)
              .reverse()
              .map((record) => {
                const question = getQuestion(record.questionId);
                return (
                  <li key={`${record.sourceId}${record.questionId}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-ash/70 py-2.5 last:border-b-0">
                    <span className="w-full min-w-0 truncate text-sm text-charcoal md:w-auto md:flex-1"><PromptText question={question} /></span>
                    <span className="text-xs text-fog">{question?.topicName ?? TOPICS[record.topicId]?.name}</span>
                    <span className="text-xs tabular-nums text-fog">{timeAgo(record.at)}</span>
                    <Link href={record.source === "practice" ? `/dashboard/training/${record.sourceId}` : `/dashboard/simulations/attempt/${record.sourceId}/report`} className="text-xs font-medium text-steel underline decoration-ash underline-offset-4 hover:text-charcoal">
                      Zobacz
                    </Link>
                  </li>
                );
              })}
          </ul>
        ) : (
          <MiniEmpty icon={ScanSearch}>Brak błędnych odpowiedzi w ostatnich 30 dniach.</MiniEmpty>
        )}
      </Card>
    </PageContent>
  );
}
