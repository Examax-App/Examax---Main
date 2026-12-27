import { AbsoluteFill, interpolate, interpolateColors, useCurrentFrame } from "remotion";
import { CalendarClock, CalendarDays, Check, ChevronRight, Clock3, FileText, Flame, Gauge, LockOpen, Route, ScanSearch, Timer } from "lucide-react";
import { AreaChart, Chip, ClassicCursor, Page, Roll, Shell, StatusPill, navPoint, RAIL_W, SIDEBAR_W } from "@/components/hero-film/kit";
import { FrameBridge } from "@/components/hero-film/frame-bridge";
import { EASE, ramp } from "@/components/hero-film/motion";
import { Card, Headline, Words, bob } from "@/components/launch-film/parts";
import { DIAGNOSTIC, NAV, NAV_SKIM, ROADMAP, START } from "@/components/short-film/fixture";
import { BEATS, SCENES } from "@/components/short-film/timeline";
import { Meter, Note, Scene, arrive, glide } from "@/components/short-film/parts";
import { BigTile } from "@/components/short-film/scenes/Opening";
import { cn } from "@/lib/cn";

/*
 * 10–28 s. The platform itself. On the drop, the dashboard — the real
 * shell, its sidebar row for row — tilted and gliding past like dub's
 * realtime dashboard while the pointer skims every area. Then the first
 * thing a new learner does, the diagnostic quiz, and what it decides: the
 * roadmap, its weak sections moving to the front.
 */

/* ── The dashboard ───────────────────────────────────────────────────────── */

const WINDOW = { w: 1200, h: 800 };
const SKIM_FROM = 18;
const SKIM_EVERY = 7;

/** Where the pointer skims the sidebar, then crosses to the chart (window coordinates). */
function skimKeys() {
  const rows = NAV_SKIM.map((label, i) => ({ at: SKIM_FROM + i * SKIM_EVERY, ...navPoint(NAV, label) }));
  const last = rows[rows.length - 1];
  return [
    { at: SKIM_FROM - 10, x: 520, y: 520 },
    ...rows,
    { at: last.at + 24, x: 520, y: 250 },
    { at: last.at + 60, x: 560, y: 262 },
  ];
}

