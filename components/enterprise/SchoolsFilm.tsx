"use client";

import { memo } from "react";
import {
  Bell,
  BookOpen,
  CalendarDays,
  ChartNoAxesColumn,
  Check,
  ChevronRight,
  ChevronsUpDown,
  CircleCheck,
  ClipboardCheck,
  CornerDownRight,
  Download,
  Ellipsis,
  FileText,
  GraduationCap,
  Languages,
  ListChecks,
  ListFilter,
  MessageSquare,
  PencilLine,
  Plus,
  Search,
  Sigma,
  Target,
  Users,
  X,
} from "lucide-react";
import { Face } from "@/components/agents/Face";
import { Learner } from "@/components/enterprise/Learner";
import { ROADMAP } from "@/components/hero-film/demoData";
import { AreaChart, Chip, CONTENT_X, CONTENT_Y, MAIN_X, NavHeading, NavRow, Page, PrimaryButton, Shell, StatusPill, type Status } from "@/components/hero-film/kit";
import { ramp, settle } from "@/components/hero-film/motion";
import { Pointer, planMoves, pointAt, pressAt, type Point, type Target as Aim } from "@/components/hero-film/pointer";
import { cn } from "@/lib/cn";
import type { IconComponent } from "@/lib/icon";

/*
 * The teacher's window at the top of /enterprise, drawn from a frame like the
 * homepage's film (hero-film): three screens, each with one thing the teacher
 * does. SchoolsStage keeps the time. The class, the names and the results are
 * made up; schools don't have these screens yet (PRODUCT.md, plans).
 */

const FPS = 30;
const s = (seconds: number) => Math.round(seconds * FPS);

/** Screens in the order of the boxes under the window. */
const TITLES = ["Praca domowa", "Sprawdzanie", "Wyniki klasy"] as const;
export type Screen = 0 | 1 | 2;

/** The click in the sidebar that opens the next screen, and the end of each. */
const NEXT = [s(13.2), s(7), s(13)];
export const LENGTH = NEXT.map((at) => at + 4);
/** When the cursor sets off for that click; a held screen starts over here instead. */
export const LEAVE = NEXT.map((at) => at - s(1.4));
/** The finished screen, for a visitor who asked for less motion. */
export const STILL = [s(10.6), s(5), s(9)];
/** Where the cursor waits when the page opens. */
export const START: Point = { x: 570, y: 303 };

const HOMEWORK = { click: s(2.4), open: s(2.5), field: s(3.6), type: s(3.8), fill: s(5.6), send: s(9.2), close: s(9.3) };
const CHECK = { click: s(2.7), first: s(2.85), step: 5 };
const RESULTS = { click: s(2.8), open: s(2.9), field: s(4), type: s(4.2), answer: s(6.2), scores: s(6.6), click2: s(10), close: s(12) };

/** Is a pop-up open, which the floating cards would cover on a small screen? */
export const popUp = (screen: Screen, frame: number) =>
  (screen === 0 && frame >= HOMEWORK.click && frame < HOMEWORK.close) || (screen === 2 && frame >= RESULTS.click);

/* The content is 893px wide, 580px where a phone shows it (max-md:w-[580px]). */
const NARROW_W = 580;
const WIDE = "w-[893px] max-md:w-[580px]";
/** The pop-ups' frames inside the main panel, and the same on a phone. */
const BUILDER = { x: 30, y: 12, w: 690, h: 398 };
const ASK = { x: 62, y: 30, w: 620, h: 400 };
const NARROW_POPUP = { x: 22, w: 536 };
const FOOT_H = 46;

/** The centre of row `index` of the sidebar's first group. */
const row = (index: number): Point => ({ x: 121, y: 79 + 28 * index });

function targets(screen: Screen, narrow: boolean): Aim[] {
  const right = CONTENT_X + (narrow ? NARROW_W : 893);
  const box = (frame: typeof ASK) => ({ ...frame, ...(narrow ? NARROW_POPUP : null) });
  const left = (frame: typeof ASK) => MAIN_X + 1 + box(frame).x;
  const top = (frame: typeof ASK) => 53 + frame.y;
  const foot = (frame: typeof ASK) => top(frame) + frame.h - 24;
  /* On a phone the sidebar is out of sight, so the cursor stays where it is. */
  const next: Aim[] = narrow ? [] : [{ at: NEXT[screen], ...row((screen + 1) % 3), click: true }];
  if (screen === 0)
    return [
      { at: HOMEWORK.click, x: right - 48, y: CONTENT_Y + 149, click: true },
      { at: HOMEWORK.field, x: left(BUILDER) + (narrow ? 440 : 364), y: top(BUILDER) + 82 },
      { at: HOMEWORK.send, x: left(BUILDER) + box(BUILDER).w - 58, y: foot(BUILDER), click: true },
      ...next,
    ];
  if (screen === 1) return [{ at: CHECK.click, x: right - 60, y: CONTENT_Y + 15, click: true }, ...next];
  return [
    { at: RESULTS.click, x: right - 38, y: CONTENT_Y + 15, click: true },
    { at: RESULTS.field, x: left(ASK) + box(ASK).w - 70, y: top(ASK) + 82 },
    { at: RESULTS.click2, x: left(ASK) + box(ASK).w - 84, y: foot(ASK), click: true },
    ...next,
  ];
}

