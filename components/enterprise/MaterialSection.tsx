import {
  BookMarked, BookOpen, CalendarClock, ChartPie, Check, Cone, Cylinder, Dices, Feather, FunctionSquare, Headphones, Languages, Mail, MessageSquare, Percent, PenLine, Pi, Quote, Radical, Ruler, Shapes, Sigma, Speech, SpellCheck, Theater, Timer, Triangle, Variable,
} from "lucide-react";
import { AWAY, Band, BandHeading, Cell, Cells, FADE_IN, FADE_OUT, LATE, POP, Pick, Tag, after } from "@/components/enterprise/pieces";
import { Learner } from "@/components/enterprise/Learner";
import { BrandMark } from "@/components/ui/BrandMark";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import type { IconComponent } from "@/lib/icon";

export function MaterialSection() {
  return (
    <Band labelledBy="material-heading">
      <BandHeading id="material-heading" lines={["Cały materiał", "w jednym miejscu"]}>
        Bez szukania zadań na wielu stronach.
      </BandHeading>
      <Cells columns={3}>
        <Cell title="Trzy przedmioty, jedno konto" picture={<RingsPicture />} link={{ href: "/math", label: "Zobacz matematykę" }}>
          Matematyka, język polski i język angielski na egzamin ósmoklasisty i maturę.
        </Cell>
        <Cell title="Materiał podzielony na tematy" picture={<TopicsPicture />} link={{ href: "/roadmap", label: "Poznaj roadmapę" }}>
          Roadmapa pokazuje, co zostało opanowane i co warto ćwiczyć dalej.
        </Cell>
        <Cell title="Nauka w stałym rytmie" picture={<ReminderPicture />} link={{ href: "/training", label: "Zobacz trening" }}>
          Uczeń planuje naukę, a Examax przypomina o kolejnych treningach.
        </Cell>
      </Cells>
      <NoInstall />
    </Band>
  );
}

/* ── Topics of the three subjects, in rings around the mark ──────────────── */

const BLUE = "bg-soft-blue/70 text-electric-blue";
const GREEN = "bg-soft-mint/70 text-[#15803d]";
const VIOLET = "bg-soft-violet/70 text-lavender";
const AMBER = "bg-soft-amber/80 text-[#b45309]";

type Spot = { icon: IconComponent; tint: string } | { who: React.ComponentProps<typeof Learner>["who"] };

/** From the inside out, each ring smaller and fainter than the one before. */
const RINGS: { radius: number; size: number; opacity: number; from: number; spots: Spot[] }[] = [
  { radius: 56, size: 24, opacity: 1, from: -90, spots: [{ icon: Sigma, tint: BLUE }, { icon: BookMarked, tint: GREEN }, { who: "maja" }, { icon: Triangle, tint: BLUE }, { icon: Languages, tint: VIOLET }, { icon: BookOpen, tint: GREEN }, { icon: Percent, tint: AMBER }, { who: "kacper" }] },
  { radius: 94, size: 22, opacity: 0.9, from: -78, spots: [{ icon: FunctionSquare, tint: BLUE }, { icon: PenLine, tint: GREEN }, { icon: Headphones, tint: VIOLET }, { icon: Shapes, tint: AMBER }, { who: "szymon" }, { icon: Speech, tint: VIOLET }, { icon: Cone, tint: BLUE }, { icon: Quote, tint: GREEN }, { icon: Pi, tint: BLUE }, { who: "zuzanna" }] },
  { radius: 130, size: 20, opacity: 0.6, from: -90, spots: [{ icon: SpellCheck, tint: GREEN }, { icon: Dices, tint: AMBER }, { icon: MessageSquare, tint: VIOLET }, { icon: Radical, tint: BLUE }, { icon: Theater, tint: GREEN }, { icon: Ruler, tint: BLUE }, { icon: Languages, tint: VIOLET }, { icon: ChartPie, tint: AMBER }, { icon: Feather, tint: GREEN }, { icon: Cylinder, tint: BLUE }, { icon: Headphones, tint: VIOLET }, { icon: Variable, tint: BLUE }] },
];

function RingsPicture() {
  return (
    <div className="relative size-[290px] shrink-0 [mask-image:radial-gradient(closest-side,#000_78%,transparent)]">
      {RINGS.map((ring, level) =>
        ring.spots.map((spot, index) => {
          const turn = ((ring.from + (index * 360) / ring.spots.length) * Math.PI) / 180;
          const place = { left: `${(145 + ring.radius * Math.cos(turn)).toFixed(1)}px`, top: `${(145 + ring.radius * Math.sin(turn)).toFixed(1)}px`, opacity: ring.opacity };
          return (
            <span key={`${level}-${index}`} className="absolute -translate-x-1/2 -translate-y-1/2" style={place}>
              <span className={cn("block", POP)} style={after(level * 260 + index * 35)}>
                {"who" in spot ? (
                  <Learner who={spot.who} size={ring.size} className="rounded-full" />
                ) : (
                  <span className={cn("grid place-items-center rounded-full", spot.tint)} style={{ width: ring.size, height: ring.size }}>
                    <spot.icon className="size-1/2" strokeWidth={2.25} />
                  </span>
                )}
              </span>
            </span>
          );
        }),
      )}
      <span className="absolute left-1/2 top-1/2 grid size-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-gradient-to-b from-[#404040] to-black shadow-lg">
        <BrandMark className="size-5 text-white" />
      </span>
    </div>
  );
}

/* ── Topics and their four statuses ──────────────────────────────────────── */

