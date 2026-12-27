"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpToLine, ChartBarIncreasing, ChartSpline, Check, CircleCheck, CornerDownRight, ListOrdered, ListPlus, Move, SquareFunction, Trash2, TrendingUp } from "lucide-react";
import { Bubble, Field, Layers, Window, glue } from "@/components/agents/parts";
import { cn } from "@/lib/cn";
import type { IconComponent } from "@/lib/icon";

/*
 * Działy, the app's roadmap (components/dashboard/views/RoadmapViews.tsx: a chapter's line, then a card a topic), beside the
 * conversation that changes it. Each caption is one change propose_roadmap_change can make (lib/ai/tools.server.ts) and does
 * here what the app does: a moved topic leads its chapter, a topic marked as known waits to be confirmed by answers.
 */

type Status = "Do odkrycia" | "W nauce" | "Przećwiczony" | "Opanowany" | "Do potwierdzenia";
type Topic = { name: string; about: string; icon: IconComponent; status: Status };

const TOPICS: Topic[] = [
  { name: "Pojęcie funkcji", about: "Dziedzina i zbiór wartości, miejsca zerowe", icon: SquareFunction, status: "Opanowany" },
  { name: "Funkcja liniowa", about: "Współczynnik kierunkowy, proste równoległe", icon: TrendingUp, status: "W nauce" },
  { name: "Funkcja kwadratowa", about: "Wierzchołek paraboli, miejsca zerowe", icon: ChartSpline, status: "Do odkrycia" },
  { name: "Funkcja wykładnicza", about: "Wykres i własności funkcji wykładniczej", icon: ChartBarIncreasing, status: "Do odkrycia" },
  { name: "Przekształcenia wykresów", about: "Przesunięcie o wektor, symetria względem osi", icon: Move, status: "Do odkrycia" },
];
const ADDED: Topic = { name: "Pochodna funkcji", about: "Pochodna wielomianu, styczna do wykresu", icon: ChartSpline, status: "Do odkrycia" };
const NEXT: Topic[] = [
  { name: "Ciąg arytmetyczny", about: "Różnica ciągu, wzór na n-ty wyraz", icon: ListOrdered, status: "Do odkrycia" },
  { name: "Ciąg geometryczny", about: "Iloraz ciągu, wzór na n-ty wyraz", icon: ChartBarIncreasing, status: "Do odkrycia" },
];

type Change = { key: string; icon: IconComponent; title: string; text: string; message: string; reply: string; ask: string; topic: string; order: string[]; status?: Status };
const names = TOPICS.map((topic) => topic.name);

const CHANGES: Change[] = [
  {
    key: "front",
    icon: ArrowUpToLine,
    title: "Przesuwa na początek",
    text: "Zaczniesz od tematu, który jest teraz najważniejszy.",
    message: "Za tydzień mam sprawdzian z funkcji kwadratowej.",
    reply: "Zacznijmy więc od niej. Pozostałe tematy zostają w tej samej kolejności.",
    ask: "Korepetytor chce przesunąć „Funkcja kwadratowa” na początek",
    topic: "Funkcja kwadratowa",
    order: [names[2], names[0], names[1], names[3], names[4]],
  },
  {
    key: "add",
    icon: ListPlus,
    title: "Dodaje temat",
    text: "Także z poziomu rozszerzonego, jeśli chcesz.",
    message: "Chcę już zacząć pochodne z rozszerzenia.",
    reply: "Pochodna funkcji jest na poziomie rozszerzonym. Mogę dodać ją do Twojego planu.",
    ask: "Korepetytor chce dodać „Pochodna funkcji” do roadmapy",
    topic: ADDED.name,
    order: [...names, ADDED.name],
  },
  {
    key: "known",
    icon: CircleCheck,
    title: "Oznacza jako opanowany",
    text: "Kilka rozwiązanych zadań potwierdzi, że umiesz temat.",
    message: "Funkcję liniową mam już opanowaną.",
    reply: "Dobrze, oznaczę ten temat. Rozwiąż potem kilka zadań, żeby to potwierdzić.",
    ask: "Korepetytor chce oznaczyć „Funkcja liniowa” jako opanowany temat",
    topic: names[1],
    order: names,
    status: "Do potwierdzenia",
  },
  {
    key: "remove",
    icon: Trash2,
    title: "Usuwa temat lub dział",
    text: "Twoje wyniki zostają, a temat możesz przywrócić.",
    message: "Usuń na razie przekształcenia wykresów.",
    reply: "Usunę ten temat z planu. Wyniki zostaną, a temat przywrócisz w każdej chwili.",
    ask: "Korepetytor chce usunąć „Przekształcenia wykresów” z roadmapy",
    topic: names[4],
    order: names.slice(0, 4),
  },
];