/** Where the cursor is, for the next screen to start from. */
export function cursorAt(screen: Screen, frame: number, origin: Point, narrow: boolean): Point {
  return pointAt(origin, planMoves(origin, targets(screen, narrow), FPS), frame);
}

export function SchoolsFilm({ screen, frame, origin, narrow, still }: { screen: Screen; frame: number; origin: Point; narrow: boolean; still: boolean }) {
  const aims = targets(screen, narrow);
  const at = pointAt(origin, planMoves(origin, aims, FPS), frame);
  const press = pressAt(frame, aims.filter((aim) => aim.click).map((aim) => aim.at), FPS);
  const lit = !narrow && !still && frame >= NEXT[screen] ? (screen + 1) % 3 : screen;
  const left = screen === 1 ? ROWS.filter((_, index) => frame < CHECK.first + index * CHECK.step).length : ROWS.length;
  return (
    <>
      <Shell
        sidebar={<Sidebar active={TITLES[lit]} left={left} />}
        railMore={[Users, CalendarDays, ChartNoAxesColumn]}
        person={<Initials name="AZ" size={24} />}
        title={TITLES[screen]}
        titleKey={TITLES[screen]}
        headerRight={<Account />}
      >
        {screen === 0 ? <Homework frame={frame} /> : screen === 1 ? <Checking frame={frame} /> : <Results frame={frame} />}
      </Shell>
      {/* The window is shown at 0.59, the homepage's at 0.83: this keeps the two cursors the same size. */}
      {still ? null : <Pointer x={at.x} y={at.y} press={press} size={26.7} />}
    </>
  );
}

/* The window ---------------------------------------------------------------- */

const CLASSES = [
  { name: "8a", students: 24, color: "#60a5fa" },
  { name: "8b", students: 22, color: "#4ade80" },
  { name: "7b", students: 26, color: "#fdba74" },
];

function Sidebar({ active, left }: { active: string; left: number }) {
  return (
    <>
      <div className="-mt-1 mb-2.5 flex h-10 items-center gap-2 px-1.5">
        <Crest />
        <span className="min-w-0 flex-1 leading-none">
          <span className="block text-[11.5px] font-semibold">SP nr 3</span>
          <span className="mt-1 block text-[10px] text-fog">Rok 2026/27</span>
        </span>
        <ChevronsUpDown className="size-[12px] text-fog" strokeWidth={1.75} />
      </div>
      <Rows
        active={active}
        items={[
          { label: TITLES[0], icon: PencilLine },
          { label: TITLES[1], icon: ClipboardCheck, badge: left || undefined },
          { label: TITLES[2], icon: ChartNoAxesColumn },
          { label: "Kalendarz", icon: CalendarDays },
        ]}
      />
      <NavHeading>Moje klasy</NavHeading>
      <ul className="space-y-[2px]">
        {CLASSES.map((group, index) => (
          <li key={group.name} className={cn("flex h-[26px] items-center gap-2 rounded-[7px] px-2 text-[12px] leading-none", index === 0 ? "font-medium text-charcoal" : "text-slate")}>
            <Square color={group.color} />
            {group.name}
            <span className="ml-auto text-[10px] font-normal tabular-nums text-silver">{group.students}</span>
          </li>
        ))}
      </ul>
      <NavHeading>Szkoła</NavHeading>
      <Rows
        active={active}
        items={[
          { label: "Uczniowie", icon: Users },
          { label: "Nauczyciele", icon: GraduationCap },
          { label: "Wiadomości", icon: MessageSquare },
          { label: "Arkusze CKE", icon: FileText },
        ]}
      />
    </>
  );
}

function Rows({ items, active }: { items: React.ComponentProps<typeof NavRow>["item"][]; active: string }) {
  return (
    <ul className="space-y-[2px]">
      {items.map((item) => (
        <NavRow key={item.label} item={item} on={item.label === active} />
      ))}
    </ul>
  );
}