const TOPICS = [
  { icon: Variable, tint: BLUE, name: "Równania liniowe", tone: "green", status: "Opanowany" },
  { icon: FunctionSquare, tint: AMBER, name: "Funkcja liniowa", tone: "blue", status: "Przećwiczony", before: "W nauce" },
  { icon: Percent, tint: GREEN, name: "Procenty", tone: "amber", status: "W nauce" },
  { icon: Shapes, tint: VIOLET, name: "Graniastosłupy", tone: "neutral", status: "Do odkrycia" },
  { icon: Cone, tint: BLUE, name: "Bryły obrotowe", tone: "neutral", status: "Do odkrycia" },
] as const;

function TopicsPicture() {
  return (
    <div className={cn("w-full max-w-[272px] rounded-xl border border-ash bg-canvas-muted", FADE_OUT)}>
      <p className="-m-px flex items-center gap-2.5 rounded-xl border border-ash bg-white px-3 py-2 text-xs font-medium text-charcoal shadow-subtle">
        <span className="size-3.5 rounded-full bg-electric-blue" />
        <span>
          <span className="block text-[10px] font-normal leading-3 text-fog">Roadmapa</span>
          Matematyka
        </span>
      </p>
      {TOPICS.map((topic) => (
        <p key={topic.name} className="flex h-[42px] items-center gap-2.5 px-3 text-xs font-medium text-charcoal">
          <span className={cn("grid size-5 place-items-center rounded-full", topic.tint)}>
            <topic.icon className="size-3" strokeWidth={2} />
          </span>
          {topic.name}
          <span className="relative ml-auto flex justify-end">
            {"before" in topic ? (
              <span className={cn("absolute right-0 top-0", AWAY)} style={after(900)}>
                <Tag tone="amber">{topic.before}</Tag>
              </span>
            ) : null}
            <span className={"before" in topic ? cn("flex", FADE_IN) : "flex"} style={after(900)}>
              <Tag tone={topic.tone} icon={topic.tone === "green" ? Check : undefined}>
                {topic.status}
              </Tag>
            </span>
          </span>
        </p>
      ))}
    </div>
  );
}

/* ── A planned training, the rule and its reminder ───────────────────────── */

function ReminderPicture() {
  const step = "flex h-9 items-center gap-2 rounded-lg border border-ash bg-white pl-1.5 pr-3 text-xs text-charcoal shadow-subtle";
  const icon = "grid size-6 place-items-center rounded-md bg-paper-mist";
  return (
    <div className="flex w-full max-w-[294px] flex-col items-center">
      <p className={step}>
        <span className={icon}>
          <CalendarClock className="size-3.5" strokeWidth={1.75} />
        </span>
        Gdy uczeń <Pick>zaplanuje trening</Pick>
      </p>
      <span className="h-3 w-px bg-ash" />
      <p className={cn(step, LATE)} style={after(350)}>
        <span className={icon}>
          <Timer className="size-3.5" strokeWidth={1.75} />
        </span>
        Examax wyśle <Pick>przypomnienie</Pick>
      </p>
      <span className="h-3 w-px bg-ash" />
      <div className={cn("w-full", LATE)} style={after(800)}>
        <div className="overflow-hidden rounded-xl border border-ash bg-white">
          <p className="flex h-8 items-center justify-center gap-1.5 border-b border-ash bg-canvas-muted text-xs font-medium text-steel">
            <Mail className="size-3.5" strokeWidth={1.75} />
            Powiadomienie
          </p>
          <div className="p-3.5">
            <span className="grid size-7 place-items-center rounded-full bg-charcoal">
              <BrandMark className="size-3 text-white" />
            </span>
            <p className="mt-2.5 text-xs font-medium text-charcoal">Czas na trening</p>
            <p className="mt-1.5 text-xs text-steel">
              Zaplanowany trening: <Pick>Procenty</Pick>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── Nothing to install ──────────────────────────────────────────────────── */

const RAYS = Array.from({ length: 24 }, (_, index) => (index * 15 * Math.PI) / 180);

function NoInstall() {
  return (
    <div className="flex flex-col items-center gap-x-14 gap-y-5 border-t border-ash bg-paper-mist px-5 py-8 text-center sm:flex-row sm:px-12 sm:text-left">
      <div aria-hidden className="relative grid h-[124px] w-[168px] shrink-0 place-items-center">
        <svg viewBox="-84 -62 168 124" className="absolute inset-0 size-full [mask-image:radial-gradient(closest-side,#000_35%,transparent)]" stroke="var(--color-pebble)" strokeWidth="0.75">
          {RAYS.map((turn) => (
            <line key={turn} x1={(24 * Math.cos(turn)).toFixed(1)} y1={(24 * Math.sin(turn)).toFixed(1)} x2={(84 * Math.cos(turn)).toFixed(1)} y2={(62 * Math.sin(turn)).toFixed(1)} />
          ))}
        </svg>
        <span className="relative grid size-[50px] place-items-center rounded-xl bg-gradient-to-b from-[#404040] to-black shadow-lg">
          <BrandMark className="size-6 text-white" />
        </span>
      </div>
      <div className="flex flex-col items-center sm:items-start">
        <h3 className="text-body-lg font-medium text-charcoal">Działa wszędzie</h3>
        <p className="mt-1 text-pretty text-body text-steel">Wystarczy przeglądarka. Examax działa na komputerze, tablecie i{"\u00a0"}telefonie.</p>
        <Button href="#kontakt" variant="outline" className="mt-4">
          Zapytaj o wdrożenie
        </Button>
      </div>
    </div>
  );
}
