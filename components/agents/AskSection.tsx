"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, CircleSlash, GraduationCap, Lightbulb, PencilLine, RotateCcw, Route, Timer } from "lucide-react";
import { Face } from "@/components/agents/Face";
import { Bubble, Fact, Field, H2, Layers, Parabola, PlanChip, ReplyCard, Window, glue } from "@/components/agents/parts";
import { AccentTile, type Accent } from "@/components/ui/FeaturePill";
import { cn } from "@/lib/cn";
import type { IconComponent } from "@/lib/icon";

/*
 * The "request, app tile, response" explorer of Dub's SDK pages, with a student's message on the left and the tutor's real
 * reply on the right: the words, the card and the permission are the app's own (components/dashboard/ai/Thread.tsx,
 * lib/dashboard/ai/asks.ts). Scripted here; nothing is sent anywhere. Text, card and permission each have one place, laid
 * out for the fullest tab, so they start on the same line in every tab and nothing jumps.
 */

type Example = {
  key: string;
  label: string;
  icon: IconComponent;
  message: string;
  reply: string;
  card: React.ReactNode;
  /** The app's permission line; none when the tutor only explains. */
  ask?: string;
  /** Whether the app offers "Zapamiętaj wybór" for it. */
  remembers?: boolean;
  /** What the student has after "Zezwól", and the line under it. */
  result?: React.ReactNode;
  allowed?: string;
};

const row = "flex min-h-9 items-center gap-2.5 px-3 text-[13px] leading-5 text-charcoal";

/** A card's body: its area's tile, a name and its facts. */
function Named({ icon, accent, name, facts }: { icon: IconComponent; accent: Accent; name: string; facts: string[] }) {
  return (
    <div className="flex items-center gap-3 px-3 py-2">
      <AccentTile icon={icon} accent={accent} size="lg" />
      <div className="min-w-0">
        <p className="text-pretty text-body font-medium leading-5 text-charcoal">{name}</p>
        <p className="mt-1.5 flex flex-wrap gap-1">
          {facts.map((fact) => (
            <Fact key={fact}>{fact}</Fact>
          ))}
        </p>
      </div>
    </div>
  );
}

const STEPS = ["Wierzchołek", "Miejsca zerowe", "Postać ogólna", "Cały temat"];
const TASKS = [
  ["Procent z liczby", "Łatwy", "3 zadania"],
  ["Podwyżki i obniżki", "Średni", "4 zadania"],
  ["Punkty procentowe", "Trudny", "3 zadania"],
];
const QUEUE = ["Logarytmy", "Potęgi i pierwiastki", "Procenty", "Wartość bezwzględna"];