/** The sample school's crest: an open book on a shield. */
function Crest() {
  return (
    <svg viewBox="0 0 28 32" className="h-[27px] w-auto shrink-0" aria-hidden>
      <path d="M14 1 26 4.500V16c0 7.400-5 12.400-12 15C7 28.400 2 23.400 2 16V4.500Z" fill="#1e3a8a" />
      <path d="M14 3.300 23.900 6.200V16c0 6.200-4 10.400-9.900 12.800C8.100 26.400 4.100 22.200 4.100 16V6.200Z" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="0.9" />
      <path d="M14 11.800c-1.900-1.300-4-1.700-6.200-1.600v8.200c2.200-.1 4.300.3 6.200 1.600 1.900-1.300 4-1.700 6.200-1.600v-8.200c-2.200-.1-4.300.3-6.200 1.600Zm0 0V20" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

function Account() {
  return (
    <div className="-mr-3 flex items-center gap-3.5 max-md:hidden">
      <Search className="size-[14px] text-slate" strokeWidth={1.75} />
      <span className="relative">
        <Bell className="size-[14px] text-slate" strokeWidth={1.75} />
        <span className="absolute -top-px right-0 size-1.5 rounded-full bg-electric-blue ring-[1.5px] ring-white" />
      </span>
      <span className="flex items-center gap-[7px] border-l border-ash pl-3.5 text-[11.5px] leading-none">
        <Initials name="AZ" size={22} />
        Anna Zawadzka
        <Caret />
      </span>
    </div>
  );
}

/* Small parts --------------------------------------------------------------- */

/** Korepetytor AI's face, looking straight ahead. Memoised: the film draws on every frame, the face only once. */
const AiFace = memo(function AiFace({ size }: { size: number }) {
  return <Face size={size} still />;
});

const PHOTOS = { Maja: "maja", Kacper: "kacper", Szymon: "szymon", Zuzanna: "zuzanna" } as const;

/** A student: their photo if the site has one, else the first letter. */
function Student({ name, size = 22 }: { name: string; size?: number }) {
  return name in PHOTOS ? <Learner who={PHOTOS[name as keyof typeof PHOTOS]} size={size} className="rounded-full object-[center_30%]" /> : <Initials name={name[0]} size={size} />;
}

function Initials({ name, size }: { name: string; size: number }) {
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-[#f0f0f0] text-[10px] font-semibold leading-none text-slate" style={{ width: size, height: size }}>
      {name}
    </span>
  );
}

function Square({ color }: { color: string }) {
  return <span className="size-2 shrink-0 rounded-[2.5px]" style={{ backgroundColor: color }} />;
}

function Caret() {
  return (
    <svg viewBox="0 0 10 10" className="size-[9px] text-fog" aria-hidden>
      <path d="M2.500 4 5 6.500 7.500 4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ClassChip() {
  return (
    <Chip caret>
      <Square color={CLASSES[0].color} />
      Klasa 8a
    </Chip>
  );
}

function Bar({ children, action }: { children: React.ReactNode; action: React.ReactNode }) {
  return (
    <div className={cn("flex items-center justify-between", WIDE)}>
      <div className="flex gap-2">{children}</div>
      <div className="flex gap-2">{action}</div>
    </div>
  );
}

/** A black button that turns into the system's switched-off one when its work is done. */
function DoneButton({ children, done, pressed, after }: { children: React.ReactNode; done: string; pressed: boolean; after: number }) {
  return (
    <span className="grid justify-items-end">
      <span className="[grid-area:1/1]" style={{ opacity: 1 - after }}>
        <PrimaryButton pressed={pressed}>{children}</PrimaryButton>
      </span>
      <span className="flex h-[28px] w-full items-center justify-center gap-1.5 rounded-[7px] border border-ash bg-[#f5f5f5] px-3 text-[11.5px] font-medium leading-none text-fog [grid-area:1/1]" style={{ opacity: after }}>
        <Check className="size-3" strokeWidth={2.2} />
        {done}
      </span>
    </span>
  );
}

function Track({ value, color = "#2563eb", grow = 1, className }: { value: number; color?: string; grow?: number; className?: string }) {
  return (
    <span className={cn("block h-1 overflow-hidden rounded-full bg-[#ededed]", className)}>
      <span className="block h-full rounded-full" style={{ width: `${value * grow}%`, backgroundColor: color }} />
    </span>
  );
}

/** The text as far as it is typed, and a caret that blinks at its end. */
function Prompt({ text, frame, from }: { text: string; frame: number; from: number }) {
  const typed = Math.floor(Math.max(0, Math.min(text.length, frame - from)));
  return (
    <div className="flex h-[38px] items-center gap-2 rounded-[8px] border border-charcoal/50 bg-white px-2.5 text-[12px]">
      <AiFace size={22} />
      <span className="flex items-center whitespace-pre">
        {text.slice(0, typed)}
        <span className={cn("ml-px h-[14px] w-px bg-charcoal", (typed === 0 || typed === text.length) && Math.floor(frame / 15) % 2 === 1 ? "opacity-0" : null)} />
      </span>
    </div>
  );
}

/** Part of a pop-up that arrives at `at`. */
const arrive = (frame: number, at: number) => {
  const t = ramp(frame, at, 11);
  return { opacity: t, transform: `translateY(${(1 - t) * 4}px)` };
};

function PopUp({ shown, frame, narrowClass, icon: Icon, from, title, foot, children }: { shown: number; frame: typeof ASK; narrowClass: string; icon: IconComponent; from: string; title: string; foot: React.ReactNode; children: React.ReactNode }) {
  if (shown <= 0) return null;
  return (
    <>
      <div className="absolute inset-0 bg-white/55" style={{ opacity: shown }} />
      <div className="absolute" style={{ top: frame.y, left: 0, opacity: shown, transform: `scale(${0.97 + shown * 0.03})`, transformOrigin: `${frame.x + frame.w / 2}px 50%` }}>
        <div className={cn("overflow-hidden rounded-[14px] border border-ash bg-white shadow-[0_12px_40px_rgba(0,0,0,0.12)]", narrowClass)} style={{ height: frame.h }}>
          <div className="flex h-[44px] items-center justify-between border-b border-ash px-[18px]">
            <div className="flex items-center gap-1.5 text-[12px] leading-none">
              <span className="flex items-center gap-1.5 text-fog">
                <Icon className="size-[13px]" strokeWidth={1.75} />
                {from}
              </span>
              <ChevronRight className="size-3 text-silver" strokeWidth={1.75} />
              <span className="font-medium">{title}</span>
            </div>
            <X className="size-[14px] text-fog" strokeWidth={1.75} />
          </div>
          <div style={{ height: frame.h - 46 - FOOT_H }}>{children}</div>
          <div className="flex items-center justify-end gap-2 border-t border-ash bg-canvas-muted px-[18px]" style={{ height: FOOT_H }}>
            {foot}
          </div>
        </div>
      </div>
    </>
  );
}

/* 1. Praca domowa ----------------------------------------------------------- */

type Work = { icon: IconComponent; topic: string; subject: string; date: string; tasks: number; handedIn: number; status: Status; label: string };

const SENT: Work = { icon: Sigma, topic: "Graniastosłupy", subject: "Matematyka", date: "do 13 stycznia", tasks: 10, handedIn: 0, status: "new", label: "Wysłana" };
const WORKS: Work[] = [
  { icon: Sigma, topic: "Potęgi i pierwiastki", subject: "Matematyka", date: "do 8 stycznia", tasks: 12, handedIn: 18, status: "pending", label: "Trwa" },
  { icon: BookOpen, topic: "Środki stylistyczne", subject: "Język polski", date: "22 grudnia", tasks: 8, handedIn: 24, status: "done", label: "Sprawdzona" },
  { icon: Sigma, topic: "Równania", subject: "Matematyka", date: "18 grudnia", tasks: 10, handedIn: 23, status: "done", label: "Sprawdzona" },
  { icon: Languages, topic: "Past Simple", subject: "Język angielski", date: "15 grudnia", tasks: 14, handedIn: 24, status: "done", label: "Sprawdzona" },
];

function Homework({ frame }: { frame: number }) {
  const sent = ramp(frame, HOMEWORK.close + 6, 14);
  const shown = ramp(frame, HOMEWORK.open, 10) * (1 - ramp(frame, HOMEWORK.close, 8));
  return (
    <Page>
      <div style={settle(frame)}>
        <Bar
          action={
            <PrimaryButton>
              <Plus className="size-3" strokeWidth={2.2} />
              Nowa praca
            </PrimaryButton>
          }
        >
          <ClassChip />
          <Chip icon={ListFilter} caret>
            Filtr
          </Chip>
          <span className="flex h-[28px] w-[200px] items-center gap-2 rounded-[7px] border border-ash px-2.5 text-[11.5px] text-silver max-md:hidden">
            <Search className="size-[12px]" strokeWidth={1.75} />
            Szukaj po temacie
          </span>
        </Bar>
        <ClassNumbers />
        <div className={cn("relative mt-3 h-[58px]", WIDE)}>
          <div className="absolute inset-0 flex items-center gap-3 rounded-[12px] border border-ash bg-white px-3.5" style={{ opacity: 1 - sent }}>
            <AiFace size={32} />
            <div className="min-w-0 flex-1 leading-none">
              <p className="text-[12px] font-semibold">Klasa 8a ma kłopot z graniastosłupami</p>
              <p className="mt-1.5 text-[11px] text-fog">41% poprawnych odpowiedzi w ostatnich 30 dniach</p>
            </div>
            <Chip pressed={frame >= HOMEWORK.click && frame < HOMEWORK.click + 6}>Ułóż pracę</Chip>
          </div>
          {/* The suggestion's place is taken by the homework it became. */}
          <div className="absolute inset-0 rounded-[12px]" style={{ opacity: sent, transform: `translateY(${(1 - sent) * -8}px)`, boxShadow: `0 0 0 3px rgba(37,99,235,${0.12 * sent * (1 - ramp(frame, HOMEWORK.close + 50, 40))})` }}>
            <WorkRow work={SENT} />
          </div>
        </div>
        {WORKS.map((work) => (
          <div key={work.topic} className={cn("mt-[10px]", WIDE)}>
            <WorkRow work={work} />
          </div>
        ))}
      </div>
      <PopUp
        shown={shown}
        frame={BUILDER}
        narrowClass="ml-[30px] w-[690px] max-md:ml-[22px] max-md:w-[536px]"
        icon={PencilLine}
        from="Praca domowa"
        title="Nowa praca"
        foot={
          <>
            <Chip>Anuluj</Chip>
            <PrimaryButton pressed={frame >= HOMEWORK.send && frame < HOMEWORK.send + 6}>Wyślij klasie</PrimaryButton>
          </>
        }
      >
        <Builder frame={frame} />
      </PopUp>
    </Page>
  );
}

function ClassNumbers() {
  return (
    <div className={cn("mt-4 grid h-[64px] grid-cols-[1.25fr_1.25fr_1fr_1fr] divide-x divide-ash rounded-[12px] border border-ash max-md:grid-cols-[1.3fr_1fr_1fr]", WIDE)}>
      <Figure icon={Users} label="Uczniowie" value="24">
        <span className="flex -space-x-1.5">
          {["Maja", "Kacper", "Zuzanna", "Szymon"].map((name) => (
            <span key={name} className="rounded-full border-[1.5px] border-white">
              <Student name={name} size={20} />
            </span>
          ))}
          <span className="z-10 grid h-[23px] place-items-center rounded-full border-[1.5px] border-white bg-[#f0f0f0] px-1.5 text-[9.5px] font-medium text-slate">+20</span>
        </span>
      </Figure>
      <Figure icon={CircleCheck} label="Oddane prace" value="18 z 24">
        <Track value={75} className="mb-2 w-[88px] max-md:hidden" />
      </Figure>
      <Figure icon={ClipboardCheck} label="Do sprawdzenia" value="8" className="max-md:hidden" />
      <Figure icon={Target} label="Średni wynik" value="68%">
        <span className="rounded-[5px] bg-[#f0fdf4] px-1.5 text-[10px] font-medium leading-[18px] text-[#15803d]">+6%</span>
      </Figure>
    </div>
  );
}

function Figure({ icon: Icon, label, value, className, children }: { icon: IconComponent; label: string; value: string; className?: string; children?: React.ReactNode }) {
  return (
    <div className={cn("flex items-end justify-between px-3.5 pb-3", className)}>
      <div className="leading-none">
        <p className="flex items-center gap-1.5 text-[11px] leading-none text-fog">
          <Icon className="size-[12px]" strokeWidth={1.75} />
          {label}
        </p>
        <p className="mt-[9px] text-[17px] font-medium leading-none tabular-nums">{value}</p>
      </div>
      {children}
    </div>
  );
}

/** The homepage film's row (PracticeLoop), with who handed the work in. */
function WorkRow({ work }: { work: Work }) {
  return (
    <div className="flex h-[58px] items-center gap-3 rounded-[12px] border border-ash bg-white px-3.5">
      <span className="grid size-[32px] shrink-0 place-items-center rounded-full border border-ash bg-gradient-to-b from-white to-paper-mist">
        <work.icon className="size-[14px]" strokeWidth={1.9} />
      </span>
      <div className="min-w-0 flex-1 leading-none">
        <div className="flex items-center gap-2">
          <span className="text-[12px] font-semibold">{work.topic}</span>
          <StatusPill status={work.status} label={work.label} />
        </div>
        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-fog">
          <CornerDownRight className="size-[11px] text-silver" strokeWidth={1.75} />
          {work.subject}
          <span className="mx-0.5 size-[3px] rounded-full bg-smoke" />
          <span className="text-silver">{work.date}</span>
        </div>
      </div>
      <div className="flex items-center gap-1.5">
        <Count icon={ListChecks}>{work.tasks} zadań</Count>
        <Count icon={Users}>{work.handedIn} z 24</Count>
        <Ellipsis className="ml-1 size-[14px] text-silver" strokeWidth={1.75} />
      </div>
    </div>
  );
}

function Count({ icon: Icon, children }: { icon: IconComponent; children: React.ReactNode }) {
  return (
    <span className="flex h-[24px] items-center gap-1.5 rounded-[6px] border border-ash px-2 text-[10.5px] tabular-nums text-slate">
      <Icon className="size-[11px]" strokeWidth={1.75} />
      {children}
    </span>
  );
}

const MIX = [
  { label: "Łatwe", tasks: 3, color: "#4ade80" },
  { label: "Średnie", tasks: 5, color: "#60a5fa" },
  { label: "Trudne", tasks: 2, color: "#fdba74" },
];

function Builder({ frame }: { frame: number }) {
  const step = (index: number) => arrive(frame, HOMEWORK.fill + index * 10);
  const preview = ramp(frame, HOMEWORK.fill + 30, 11);
  return (
    <div className="grid h-full grid-cols-[1fr_250px] max-md:grid-cols-1">
      <div className="p-[18px]">
        <Prompt text="Ułóż 10 zadań z graniastosłupów na środę." frame={frame} from={HOMEWORK.type} />
        <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-3.5">
          <Field label="Temat" className="col-span-2">
            <Value style={step(0)}>
              <Sigma className="size-[12px] text-slate" strokeWidth={1.75} />
              Graniastosłupy
            </Value>
          </Field>
          <Field label="Klasa">
            <Value style={step(1)}>
              <Square color={CLASSES[0].color} />
              8a, 24 uczniów
            </Value>
          </Field>
          <Field label="Termin">
            <Value style={step(1)}>
              <CalendarDays className="size-[12px] text-slate" strokeWidth={1.75} />
              środa, 13 stycznia
            </Value>
          </Field>
          <Field label="Zadania" side={<span style={step(2)}>10</span>} className="col-span-2">
            <div style={step(2)}>
              <div className="flex h-2 gap-0.5 overflow-hidden rounded-full">
                {MIX.map((part) => (
                  <span key={part.label} style={{ flex: part.tasks, backgroundColor: part.color }} />
                ))}
              </div>
              <div className="mt-2.5 flex gap-4 text-[11px] leading-none text-fog">
                {MIX.map((part) => (
                  <span key={part.label} className="flex items-center gap-1.5">
                    <Square color={part.color} />
                    {part.label}
                    <span className="font-medium text-charcoal">{part.tasks}</span>
                  </span>
                ))}
              </div>
            </div>
          </Field>
          <div className="col-span-2 flex items-center justify-between text-[11px] font-medium leading-none">
            AI sprawdza odpowiedzi
            <span className="flex h-4 w-7 items-center justify-end rounded-full bg-charcoal p-0.5">
              <span className="size-3 rounded-full bg-white" />
            </span>
          </div>
        </div>
      </div>
      <div className="border-l border-ash bg-canvas-muted px-4 py-[18px] max-md:hidden">
        <p className="text-[11px] font-medium leading-none">Podgląd zadania</p>
        <div className="relative mt-3 h-[246px] rounded-[10px] border border-ash bg-white p-3">
          <div className="absolute inset-3 space-y-2.5 pt-0.5" style={{ opacity: 1 - preview }}>
            {["40%", "100%", "85%", "60%"].map((width) => (
              <span key={width} className="block h-2 rounded bg-[#f0f0f0]" style={{ width }} />
            ))}
          </div>
          <div className="relative" style={{ opacity: preview }}>
            <p className="text-[10px] leading-none text-fog">Zadanie 1 · 1 pkt</p>
            <p className="mb-2.5 mt-2 text-[11.5px] leading-[1.45]">Graniastosłup prawidłowy czworokątny ma krawędź podstawy 4 cm i wysokość 10 cm. Oblicz jego objętość.</p>
            {["40 cm³", "80 cm³", "160 cm³", "320 cm³"].map((option, index) => (
              <p key={option} className="mt-1.5 flex h-[26px] items-center gap-2 rounded-[7px] border border-ash px-2 text-[11px] leading-none">
                <span className="text-[9.5px] text-fog">{"ABCD"[index]}</span>
                {option}
              </p>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, side, className, children }: { label: string; side?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <p className="mb-[7px] flex justify-between text-[11px] font-medium leading-none">
        {label}
        {side}
      </p>
      {children}
    </div>
  );
}

function Value({ style, children }: { style: React.CSSProperties; children: React.ReactNode }) {
  return (
    <div className="flex h-[32px] items-center rounded-[7px] border border-ash px-2.5 text-[12px] leading-none">
      <span className="flex items-center gap-2" style={style}>
        {children}
      </span>
    </div>
  );
}

/* 2. Sprawdzanie ------------------------------------------------------------ */

const ROWS = [
  ["Maja", "2 z 2", "Pełne rozwiązanie", "dziś, 9:12"],
  ["Kacper", "2 z 2", "Pełne rozwiązanie", "dziś, 8:47"],
  ["Zuzanna", "1 z 2", "Brakuje zapisu obliczeń", "dziś, 8:30"],
  ["Szymon", "1 z 2", "Brakuje zapisu obliczeń", "wczoraj, 19:05"],
  ["Oliwia", "2 z 2", "Pełne rozwiązanie", "wczoraj, 18:22"],
  ["Filip", "0 z 2", "Błędna metoda", "wczoraj, 17:40"],
  ["Hania", "2 z 2", "Pełne rozwiązanie", "wczoraj, 16:58"],
  ["Igor", "1 z 2", "Błąd rachunkowy", "wczoraj, 16:31"],
];
const COLUMNS = "grid grid-cols-[170px_90px_220px_170px_1fr] items-center px-4 text-[12px] leading-none text-slate max-md:grid-cols-[140px_80px_1fr_130px]";

function Checking({ frame }: { frame: number }) {
  return (
    <Page>
      <div style={settle(frame)}>
        <Bar
          action={
            <DoneButton done="Zatwierdzone" pressed={frame >= CHECK.click && frame < CHECK.click + 4} after={ramp(frame, CHECK.click + 3, 10)}>
              Zatwierdź 8 odpowiedzi
            </DoneButton>
          }
        >
          <ClassChip />
          <Chip icon={ListFilter} caret>
            Filtr
          </Chip>
          <Chip icon={FileText} caret>
            Zadanie 19, arkusz 2025
          </Chip>
        </Bar>
        <div className={cn("mt-4 divide-y divide-ash overflow-hidden rounded-[12px] border border-ash", WIDE)}>
          <div className={cn(COLUMNS, "h-9 bg-[#fafafa] font-medium")}>
            {["Uczeń", "Punkty", "Uwaga AI", "Status"].map((name) => (
              <span key={name}>{name}</span>
            ))}
            <span className="max-md:hidden">Oddano</span>
          </div>
          {ROWS.map(([name, points, note, time], index) => {
            const done = ramp(frame, CHECK.first + index * CHECK.step, 10);
            return (
              <div key={name} className={cn(COLUMNS, "h-10")}>
                <span className="flex items-center gap-2.5 font-medium text-charcoal">
                  <Student name={name} />
                  {name}
                </span>
                <span className="tabular-nums text-charcoal">{points}</span>
                <span>{note}</span>
                <span className="grid justify-items-start">
                  <StatusPill status="pending" label="Do zatwierdzenia" style={{ gridArea: "1 / 1", opacity: 1 - done }} />
                  <StatusPill status="done" label="Zatwierdzone" style={{ gridArea: "1 / 1", opacity: done }} />
                </span>
                <span className="max-md:hidden">{time}</span>
              </div>
            );
          })}
        </div>
      </div>
    </Page>
  );
}

/* 3. Wyniki klasy ----------------------------------------------------------- */

const SCORES: [string, number][] = [
  ["Lena", 96],
  ["Antoni", 92],
  ["Zofia", 88],
  ["Jan", 84],
  ["Hanna", 79],
  ["Franek", 74],
  ["Julia", 66],
  ["Marek", 58],
  ["Nina", 47],
  ["Leon", 38],
];

function Results({ frame }: { frame: number }) {
  const shown = ramp(frame, RESULTS.open, 10) * (1 - ramp(frame, RESULTS.close, 8));
  return (
    <Page>
      <div style={settle(frame)}>
        <Bar
          action={
            <>
              <Chip icon={Download} className="max-md:hidden">
                Pobierz
              </Chip>
              <Chip className="pl-1.5" pressed={frame >= RESULTS.click && frame < RESULTS.click + 6}>
                <AiFace size={18} />
                Zapytaj AI
              </Chip>
            </>
          }
        >
          <ClassChip />
          <Chip icon={ListFilter} caret>
            Filtr
          </Chip>
          <Chip icon={CalendarDays} caret>
            Ostatnie 30 dni
          </Chip>
        </Bar>
        <div className="mt-4 flex gap-4">
          <Average />
          <div className="w-[297px] shrink-0 space-y-4">
            <Box title="Najlepsze wyniki" className="h-[166px]">
              {[["Maja", "27 z 30"], ["Kacper", "25 z 30"], ["Zuzanna", "24 z 30"]].map(([name, points]) => (
                <Line key={name} value={points}>
                  <Student name={name} />
                  <span className="text-charcoal">{name}</span>
                </Line>
              ))}
            </Box>
            <Box title="Aktywność" className="h-[108px]">
              <Line value="18 z 24">Dziś</Line>
              <Line value="21 z 24">Wczoraj</Line>
            </Box>
          </div>
        </div>
        <div className="mt-4 grid w-[893px] grid-cols-3 gap-4">
          <Box title="Najmocniejsze tematy" className="h-[140px]">
            <Topic name="Procenty" value={94} color="#22c55e" />
            <Topic name="Potęgi" value={91} color="#22c55e" />
          </Box>
          <Box title="Do powtórzenia" className="h-[140px]">
            <Topic name="Graniastosłupy" value={41} color="#f97316" />
            <Topic name="Kąty" value={52} color="#f97316" />
          </Box>
          <Box title="Ostatnie arkusze" className="h-[140px]">
            <Line value="68%">Maj 2025</Line>
            <Line value="63%">Maj 2024</Line>
          </Box>
        </div>
      </div>
      <PopUp
        shown={shown}
        frame={ASK}
        narrowClass="ml-[62px] w-[620px] max-md:ml-[22px] max-md:w-[536px]"
        icon={ChartNoAxesColumn}
        from="Wyniki klasy"
        title="Zapytaj AI"
        foot={
          <>
            <Chip>Pokaż 26 uczniów</Chip>
            <DoneButton done="Powtórka gotowa" pressed={frame >= RESULTS.click2 && frame < RESULTS.click2 + 4} after={ramp(frame, RESULTS.click2 + 3, 10)}>
              Ułóż powtórkę z ułamków
            </DoneButton>
          </>
        }
      >
        <div className="p-[18px]">
          <Prompt text="Jakie wyniki ma 7b z ostatniej pracy domowej?" frame={frame} from={RESULTS.type} />
          <p className="mb-3.5 mt-4 whitespace-nowrap text-[13px] leading-[1.5] text-slate max-md:text-[12px]" style={arrive(frame, RESULTS.answer)}>
            <span className="font-medium text-charcoal">Klasa 7b ma średnio 64%.</span> Najtrudniejsze były ułamki, a pomocy potrzebują Nina i Leon.
          </p>
          <div className="grid grid-cols-2 divide-x divide-ash rounded-[10px] border border-ash">
            {[0, 5].map((from) => (
              <div key={from} className="divide-y divide-ash">
                {SCORES.slice(from, from + 5).map(([name, value], index) => {
                  const t = ramp(frame, RESULTS.scores + (from + index) * 2.5, 20);
                  return (
                    <div key={name} className="flex h-9 items-center gap-[9px] px-3 text-[12px] leading-none">
                      <span className="flex w-[82px] items-center gap-[9px]" style={{ opacity: t }}>
                        <Student name={name} size={20} />
                        {name}
                      </span>
                      <Track value={value} grow={t} color={value >= 75 ? "#22c55e" : value >= 50 ? "#60a5fa" : "#f97316"} className="flex-1" />
                      <span className="w-[30px] text-right tabular-nums text-slate" style={{ opacity: t }}>
                        {value}%
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </PopUp>
    </Page>
  );
}

function Average() {
  return (
    <div className="h-[290px] w-[580px] shrink-0 rounded-[12px] border border-ash p-[18px]">
      <div className="flex justify-between">
        <div>
          <p className="text-[13px] leading-none text-fog">Średni wynik klasy</p>
          <p className="mt-2 text-[24px] font-medium leading-none">68%</p>
        </div>
        <Chip>Pokaż wszystko</Chip>
      </div>
      <div className="mt-5 flex gap-3">
        <div className="flex h-[176px] flex-col justify-between text-right text-[10px] leading-none text-fog">
          {["100%", "75%", "50%", "25%", "0%"].map((tick) => (
            <span key={tick}>{tick}</span>
          ))}
        </div>
        <div className="relative h-[176px] flex-1">
          {[0, 25, 50, 75, 100].map((top) => (
            <div key={top} className="absolute inset-x-0 border-t border-dashed border-ash" style={{ top: `${top}%` }} />
          ))}
          <div className="absolute inset-x-0 top-[6px]">
            <AreaChart id="schools-hero" values={[...ROADMAP.curve]} width={492} height={164} color="#2563eb" draw={1} />
          </div>
        </div>
      </div>
    </div>
  );
}

function Box({ title, className, children }: { title: string; className: string; children: React.ReactNode }) {
  return (
    <div className={cn("rounded-[12px] border border-ash px-3.5 pt-3.5", className)}>
      <div className="flex h-[28px] items-center justify-between text-[13px] font-medium leading-none">
        {title}
        <Chip className="font-normal">Pokaż</Chip>
      </div>
      {children}
    </div>
  );
}

function Line({ value, children }: { value: string; children: React.ReactNode }) {
  return (
    <p className="mt-[13px] flex items-center gap-2.5 text-[12px] leading-none text-slate">
      {children}
      <span className="ml-auto tabular-nums text-steel">{value}</span>
    </p>
  );
}

function Topic({ name, value, color }: { name: string; value: number; color: string }) {
  return (
    <div className="mt-[13px] text-[12px] leading-none text-slate">
      <p className="flex justify-between">
        {name}
        <span className="tabular-nums text-steel">{value}%</span>
      </p>
      <Track value={value} color={color} className="mt-2" />
    </div>
  );
}