/** The message is written, sent, answered; "Zezwól" is pressed; the roadmap changes. */
const SENT = 1;
const REPLY = 2;
const PRESS = 3;
const CHANGED = 4;
const TIMES: Array<[number, number]> = [
  [SENT, 700],
  [REPLY, 1500],
  [PRESS, 3100],
  [CHANGED, 3400],
];

const EASE = "duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none";
const ARRIVE = cn("transition-[opacity,transform]", EASE);
const shown = (on: boolean) => cn(ARRIVE, on ? "opacity-100" : "translate-y-1.5 opacity-0");
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Heights in px: a card with the gap under it, a chapter's line. */
const CARD = 58;
const LINE = 34;

export function RoadmapChanges() {
  const id = useId();
  const [active, setActive] = useState(0);
  const [step, setStep] = useState(CHANGED);
  const panel = useRef<HTMLDivElement>(null);
  /** Played by coming into view or by a press, whichever is first; never both. */
  const played = useRef(false);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const timers = useRef<number[]>([]);
  const change = CHANGES[active];
  const changed = step >= CHANGED;

  const stop = () => {
    timers.current.forEach(window.clearTimeout);
    timers.current = [];
  };
  const play = (index: number) => {
    stop();
    played.current = true;
    setActive(index);
    if (calm()) return setStep(CHANGED);
    setStep(0);
    timers.current = TIMES.map(([next, at]) => window.setTimeout(() => setStep(next), at));
  };

  useEffect(() => {
    const node = panel.current;
    if (!node || calm() || node.getBoundingClientRect().top < window.innerHeight * 0.8) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        if (!played.current) play(0);
      },
      { threshold: 0.4 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- played once, the first time it is seen
  }, []);

  const onKey = (event: React.KeyboardEvent) => {
    const to = { ArrowRight: active + 1, ArrowDown: active + 1, ArrowLeft: active - 1, ArrowUp: active - 1, Home: 0, End: CHANGES.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = (to + CHANGES.length) % CHANGES.length;
    play(next);
    tabs.current[next]?.focus();
  };

  const order = changed ? change.order : names;
  const mastered = 1;
  const below = LINE + order.length * CARD + 12;

  return (
    <div className="flex flex-col border-t border-ash bg-canvas-muted px-3 py-6 sm:px-10 sm:py-10">
      <div ref={panel} role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${active}`} className="grid gap-4 max-lg:order-2 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:gap-5">
        <Window title="Korepetytor AI">
          <div className="flex flex-1 flex-col gap-3.5 p-4">
            <Layers className={shown(step >= SENT)} items={CHANGES.map((item, index) => ({ key: item.key, on: index === active, node: <Bubble>{glue(item.message)}</Bubble> }))} />
            <Layers className={shown(step >= REPLY)} items={CHANGES.map((item, index) => ({ key: item.key, on: index === active, node: <p className="text-pretty text-body leading-6 text-charcoal">{glue(item.reply)}</p> }))} />
            {/* Drawn, not pressed by the student: what it asks is said in the caption's own words. */}
            <Layers
              className={cn("mt-auto select-none rounded-xl border border-ash bg-white px-3.5 py-3 shadow-sm", shown(step >= REPLY))}
              items={CHANGES.map((item, index) => ({
                key: item.key,
                on: index === active,
                node: (
                  <div aria-hidden className="flex h-full flex-col justify-between gap-2.5 text-[13px] font-medium">
                    <p className="text-pretty leading-5 text-charcoal">{glue(item.ask)}</p>
                    <div className="grid leading-[30px]">
                      <p className={cn("flex justify-end gap-2 [grid-area:1/1]", changed ? "invisible" : null)}>
                        <span className="rounded-lg border border-ash bg-white px-3 text-charcoal">Nie teraz</span>
                        <span className={cn("rounded-lg border border-charcoal bg-charcoal px-3 text-white transition-transform duration-150", step === PRESS ? "scale-90" : null)}>Zezwól</span>
                      </p>
                      <p className={cn("flex items-center gap-1.5 text-[#15803d] [grid-area:1/1]", ARRIVE, changed ? null : "invisible opacity-0")}>
                        <Check className="size-3.5" strokeWidth={2.5} />
                        Zatwierdzone
                      </p>
                    </div>
                  </div>
                ),
              }))}
            />
            <Field typing={step < SENT ? change.message : undefined} />
          </div>
        </Window>

        <Window title="Działy">
          <div className="relative min-h-[430px] flex-1 overflow-hidden rounded-b-2xl [mask-image:linear-gradient(#000_82%,transparent)]">
            <div className="absolute inset-x-3 top-3 sm:inset-x-4">
              <ChapterLine name="Funkcje" done={mastered} of={order.length} />
              {[...TOPICS, ADDED].map((topic) => {
                const at = order.indexOf(topic.name);
                const on = at >= 0;
                const touched = changed && change.topic === topic.name;
                return <TopicCard key={topic.name} topic={touched && change.status ? { ...topic, status: change.status } : topic} added={topic === ADDED} touched={touched && on} hidden={!on} at={LINE + (on ? at : names.length - (topic === ADDED ? 0 : 1)) * CARD} />;
              })}
              <div className={cn("absolute inset-x-0 top-0 transition-transform", EASE)} style={{ transform: `translateY(${below}px)` }}>
                <ChapterLine name="Ciągi" done={0} of={3} />
                {NEXT.map((topic, index) => (
                  <TopicCard key={topic.name} topic={topic} at={LINE + index * CARD} />
                ))}
              </div>
            </div>
          </div>
        </Window>
      </div>

      <div role="tablist" aria-label="Zmiany w roadmapie" onKeyDown={onKey} className="grid grid-cols-2 gap-x-3 max-lg:order-1 max-lg:mb-6 max-lg:gap-y-4 lg:mt-10 lg:grid-cols-4 lg:gap-x-5">
        {CHANGES.map((item, index) => {
          const on = index === active;
          return (
            <button
              key={item.key}
              ref={(node) => {
                tabs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`${id}-tab-${index}`}
              aria-labelledby={`${id}-name-${index}`}
              aria-describedby={`${id}-text-${index}`}
              aria-selected={on}
              aria-controls={`${id}-panel`}
              tabIndex={on ? 0 : -1}
              onClick={() => play(index)}
              className={cn("focus-ring group flex cursor-pointer flex-col items-start border-l pl-4 text-left text-body transition-colors duration-200 sm:pl-5", on ? "border-charcoal" : "border-smoke")}
            >
              <item.icon className={cn("size-4 transition-colors", on ? "text-charcoal" : "text-fog")} strokeWidth={2} aria-hidden />
              <span id={`${id}-name-${index}`} className={cn("mt-2.5 font-medium leading-5 transition-colors", on ? "text-charcoal" : "text-fog group-hover:text-charcoal")}>{item.title}</span>
              <span id={`${id}-text-${index}`} className={cn("mt-2 hidden text-balance leading-5 transition-colors sm:block", on ? "text-steel" : "text-fog")}>{glue(item.text)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ChapterLine({ name, done, of }: { name: string; done: number; of: number }) {
  return (
    <p className="flex h-[26px] items-start gap-1 px-1 text-body font-semibold leading-5 text-charcoal">
      {name}
      <span className="font-normal tabular-nums text-fog">
        · {done}/{of} opanowane
      </span>
    </p>
  );
}

const TONE: Record<Status, string> = {
  "Do odkrycia": "bg-paper-mist text-steel",
  "W nauce": "bg-soft-amber text-[#b45309]",
  Przećwiczony: "bg-soft-blue text-[#1d4ed8]",
  Opanowany: "bg-soft-mint text-[#15803d]",
  "Do potwierdzenia": "border border-dashed border-smoke text-steel",
};

/** One topic as the app's card, at its own height in the list, so a change of order is seen as a move. */
function TopicCard({ topic, at, added = false, touched = false, hidden = false }: { topic: Topic; at: number; added?: boolean; touched?: boolean; hidden?: boolean }) {
  return (
    <div
      aria-hidden={hidden}
      className={cn("absolute inset-x-0 top-0 flex h-[50px] items-center gap-3 rounded-xl border bg-white px-3 transition-[transform,opacity,border-color,box-shadow,visibility]", EASE, touched ? "z-10 border-charcoal shadow-md" : "border-ash", hidden ? "invisible opacity-0" : null)}
      style={{ transform: `translateY(${at}px)${hidden ? " scale(0.97)" : ""}` }}
    >
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full border border-ash bg-gradient-to-b from-white to-paper-mist">
        <topic.icon className="size-4 text-electric-blue" strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-body font-semibold leading-5 text-charcoal">
          <span className="truncate">{topic.name}</span>
          {added ? <span className="hidden h-5 items-center rounded-md bg-soft-violet px-1.5 text-xs font-medium text-[#6d28d9] sm:inline-flex">Dodany</span> : null}
        </span>
        <span className="hidden items-center gap-1 text-xs leading-4 text-fog sm:flex">
          <CornerDownRight className="size-3 shrink-0 text-silver" strokeWidth={1.75} aria-hidden />
          <span className="truncate">{topic.about}</span>
        </span>
      </span>
      <span className={cn("inline-flex h-5 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs font-medium", TONE[topic.status])}>
        {topic.status === "Opanowany" ? <Check className="size-3" strokeWidth={2.25} aria-hidden /> : null}
        {topic.status}
      </span>
    </div>
  );
}