const EXAMPLES: Example[] = [
  {
    key: "explain",
    label: "Wyjaśnienie",
    icon: Lightbulb,
    message: "Nie rozumiem, jak znaleźć wierzchołek paraboli.",
    reply: "Parabola jest symetryczna, więc wierzchołek leży dokładnie w połowie drogi między miejscami zerowymi.",
    card: null,
  },
  {
    key: "training",
    label: "Trening",
    icon: PencilLine,
    message: "Ułóż mi trening z procentów.",
    reply: "Proponuję 10 zadań CKE z procentów, od podwyżek i obniżek po punkty procentowe.",
    card: (
      <ReplyCard title="Trening" plan={<PlanChip>Pro</PlanChip>}>
        <Named icon={PencilLine} accent="green" name="Procenty" facts={["10 zadań", "Mieszany", "Nauka"]} />
      </ReplyCard>
    ),
    ask: "Korepetytor chce ułożyć trening „Procenty”: 10 zadań",
    remembers: true,
    result: (
      <ReplyCard title="Trening: Procenty" plan={<Fact>10 zadań</Fact>}>
        <ul className="flex flex-1 flex-col divide-y divide-ash">
          {TASKS.map(([topic, level, count]) => (
            <li key={topic} className={cn(row, "flex-1")}>
              <span className="min-w-0 truncate font-medium">{topic}</span>
              <span className="ml-auto flex shrink-0 items-center gap-2 text-steel">
                <Fact>{level}</Fact>
                <span className="w-[62px] text-right">{count}</span>
              </span>
            </li>
          ))}
        </ul>
      </ReplyCard>
    ),
    allowed: "Trening czeka w Materiałach.",
  },
  {
    key: "course",
    label: "Kurs",
    icon: GraduationCap,
    message: "Chcę ogarnąć całą funkcję kwadratową.",
    reply: "Proponuję cztery kroki. Każdy ma krótkie wyjaśnienie i zadania CKE.",
    card: (
      <ReplyCard title="Kurs: Funkcja kwadratowa" plan={<Fact>4 kroki</Fact>}>
        <ol className="grid grid-cols-2 gap-x-3 px-3 py-1">
          {STEPS.map((step, index) => (
            <li key={step} className="flex items-center gap-2 whitespace-nowrap text-[13px] leading-[30px] text-charcoal">
              <span className="tabular-nums text-fog">{index + 1}</span>
              {step}
            </li>
          ))}
        </ol>
      </ReplyCard>
    ),
    ask: "Korepetytor chce ułożyć kurs „Funkcja kwadratowa”: 4 kroki",
    result: (
      <ReplyCard title="Kurs: Funkcja kwadratowa" plan={<Fact>Krok 1 z 4</Fact>}>
        <div className="flex-1 px-3 py-2.5">
          <p className="flex items-center gap-2 text-[13px] font-medium leading-5 text-charcoal">
            <span className="grid size-5 place-items-center rounded-full border border-ash text-xs tabular-nums text-steel">1</span>
            Wierzchołek
            <span className="ml-auto font-normal text-steel">4 zadania</span>
          </p>
          <p className="mt-1.5 text-pretty text-[13px] leading-5 text-steel">{glue("To punkt, w którym parabola zawraca. Leży na jej osi symetrii, w połowie drogi między miejscami zerowymi.")}</p>
        </div>
        <p className={cn(row, "border-t border-ash text-steel")}>
          <span className="grid size-5 place-items-center rounded-full border border-ash text-xs tabular-nums">2</span>
          Miejsca zerowe
          <span className="ml-auto">4 zadania</span>
        </p>
      </ReplyCard>
    ),
    allowed: "Pierwszy krok jest otwarty.",
  },
  {
    key: "simulation",
    label: "Symulacja",
    icon: Timer,
    message: "Chcę sprawdzić się na całym arkuszu.",
    reply: "Ten arkusz będzie dobry. Czas liczy się jak na egzaminie, a zaczynasz, kiedy chcesz.",
    card: (
      <ReplyCard title="Symulacja">
        <Named icon={Timer} accent="lavender" name="Matura 2026 · maj · matematyka" facts={["180 min", "50 pkt"]} />
      </ReplyCard>
    ),
    ask: "Korepetytor proponuje symulację: Matura 2026 · maj",
    result: (
      <ReplyCard title="Symulacja" plan={<Fact>Arkusz CKE</Fact>}>
        <div className="flex flex-1 items-stretch gap-4 p-3">
          <div className="flex w-[88px] shrink-0 flex-col justify-between rounded-md border border-smoke bg-white p-2 text-center font-medium text-charcoal shadow-subtle">
            <span className="text-[9px] leading-3">Egzamin maturalny</span>
            <span className="text-[11px] leading-4">Matematyka</span>
            <span className="text-[9px] leading-3 text-steel">Maj 2026</span>
          </div>
          <dl className="grid flex-1 grid-cols-[auto_1fr] content-center gap-x-4 gap-y-2 text-[13px] leading-5">
            {[
              ["Poziom", "podstawowy"],
              ["Czas", "180 minut"],
              ["Punkty", "50"],
            ].map(([name, value]) => (
              <div key={name} className="contents">
                <dt className="text-steel">{name}</dt>
                <dd className="text-right font-medium text-charcoal">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </ReplyCard>
    ),
    allowed: "Arkusz czeka. Zegar ruszy, gdy zaczniesz.",
  },
  {
    key: "roadmap",
    label: "Roadmapa",
    icon: Route,
    message: "Za tydzień mam sprawdzian z logarytmów.",
    reply: "W takim razie zacznijmy od nich. Pozostałe tematy zostają w tej samej kolejności.",
    card: (
      <ReplyCard title="Zmiana w roadmapie">
        <Named icon={Route} accent="blue" name="Logarytmy" facts={["Na początek działu"]} />
      </ReplyCard>
    ),
    ask: "Korepetytor chce przesunąć „Logarytmy” na początek",
    remembers: true,
    result: (
      <ReplyCard title="Liczby i działania">
        <ol className="flex flex-1 flex-col divide-y divide-ash">
          {QUEUE.map((topic, index) => (
            <li key={topic} className="flex min-h-[30px] flex-1 items-center gap-2.5 px-3 text-[13px] leading-5 text-charcoal">
              <span className="w-3 tabular-nums text-fog">{index + 1}</span>
              <span className={index ? undefined : "font-medium"}>{topic}</span>
              {index ? null : (
                <span className="ml-auto">
                  <Fact>Przesunięte</Fact>
                </span>
              )}
            </li>
          ))}
        </ol>
      </ReplyCard>
    ),
    allowed: "Kolejność jest zmieniona.",
  },
];

/** "Wyjaśnienie" goes on for as long as the student answers. */
const TURNS = [
  { reply: EXAMPLES[0].reply, question: "Jaka jest pierwsza współrzędna wierzchołka?", options: ["1,5", "2"], right: "2", hint: "Policz średnią z 1 i 3. To będzie środek między miejscami zerowymi." },
  { reply: "Zgadza się. Teraz podstaw x = 2 do wzoru funkcji i policz drugą współrzędną.", question: "Ile wynosi y dla x = 2?", options: ["1", "−1"], right: "−1", hint: "Policz jeszcze raz: 4 − 8 + 3. Wierzchołek leży pod osią, więc wynik jest ujemny." },
  { reply: "Dokładnie, W = (2, −1). Teraz znajdziesz wierzchołek każdej paraboli, która ma dwa miejsca zerowe.", question: "Ten sam sposób sprawdzi się w zadaniach CKE.", options: [], right: "", hint: "" },
];
const VERTEX = ["(?, ?)", "(2, ?)", "(2, −1)"];

/** What is on screen by each step: the message, the tutor at work, its words, its card. */
const SENT = 1;
const WORKING = 2;
const REPLY = 3;
const DONE = 4;
const TIMES: Array<[number, number]> = [
  [SENT, 600],
  [WORKING, 1050],
  [REPLY, 2050],
  [DONE, 2500],
];

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ARRIVE = "transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none";
const shown = (on: boolean) => cn(ARRIVE, on ? "opacity-100" : "translate-y-1.5 opacity-0");
const PANE = "flex h-full flex-col justify-between gap-2.5 rounded-xl border border-ash bg-white px-3.5 py-3 shadow-sm";
const PANE_LINE = "text-pretty text-[13px] font-medium leading-5 text-charcoal";
const QUIET = "focus-ring h-8 cursor-pointer rounded-lg border border-ash bg-white px-3 text-[13px] font-medium text-charcoal transition-colors hover:bg-canvas-muted";

export function AskSection() {
  const id = useId();
  const [active, setActive] = useState(0);
  // The server sends the finished picture; it is played only once it can be seen.
  const [step, setStep] = useState(DONE);
  const [answer, setAnswer] = useState<"allow" | "deny" | null>(null);
  const [turn, setTurn] = useState(0);
  const [missed, setMissed] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const timers = useRef<number[]>([]);
  const panel = useRef<HTMLDivElement>(null);
  /** Played by coming into view or by a press, whichever is first; never both. */
  const played = useRef(false);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const outcome = useRef<HTMLParagraphElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const example = EXAMPLES[active];
  const allowed = answer === "allow";

  const stop = () => {
    timers.current.forEach(window.clearTimeout);
    timers.current = [];
  };
  const play = () => {
    stop();
    played.current = true;
    setAnswer(null);
    setTurn(0);
    setMissed(false);
    setSaid(null);
    if (calm()) return setStep(DONE);
    setStep(0);
    timers.current = TIMES.map(([next, at]) => window.setTimeout(() => setStep(next), at));
  };
  const open = (index: number) => {
    setActive(index);
    play();
  };

  useEffect(() => {
    const node = panel.current;
    if (!node || calm() || node.getBoundingClientRect().top < window.innerHeight * 0.8) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        if (!played.current) play();
      },
      { threshold: 0.35 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- played once, the first time it is seen
  }, []);

  // The pressed button is gone: the keyboard and a screen reader go on from what it did.
  const settle = (given: "allow" | "deny") => {
    setAnswer(given);
    requestAnimationFrame(() => outcome.current?.focus({ preventScroll: true }));
  };
  const reply = (option: string) => {
    const right = option === TURNS[turn].right;
    setSaid(`${turn ? "y" : "x"} = ${option}`);
    setMissed(!right);
    if (right) setTurn(turn + 1);
    requestAnimationFrame(() => words.current?.focus({ preventScroll: true }));
  };

  const onKey = (event: React.KeyboardEvent) => {
    const to = { ArrowRight: active + 1, ArrowLeft: active - 1, Home: 0, End: EXAMPLES.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = (to + EXAMPLES.length) % EXAMPLES.length;
    open(next);
    tabs.current[next]?.focus();
  };

  const replies = [
    ...TURNS.flatMap((item, index) => [
      { key: `turn-${index}`, on: active === 0 && turn === index && !missed, text: item.reply },
      { key: `hint-${index}`, on: active === 0 && turn === index && missed, text: item.hint },
    ]),
    ...EXAMPLES.slice(1).map((item) => ({ key: item.key, on: item === example, text: item.reply })),
  ];

  return (
    <section id="rozmowa" aria-labelledby={`${id}-heading`} className="scroll-mt-14 px-3 py-16 sm:py-24">
      <h2 id={`${id}-heading`} className={cn(H2, "text-center")}>
        Wystarczy jedna wiadomość
      </h2>

      <div role="tablist" aria-label="Przykłady rozmów" onKeyDown={onKey} className="mx-auto mt-8 flex max-w-[460px] justify-between gap-1 sm:mt-12">
        {EXAMPLES.map((item, index) => {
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
              aria-selected={on}
              aria-controls={`${id}-panel`}
              tabIndex={on ? 0 : -1}
              onClick={() => open(index)}
              className="focus-ring group flex min-w-0 flex-1 cursor-pointer flex-col items-center gap-3 rounded-lg"
            >
              <span className={cn("grid size-[46px] place-items-center rounded-full border bg-white transition-[border-color,box-shadow,color] duration-150", on ? "border-charcoal text-charcoal ring-1 ring-charcoal" : "border-smoke text-fog group-hover:border-silver group-hover:text-charcoal")}>
                <item.icon className="size-5" strokeWidth={1.75} aria-hidden />
              </span>
              <span className={cn("text-[11px] font-medium leading-4 transition-colors min-[390px]:text-xs", on ? "text-charcoal" : "text-fog group-hover:text-charcoal")}>{item.label}</span>
            </button>
          );
        })}
      </div>

      <div
        ref={panel}
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-tab-${active}`}
        className="mx-auto mt-8 grid max-w-[1216px] grid-cols-1 rounded-[32px] border border-smoke bg-black/[0.02] p-3.5 sm:mt-12 sm:rounded-[48px] sm:p-10 lg:grid-cols-[minmax(0,1fr)_74px_80px_74px_minmax(0,1fr)]"
      >
        <Window title="Twoja wiadomość">
          <div className="flex flex-1 flex-col justify-between gap-4 p-4">
            <div>
              <p aria-hidden className="mb-3 text-center text-xs text-fog">
                Dzisiaj
              </p>
              <Layers className={shown(step >= SENT)} items={EXAMPLES.map((item) => ({ key: item.key, on: item === example, node: <Bubble>{glue(item.message)}</Bubble> }))} />
              <Bubble className={cn("mt-2", shown(!!said), said ? null : "invisible")}>{said ?? "x = 2"}</Bubble>
            </div>
            <Field typing={step < SENT ? example.message : undefined} />
          </div>
        </Window>

        <Wire flowing={step === SENT} />
        <div className="mx-auto grid size-20 place-items-center self-center rounded-2xl border border-black/20 bg-white bg-clip-padding ring-4 ring-black/10">
          <Face size={46} working={step === SENT || step === WORKING} />
        </div>
        <Wire flowing={step === WORKING} />

        <Window
          title="Korepetytor AI"
          control={
            <button type="button" aria-label="Odtwórz rozmowę jeszcze raz" onClick={play} className="focus-ring -mr-1.5 grid size-8 cursor-pointer place-items-center rounded-md text-steel transition-colors hover:bg-paper-mist hover:text-charcoal">
              <RotateCcw className="size-4" strokeWidth={1.75} aria-hidden />
            </button>
          }
        >
          <div className="flex flex-1 flex-col gap-3 p-4">
            <div ref={words} tabIndex={-1} className="outline-none">
              <Layers className={shown(step >= REPLY)} items={replies.map((item) => ({ ...item, node: <p className="text-pretty text-body leading-6 text-charcoal">{glue(item.text)}</p> }))} />
            </div>

            <div className={cn("grid flex-1", shown(step >= DONE))}>
              <div className={cn("flex min-w-0 flex-col gap-3 [grid-area:1/1]", allowed ? "invisible" : null)}>
                <Layers
                  className="flex-1"
                  items={EXAMPLES.map((item, index) => ({
                    key: item.key,
                    on: item === example && !allowed,
                    node: index ? item.card : <GraphCard vertex={VERTEX[turn]} />,
                  }))}
                />
                <div inert={step < DONE}>
                  <Layers
                    items={[
                      ...TURNS.map((item, index) => ({
                        key: item.question,
                        on: active === 0 && turn === index,
                        node: (
                          <div role="group" aria-label="Twoja odpowiedź" className={PANE}>
                            <p className={PANE_LINE}>{glue(item.question)}</p>
                            <div className="flex justify-end gap-2">
                              {item.options.map((option) => (
                                <button key={option} type="button" onClick={() => reply(option)} className={cn(QUIET, "min-w-14 tabular-nums")}>
                                  {option}
                                </button>
                              ))}
                              {item.options.length ? null : (
                                <button type="button" onClick={play} className={QUIET}>
                                  Od początku
                                </button>
                              )}
                            </div>
                          </div>
                        ),
                      })),
                      ...EXAMPLES.slice(1).map((item) => ({
                        key: item.key,
                        on: item === example && !answer,
                        node: (
                          <div role="group" aria-label="Zgoda" className={PANE}>
                            <p className={PANE_LINE}>{glue(item.ask!)}</p>
                            <div className="flex flex-wrap items-center justify-end gap-2">
                              {item.remembers ? (
                                <label className="mr-auto inline-flex min-h-8 cursor-pointer items-center gap-2 text-[13px] text-steel max-[439px]:w-full">
                                  <input type="checkbox" className="size-3.5 accent-charcoal" />
                                  Zapamiętaj wybór
                                </label>
                              ) : null}
                              <button type="button" onClick={() => settle("deny")} className={QUIET}>
                                Nie teraz
                              </button>
                              <button type="button" onClick={() => settle("allow")} className="focus-ring h-8 cursor-pointer rounded-lg bg-charcoal px-3 text-[13px] font-medium text-white transition-colors hover:bg-graphite">
                                Zezwól
                              </button>
                            </div>
                          </div>
                        ),
                      })),
                      {
                        key: "denied",
                        on: answer === "deny",
                        node: (
                          <div className={PANE}>
                            {answer === "deny" ? (
                              <p ref={outcome} tabIndex={-1} role="status" className="flex items-center gap-1.5 text-[13px] font-medium leading-5 text-steel outline-none">
                                <CircleSlash className="size-3.5" strokeWidth={2} aria-hidden />
                                Odrzucone
                              </p>
                            ) : null}
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-[13px] leading-5 text-steel">Nic się nie zmieniło.</p>
                              <button type="button" onClick={play} className={QUIET}>
                                Od początku
                              </button>
                            </div>
                          </div>
                        ),
                      },
                    ]}
                  />
                </div>
              </div>

              <div className={cn("flex min-w-0 flex-col gap-3 [grid-area:1/1]", allowed ? "motion-safe:animate-rise [--offset:6px]" : "invisible")}>
                <Layers className="flex-1" items={EXAMPLES.slice(1).map((item) => ({ key: item.key, on: item === example && allowed, node: item.result }))} />
                <p ref={allowed ? outcome : undefined} tabIndex={-1} role={allowed ? "status" : undefined} className="flex items-center gap-1.5 px-1 text-[13px] font-medium leading-5 text-[#15803d] outline-none">
                  <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
                  {example.allowed}
                </p>
              </div>
            </div>
          </div>
        </Window>
      </div>
    </section>
  );
}

function GraphCard({ vertex }: { vertex: string }) {
  return (
    <div className="flex h-full items-center gap-4 rounded-2xl border border-ash bg-white p-2 pr-4">
      <div className="w-[168px] shrink-0 sm:w-[208px]">
        <Parabola />
      </div>
      <dl className="min-w-0 flex-1 space-y-2 text-xs leading-4">
        <div>
          <dt className="text-steel">Miejsca zerowe</dt>
          <dd className="mt-0.5 text-[13px] font-medium text-charcoal">1 i 3</dd>
        </div>
        <div>
          <dt className="text-steel">Wierzchołek W</dt>
          <dd className="mt-0.5 text-[13px] font-medium tabular-nums text-charcoal">{vertex}</dd>
        </div>
      </dl>
    </div>
  );
}

/** The dashed line between a window and the tile; a light runs along it while something is on its way. */
function Wire({ flowing }: { flowing: boolean }) {
  return (
    <span aria-hidden className="relative mx-auto block h-8 w-0 border-l border-dashed border-silver lg:h-0 lg:w-full lg:self-center lg:border-l-0 lg:border-t">
      {flowing ? <span className="ask-flow absolute -left-[3px] top-0 size-[5px] rounded-full bg-[#eab308] lg:-top-[3px] lg:left-0" /> : null}
    </span>
  );
}