/** The Start page, as the dashboard draws it (components/dashboard/views/StartView.tsx), at the learner's figures. */
function StartPage({ frame }: { frame: number }) {
  const draw = ramp(frame, 36, 60);
  const cards = (i: number) => ({ opacity: ramp(frame, 6 + i * 4, 14), transform: `translateY(${(1 - ramp(frame, 6 + i * 4, 14)) * 10}px)` });
  return (
    <Page opacity={1}>
      <Chip icon={CalendarDays} caret>
        Ostatnie 30 dni
      </Chip>
      <div className="mt-[12px] grid grid-cols-[minmax(0,1fr)_300px] gap-[8px] rounded-[14px] bg-canvas-muted p-[8px]">
        <div className="rounded-[10px] border border-ash bg-white p-[18px]" style={cards(0)}>
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11.5px] text-fog">Gotowość do egzaminu ⌄</p>
              <Roll frame={frame} at={30} from={START.readiness.from} to={START.readiness.to} className="mt-1 text-[24px] font-medium leading-none" />
            </div>
            <Chip>Pokaż wszystko</Chip>
          </div>
          <div className="mt-[18px]">
            <AreaChart values={START.curve} width={490} height={170} color="#2563eb" draw={draw} id="short-start" />
          </div>
          <div className="mt-[6px] flex justify-between text-[10px] text-silver">
            <span>14 wrz</span>
            <span>13 paź</span>
          </div>
        </div>
        <div className="flex flex-col gap-[8px]">
          <div className="rounded-[10px] border border-ash bg-white p-[14px]" style={cards(1)}>
            <p className="text-[12.5px] font-medium">Na dziś</p>
            <ul className="mt-[8px] space-y-[10px]">
              {START.today.map((item) => (
                <li key={item.label} className="flex items-center gap-2 text-[11.5px]">
                  <Clock3 className="size-[13px] text-steel" strokeWidth={1.75} />
                  <span className="flex-1 truncate">{item.label}</span>
                  <span className="text-[10.5px] text-fog">{item.meta}</span>
                  <ChevronRight className="size-[11px] text-silver" />
                </li>
              ))}
            </ul>
          </div>
          <div className="flex-1 rounded-[10px] border border-ash bg-white p-[14px]" style={cards(2)}>
            <p className="text-[12.5px] font-medium">Skróty</p>
            <ul className="mt-[8px] space-y-[9px]">
              {[
                { icon: FileText, label: "Arkusze CKE", meta: "Matura 2025, 2024 i 2023" },
                { icon: Timer, label: "Próbna symulacja", meta: "Pełny arkusz, czas jak na egzaminie" },
                { icon: Route, label: "Roadmapa", meta: "Materiał ułożony do dnia egzaminu" },
              ].map((item) => (
                <li key={item.label} className="flex items-center gap-2.5">
                  <span className="grid size-[26px] place-items-center rounded-[7px] border border-ash">
                    <item.icon className="size-[13px] text-graphite" strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[11.5px] font-medium">{item.label}</span>
                    <span className="block truncate text-[10px] text-fog">{item.meta}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <div className="mt-[12px] grid grid-cols-3 gap-[12px]">
        <div className="rounded-[10px] border border-ash bg-white p-[14px]" style={cards(3)}>
          <p className="text-[12.5px] font-medium">Przedmioty</p>
          <ul className="mt-[10px] space-y-[12px]">
            {START.subjects.map((subject, i) => (
              <li key={subject.label} className="text-[11.5px]">
                <span className="flex justify-between">
                  {subject.label}
                  <span className="tabular-nums text-fog">{subject.value}%</span>
                </span>
                <span className="mt-[5px] block h-[4px] overflow-hidden rounded-full bg-paper-mist">
                  <span className="block h-full rounded-full bg-electric-blue" style={{ width: `${subject.value * ramp(frame, 40 + i * 5, 30)}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-[10px] border border-ash bg-white p-[14px]" style={cards(4)}>
          <p className="text-[12.5px] font-medium">Do powtórki</p>
          <ul className="mt-[10px] space-y-[11px]">
            {["Procenty", "Ciągi", "Prawdopodobieństwo"].map((topic) => (
              <li key={topic} className="flex items-center justify-between text-[11.5px]">
                {topic}
                <StatusPill status="pending" />
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-[10px] border border-ash bg-white p-[14px]" style={cards(5)}>
          <p className="text-[12.5px] font-medium">Ostatnie sesje</p>
          <ul className="mt-[10px] space-y-[11px]">
            {[
              { label: "Funkcja liniowa", score: "8/10" },
              { label: "Arkusz CKE 2024", score: "38/46" },
              { label: "Procenty", score: "11/12" },
            ].map((session) => (
              <li key={session.label} className="flex items-center justify-between text-[11.5px]">
                {session.label}
                <span className="tabular-nums text-fog">{session.score}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Page>
  );
}

/** A hover tint gliding down the sidebar with the pointer, row to row. */
function SkimTint({ frame }: { frame: number }) {
  const points = NAV_SKIM.map((label) => navPoint(NAV, label).y);
  const i = interpolate(frame, NAV_SKIM.map((_, k) => SKIM_FROM + k * SKIM_EVERY), points.map((_, k) => k), { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const lower = Math.floor(i);
  const y = points[lower] + (points[Math.min(points.length - 1, lower + 1)] - points[lower]) * (i - lower);
  const opacity =
    interpolate(frame, [SKIM_FROM - 4, SKIM_FROM], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) *
    interpolate(frame, [SKIM_FROM + NAV_SKIM.length * SKIM_EVERY, SKIM_FROM + NAV_SKIM.length * SKIM_EVERY + 8], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <span className="absolute z-10 h-[26px] rounded-[7px] bg-black/[0.06]" style={{ left: 1 + RAIL_W + 10, width: SIDEBAR_W - 20, top: y - 13, opacity }} />;
}

export function Dashboard() {
  const frame = useCurrentFrame();
  const { frames } = SCENES.dashboard;
  const enter = arrive(frame, 0, 18);
  const pan = interpolate(frame, [40, frames], [0, 1], { easing: EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const drift = glide(frame, frames);
  const [readinessAt, streakAt] = BEATS.dashboardStats;
  const readiness = arrive(frame, readinessAt, 15);
  const streak = arrive(frame, streakAt, 15);

  return (
    <Scene frames={frames}>
      <Headline top={210} className="text-[100px]">
        <Words text="Jeden panel," at={6} step={5} />
        <br />
        <Words text="cała nauka" at={16} step={5} from="#e5e5e5" to="#a3a3a3" />
      </Headline>

      <AbsoluteFill style={{ perspective: 2600 }}>
        <div
          className="absolute left-0 top-[560px] origin-top-left"
          style={{
            width: WINDOW.w,
            height: WINDOW.h,
            opacity: Math.min(1, enter * 1.4),
            transform: `translate(${interpolate(pan, [0, 1], [70, -700])}px, ${(1 - enter) * 300 + bob(frame, 4, 120)}px) rotateX(${14 - drift * 4 + (1 - enter) * 16}deg) rotateY(${-6 + drift * 8}deg) rotateZ(${-3 + drift * 2}deg) scale(1.5)`,
          }}
        >
          <div className="absolute inset-0 overflow-hidden rounded-[16px] shadow-[0_60px_120px_-50px_rgba(0,0,0,0.3),0_10px_30px_rgba(0,0,0,0.06)]">
            <FrameBridge>
              <Shell nav={NAV} active="Start" framed={false} title={<><Gauge className="size-[14px]" strokeWidth={1.75} />Start</>} titleKey="start">
                <StartPage frame={frame} />
              </Shell>
              <SkimTint frame={frame} />
              <ClassicCursor keys={skimKeys()} />
            </FrameBridge>
          </div>
        </div>
      </AbsoluteFill>

      {/* The two figures that matter, lifted off the page */}
      <Card
        className="absolute left-[60px] top-[1340px] w-[470px] px-9 py-7"
        style={{ opacity: Math.min(1, readiness * 1.6), transform: `translateY(${(1 - readiness) * 60 + bob(frame, 6, 100)}px) rotate(-3deg)` }}
      >
        <span className="flex items-center gap-3 text-[28px] text-fog">
          <span className="size-4 rounded-full bg-electric-blue" />
          Gotowość do egzaminu
        </span>
        <Roll frame={frame} at={readinessAt + 6} from={START.readiness.from} to={START.readiness.to} className="mt-3 font-satoshi text-[96px] font-medium leading-none" />
      </Card>
      <Card
        className="absolute right-[60px] top-[470px] flex items-center gap-5 px-8 py-6"
        style={{ opacity: Math.min(1, streak * 1.6), transform: `translateY(${(1 - streak) * 60 + bob(frame, 6, 110, 30)}px) rotate(4deg)` }}
      >
        <span className="grid size-[64px] place-items-center rounded-[18px] bg-soft-peach text-tangerine">
          <Flame className="size-9" strokeWidth={2} />
        </span>
        <span className="text-[32px] font-medium leading-tight">
          Seria nauki
          <span className="block text-[26px] font-normal text-fog">{START.streak} z rzędu</span>
        </span>
      </Card>
    </Scene>
  );
}

/* ── The diagnostic quiz ─────────────────────────────────────────────────── */

const QUIZ_FROM = 16;
const QUIZ_EVERY = 3.6;

export function Diagnostic() {
  const frame = useCurrentFrame();
  const card = arrive(frame, 6, 17);
  const answered = Math.max(0, Math.min(DIAGNOSTIC.questions, Math.floor((frame - QUIZ_FROM) / QUIZ_EVERY) + 1));
  const result = ramp(frame, BEATS.diagnosticDone, 18);
  const pill = arrive(frame, BEATS.diagnosticPill, 15);

  return (
    <Scene frames={SCENES.diagnostic.frames}>
      <Headline top={220} className="text-[88px]">
        <Words text="Zacznij od" at={2} step={5} />
        <br />
        <Words text="quizu diagnostycznego" at={12} step={5} from="#e5e5e5" to="#a3a3a3" />
      </Headline>

      <div className="absolute left-1/2 top-[520px]" style={{ perspective: 2400 }}>
        <Card
          className="w-[940px] overflow-hidden p-10"
          style={{ transform: `translateX(-50%) translateY(${(1 - card) * 260 + bob(frame, 5)}px) rotateX(${4 + (1 - card) * 20}deg)`, opacity: Math.min(1, card * 1.4) }}
        >
          <div className="flex items-center justify-between border-b border-ash pb-6">
            <span className="flex items-center gap-4 text-[34px] font-semibold">
              <span className="grid size-[60px] place-items-center rounded-[16px] bg-soft-blue text-electric-blue">
                <ScanSearch className="size-8" strokeWidth={2} />
              </span>
              Quiz diagnostyczny
            </span>
            <span className="rounded-[12px] bg-paper-mist px-4 py-2 text-[24px] text-fog">Matematyka · {DIAGNOSTIC.minutes} min</span>
          </div>

          <div className="mt-7 flex items-baseline justify-between text-[28px]">
            <span className="font-medium">
              Pytanie <span className="tabular-nums">{Math.max(1, answered)}</span> z {DIAGNOSTIC.questions}
            </span>
            <span className="text-fog">{answered >= DIAGNOSTIC.questions ? "Gotowe" : "Odpowiadasz…"}</span>
          </div>
          <Meter value={100} fill={answered / DIAGNOSTIC.questions} color="#2563eb" className="mt-4" />

          <div className="mt-7 grid grid-cols-10 gap-3">
            {DIAGNOSTIC.answers.map((right, i) => {
              const t = ramp(frame, QUIZ_FROM + i * QUIZ_EVERY, 6);
              return (
                <span
                  key={i}
                  className="grid aspect-square place-items-center rounded-[14px] border-2"
                  style={{
                    borderColor: interpolateColors(t, [0, 1], ["#e5e5e5", right ? "#16a34a" : "#f97316"]),
                    background: interpolateColors(t, [0, 1], ["#ffffff", right ? "#f0fdf4" : "#fff7ed"]),
                    transform: `scale(${1 + Math.sin(t * Math.PI) * 0.12})`,
                  }}
                >
                  {t > 0.4 ? (right ? <Check className="size-7 text-vivid-green" strokeWidth={3} /> : <span className="h-[4px] w-[18px] rounded-full bg-[#f97316]" />) : null}
                </span>
              );
            })}
          </div>

          {/* What it found: the weak sections first, then the strong ones */}
          <div style={{ opacity: result, transform: `translateY(${(1 - result) * 30}px)` }}>
            <div className="mt-9 flex items-baseline justify-between border-t border-ash pt-7">
              <span className="text-[30px] font-medium">Do nadrobienia</span>
              <span className="text-[26px] text-fog">
                Wynik <span className="font-semibold text-charcoal">{DIAGNOSTIC.score}</span>
              </span>
            </div>
            <ul className="mt-5 space-y-5">
              {DIAGNOSTIC.weak.map((row, i) => (
                <li key={row.label} className="grid grid-cols-[330px_1fr_80px] items-center gap-5 text-[28px]">
                  {row.label}
                  <Meter value={row.value} fill={ramp(frame, BEATS.diagnosticDone + 8 + i * 5, 26)} color="#f97316" />
                  <span className="text-right tabular-nums text-fog">{row.value}%</span>
                </li>
              ))}
            </ul>
            <p className="mt-8 text-[30px] font-medium">Mocne strony</p>
            <ul className="mt-5 space-y-5">
              {DIAGNOSTIC.strong.map((row, i) => (
                <li key={row.label} className="grid grid-cols-[330px_1fr_80px] items-center gap-5 text-[28px]">
                  {row.label}
                  <Meter value={row.value} fill={ramp(frame, BEATS.diagnosticDone + 22 + i * 5, 26)} color="#16a34a" />
                  <span className="text-right tabular-nums text-fog">{row.value}%</span>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>

      <Note
        icon={Route}
        tone="bg-soft-blue text-electric-blue"
        title="Trafią na początek"
        meta="Twojej roadmapy"
        t={pill}
        frame={frame}
        tilt={3}
        className="right-[50px] top-[1330px]"
      />
    </Scene>
  );
}

/* ── The roadmap ─────────────────────────────────────────────────────────── */

const ROW_PITCH = 124;

export function Roadmap() {
  const frame = useCurrentFrame();
  const card = arrive(frame, 6, 17);
  const reorder = ramp(frame, BEATS.roadmapReorder, 30);
  const [weekAt, openAt] = BEATS.roadmapCards;
  const drift = glide(frame, SCENES.roadmap.frames);

  return (
    <Scene frames={SCENES.roadmap.frames}>
      <Headline top={210} className="text-[96px]">
        <Words text="Plan ułożony" at={2} step={5} />
        <br />
        <Words text="do dnia egzaminu" at={12} step={5} from="#e5e5e5" to="#a3a3a3" />
      </Headline>

      <div className="absolute left-1/2 top-[500px]" style={{ perspective: 2400 }}>
        <Card
          className="w-[940px] overflow-hidden"
          style={{ transform: `translateX(-50%) translateY(${(1 - card) * 260 + bob(frame, 5)}px) rotateX(${3 + (1 - card) * 20}deg) rotateZ(${-1 + drift}deg)`, opacity: Math.min(1, card * 1.4) }}
        >
          <div className="flex gap-9 border-b border-ash px-10 pt-7 text-[28px]">
            {["Matematyka", "Polski", "Angielski"].map((tab, i) => (
              <span key={tab} className={cn("pb-5", i === 0 ? "border-b-[3px] border-charcoal font-medium text-charcoal" : "text-fog")}>
                {tab}
              </span>
            ))}
          </div>
          <div className="mx-10 mt-7 grid grid-cols-2 rounded-[18px] border border-ash">
            {ROADMAP.stats.map((stat, i) => (
              <div key={stat.label} className={cn("px-7 py-5", i > 0 && "border-l border-ash")}>
                <span className="block text-[23px] text-fog">{stat.label}</span>
                <span className="mt-1 block text-[38px] font-medium">{stat.value}</span>
              </div>
            ))}
          </div>

          <div className="relative mx-10 mb-9 mt-6" style={{ height: ROADMAP.sections.length * ROW_PITCH - 14 }}>
            {ROADMAP.sections.map((section, i) => {
              const place = i + (section.to - i) * reorder;
              const t = ramp(frame, 14 + i * 4, 16);
              const flag = section.weak ? ramp(frame, BEATS.roadmapReorder + 18, 12) : 0;
              return (
                <div
                  key={section.label}
                  className="absolute inset-x-0 flex h-[110px] items-center gap-5 rounded-[20px] border px-6"
                  style={{
                    top: place * ROW_PITCH,
                    opacity: t,
                    zIndex: section.weak ? 2 : 1,
                    borderColor: interpolateColors(flag, [0, 1], ["#e5e5e5", "#bfdbfe"]),
                    background: interpolateColors(flag, [0, 1], ["#ffffff", "#f5f9ff"]),
                    boxShadow: section.weak && reorder > 0 && reorder < 1 ? "0 20px 40px -20px rgba(37,99,235,0.45)" : "none",
                    transform: `scale(${section.weak ? 1 + Math.sin(reorder * Math.PI) * 0.03 : 1})`,
                  }}
                >
                  <span className="grid size-[44px] shrink-0 place-items-center rounded-full border border-ash text-[22px] tabular-nums text-fog">
                    {reorder > 0.5 ? section.to + 1 : i + 1}
                  </span>
                  <BigTile icon={section.icon} accent="blue" size={52} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[28px] font-semibold">{section.label}</span>
                    <span className="block text-[22px] text-fog">{section.topics}</span>
                  </span>
                  {section.weak ? (
                    <span className="mr-1 rounded-[10px] bg-[#fff7ed] px-3 py-1.5 text-[20px] font-medium text-[#c2410c]" style={{ opacity: flag }}>
                      Priorytet
                    </span>
                  ) : null}
                  <Meter value={section.value} fill={ramp(frame, 24 + i * 4, 30)} color="#2563eb" className="w-[130px]" />
                  <span className="w-[66px] text-right text-[24px] tabular-nums text-fog">{section.value}%</span>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <Note
        icon={CalendarClock}
        tone="bg-soft-blue text-electric-blue"
        title={ROADMAP.week.label}
        meta={ROADMAP.week.meta}
        t={arrive(frame, weekAt, 15)}
        frame={frame}
        tilt={-3}
        className="left-[40px] top-[1440px]"
      />
      <Note
        icon={LockOpen}
        tone="bg-soft-mint text-vivid-green"
        title="Każdy temat otwarty"
        meta="Uczysz się w swojej kolejności"
        t={arrive(frame, openAt, 15)}
        frame={frame}
        tilt={3}
        phase={40}
        className="right-[40px] top-[1600px]"
      />
    </Scene>
  );
}
