import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { BotAvatar } from "bot-avatars";
import { BookMarked, Check, Clock, Gift, Languages, PencilLine, Sigma, X } from "lucide-react";
import { CkeIcon } from "@/components/ui/CkeIcon";
import { E8Icon } from "@/components/ui/E8Icon";
import { MaturaIcon } from "@/components/ui/MaturaIcon";
import { EASE, ramp } from "@/components/hero-film/motion";
import { Caret, Card, Headline, Pointer, Words, bob, pointerAt, useArrival } from "@/components/launch-film/parts";
import { ChartCard, ScoreCard, TaskCard } from "@/components/launch-film/pieces";
import { Lockup } from "@/components/launch-film/scenes/Opening";
import { AGENT } from "@/components/short-film/fixture";
import { BEATS, SCENES, TYPING, typed } from "@/components/short-film/timeline";
import { Ghost, Scene, Sweep, arrive } from "@/components/short-film/parts";
import { BigTile } from "@/components/short-film/scenes/Opening";
import { cn } from "@/lib/cn";

/*
 * 66–90 s. Why it's worth it, who it's for, and when. Examax against
 * tutoring (the landing's #value section: an hour on someone's timetable
 * against every day, and "nawet 4× taniej", the user's figure), the exams
 * and subjects round their official marks, then the launch: registration
 * is open before the premiere (the "Rejestracja otwarta" post), and dub's
 * closing collage round the lockup with the address typed out.
 */

/* ── Value ───────────────────────────────────────────────────────────────── */

/** How many times cheaper than tutoring — the landing's TIMES_CHEAPER (components/sections/TutoringCompare.tsx). */
const TIMES_CHEAPER = 4;

/** The slot reel of the landing's SpinNumber, on the film's clock: 0–9 running past, then the figure. */
function Spin({ frame, at, value }: { frame: number; at: number; value: number }) {
  const steps = 10 + value;
  const t = interpolate(frame, [at, at + 22], [0, 1], { easing: EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <span className="relative inline-block overflow-hidden align-bottom" style={{ height: "1.1em", lineHeight: "1.1em" }}>
      <span className="block" style={{ transform: `translateY(${-t * steps * 1.1}em)` }}>
        {Array.from({ length: steps + 1 }, (_, i) => (
          <span key={i} className="block text-center">
            {i % 10}
          </span>
        ))}
      </span>
    </span>
  );
}

const TUTORING = ["Godzina w tygodniu, w ustalonym terminie", "Płacisz za każdą lekcję"];
const EXAMAX = ["Każdego dnia, o każdej porze", "Wyjaśnienie w kilka sekund", "Stała miesięczna cena"];

export function Value() {
  const frame = useCurrentFrame();
  const [aAt, bAt] = BEATS.valueCards;
  const a = arrive(frame, aAt, 16);
  const b = arrive(frame, bAt, 15);
  const punch = arrive(frame, BEATS.valueSpin - 4, 14);
  return (
    <Scene frames={SCENES.value.frames}>
      <Headline top={200} className="text-[96px]">
        <Words text="Korepetycje" at={2} step={5} />
        <br />
        <Words text="czy Examax?" at={10} step={5} from="#e5e5e5" to="#a3a3a3" />
      </Headline>

      {/* Tutoring, behind and veiled */}
      <Card
        className="absolute left-[80px] top-[500px] w-[900px] p-9"
        style={{ opacity: Math.min(1, a * 1.5), transform: `translateY(${(1 - a) * 120 + bob(frame, 5, 110)}px) skewY(-4deg) rotate(-2deg)` }}
      >
        <span className="flex items-center gap-4 text-[36px] font-medium">
          <BigTile icon={Clock} accent="tangerine" size={56} />
          Korepetycje
        </span>
        <ul className="mt-6 space-y-4">
          {TUTORING.map((line) => (
            <li key={line} className="flex items-center gap-4 text-[30px] text-fog">
              <X className="size-7 shrink-0 text-silver" strokeWidth={2.5} />
              {line}
            </li>
          ))}
        </ul>
        <span className="absolute inset-0 rounded-[24px] bg-white" style={{ opacity: b * 0.45 }} />
      </Card>

      {/* Examax, in front */}
      <Card
        className="absolute left-[100px] top-[800px] w-[900px] p-9 ring-4 ring-soft-blue"
        style={{ opacity: Math.min(1, b * 1.5), transform: `translateY(${(1 - b) * 140 + bob(frame, 6, 100, 30)}px) skewY(-4deg) rotate(-2deg)` }}
      >
        <span className="flex items-center gap-4 text-[36px] font-medium">
          <BigTile icon={PencilLine} accent="blue" size={56} />
          Examax
        </span>
        <ul className="mt-6 space-y-4">
          {EXAMAX.map((line, i) => {
            const tick = ramp(frame, BEATS.valueTicks[i], 10);
            return (
              <li key={line} className="flex items-center gap-4 text-[30px] text-charcoal">
                <span className="grid size-[40px] shrink-0 place-items-center rounded-full bg-soft-mint" style={{ transform: `scale(${0.4 + tick * 0.6})`, opacity: tick }}>
                  <Check className="size-6 text-vivid-green" strokeWidth={3} />
                </span>
                {line}
              </li>
            );
          })}
        </ul>
      </Card>

      {/* The punchline */}
      <div
        className="absolute inset-x-0 top-[1230px] text-center font-satoshi font-medium tracking-[-0.02em]"
        style={{ opacity: Math.min(1, punch * 1.5), transform: `translateY(${(1 - punch) * 60}px) scale(${0.9 + punch * 0.1})` }}
      >
        <span className="text-[120px] leading-none">
          Nawet{" "}
          <span className="text-vivid-green">
            <Spin frame={frame} at={BEATS.valueSpin} value={TIMES_CHEAPER} />×
          </span>{" "}
          taniej
        </span>
        <span className="mt-4 block text-[54px] text-fog">niż korepetycje</span>
      </div>
    </Scene>
  );
}

/* ── Exams ───────────────────────────────────────────────────────────────── */

const MARKS = [
  { mark: <E8Icon className="h-[84px] w-[116px]" />, label: "Ósmoklasista", x: 70, y: 250, tilt: -6 },
  { mark: <MaturaIcon className="h-[84px] w-[116px]" />, label: "Matura podstawowa", x: 560, y: 290, tilt: 5 },
  { mark: <CkeIcon className="h-[84px] w-auto" />, label: "Arkusze CKE", x: 100, y: 1250, tilt: 4 },
  { mark: <MaturaIcon className="h-[84px] w-[116px]" />, label: "Matura rozszerzona", x: 540, y: 1290, tilt: -4 },
];

const SUBJECTS = [
  { icon: Sigma, accent: "blue" as const, label: "Matematyka" },
  { icon: BookMarked, accent: "green" as const, label: "Język polski" },
  { icon: Languages, accent: "lavender" as const, label: "Język angielski" },
];

export function Exams() {
  const frame = useCurrentFrame();
  const subjects = ramp(frame, 36, 16);
  // Into the launch: everything rushes towards the viewer.
  const rush = interpolate(frame, [SCENES.exams.frames - 24, SCENES.exams.frames], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: EASE });
  return (
    <Scene frames={SCENES.exams.frames}>
      <AbsoluteFill style={{ transform: `scale(${1 + rush * 0.14})` }}>
        <div className="absolute inset-x-0 top-[610px] text-center font-satoshi text-[118px] font-medium leading-[1.05] tracking-[-0.02em]">
          <Words text="Egzamin" at={2} step={5} />
          <br />
          <Words text="ósmoklasisty" at={9} step={5} />
          <br />
          <Words text="i matura" at={16} step={5} from="#e5e5e5" to="#a3a3a3" />
        </div>
        {MARKS.map((item, i) => {
          const t = ramp(frame, BEATS.examsMarks[i], 16);
          return (
            <Card
              key={item.label}
              className="absolute flex w-[420px] flex-col items-center gap-4 px-8 py-8"
              style={{
                left: item.x,
                top: item.y,
                opacity: t,
                transform: `translateY(${(1 - t) * 70 + bob(frame, 8, 90, i * 25)}px) rotate(${item.tilt}deg) scale(${0.85 + t * 0.15})`,
              }}
            >
              {item.mark}
              <span className="text-[30px] font-medium">{item.label}</span>
            </Card>
          );
        })}
        <div className="absolute inset-x-0 top-[1020px] flex justify-center gap-4" style={{ opacity: subjects, transform: `translateY(${(1 - subjects) * 30}px)` }}>
          {SUBJECTS.map((subject) => (
            <span key={subject.label} className="flex items-center gap-3 rounded-full border border-ash bg-white py-3 pl-3 pr-6 text-[28px] font-medium shadow-[0_14px_30px_-16px_rgba(0,0,0,0.25)]">
              <BigTile icon={subject.icon} accent={subject.accent} size={44} />
              {subject.label}
            </span>
          ))}
        </div>
      </AbsoluteFill>
    </Scene>
  );
}

/* ── The launch ──────────────────────────────────────────────────────────── */

const PERKS = ["Miejsce zarezerwowane przed premierą", "Bonusy na start dla pierwszych osób", "Plan Free za 0 zł"];

/** The sign-up button's centre on screen. */
const RESERVE = { x: 540, y: 1162 };

export function Launch() {
  const frame = useCurrentFrame();
  const lift = ramp(frame, BEATS.launchCard - 12, 22);
  const card = arrive(frame, BEATS.launchCard, 16);
  const done = ramp(frame, BEATS.launchClick + 2, 10);
  const pressed = frame >= BEATS.launchClick && frame < BEATS.launchClick + 7;
  const pointer = pointerAt(frame, [
    { at: BEATS.launchTicks[1], x: 900, y: 1560 },
    { at: BEATS.launchClick, ...RESERVE, click: true },
    { at: BEATS.launchClick + 20, x: RESERVE.x + 120, y: RESERVE.y + 110 },
  ]);
  return (
    <Scene frames={SCENES.launch.frames}>
      <div className="absolute inset-x-0 text-center font-satoshi font-medium leading-[1.02] tracking-[-0.03em]" style={{ top: 640 - lift * 400 }}>
        <span className="block text-[150px]">
          <Ghost text="Startujemy" at={4} />
        </span>
        <span className="block text-[110px]">
          <Words text="już wkrótce" at={18} step={5} from="#e5e5e5" to="#a3a3a3" />
        </span>
      </div>

      <div className="absolute left-1/2 top-[680px]" style={{ perspective: 2400 }}>
        <Card
          className="w-[900px] p-10"
          style={{ opacity: Math.min(1, card * 1.4), transform: `translateX(-50%) translateY(${(1 - card) * 240 + bob(frame, 5)}px) rotateX(${3 + (1 - card) * 18}deg)` }}
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-4 text-[36px] font-semibold">
              <BigTile icon={Gift} accent="green" size={60} />
              Wczesny dostęp
            </span>
            <span className="flex items-center gap-2.5 rounded-full bg-soft-mint px-5 py-2 text-[24px] font-medium text-[#15803d]">
              <span className="size-3 rounded-full bg-vivid-green" />
              Rejestracja otwarta
            </span>
          </div>
          <ul className="mt-8 space-y-0">
            {PERKS.map((perk, i) => {
              const tick = ramp(frame, BEATS.launchTicks[i], 10);
              return (
                <li key={perk} className={cn("flex h-[80px] items-center gap-4 text-[30px]", i > 0 && "border-t border-ash")}>
                  <span className="grid size-[40px] shrink-0 place-items-center rounded-full bg-soft-mint" style={{ transform: `scale(${0.4 + tick * 0.6})`, opacity: 0.25 + tick * 0.75 }}>
                    <Check className="size-6 text-vivid-green" strokeWidth={3} />
                  </span>
                  {perk}
                </li>
              );
            })}
          </ul>
          <span
            className="relative mt-7 flex h-[96px] items-center justify-center overflow-hidden rounded-[22px] text-[34px] font-medium text-white"
            style={{ background: done > 0.5 ? "#16a34a" : "#171717", transform: `scale(${pressed ? 0.96 : 1})` }}
          >
            <span className="absolute" style={{ opacity: 1 - done }}>
              Zarezerwuj miejsce
            </span>
            <span className="absolute flex items-center gap-3" style={{ opacity: done, transform: `scale(${0.85 + done * 0.15})` }}>
              <Check className="size-8" strokeWidth={3} />
              Do zobaczenia na starcie
            </span>
            <Sweep at={BEATS.launchClick - 28} color="rgba(255,255,255,0.25)" />
          </span>
        </Card>
      </div>
      <Pointer {...pointer} />
    </Scene>
  );
}

/* ── Outro ───────────────────────────────────────────────────────────────── */

/** A finished piece, sliding in from a corner. */
function Corner({ at, from, style, children }: { at: number; from: [number, number]; style: React.CSSProperties; children: React.ReactNode }) {
  const t = useArrival(at, 18);
  return (
    <div className="absolute" style={{ ...style, opacity: Math.min(1, t * 1.6), translate: `${(1 - t) * from[0]}px ${(1 - t) * from[1]}px` }}>
      {children}
    </div>
  );
}

export function Outro() {
  const frame = useCurrentFrame();
  const lock = useArrival(2, 14);
  const url = typed(TYPING.url, frame);
  const [a, b, c, d] = BEATS.outroCards;
  // The camera keeps drifting in, so the last frame is never a freeze.
  const push = interpolate(frame, [0, SCENES.outro.frames], [1, 1.05]);
  return (
    <AbsoluteFill style={{ transform: `scale(${push})` }}>
      <Corner at={a} from={[-300, -240]} style={{ left: -110, top: 250, transform: "rotate(-9deg) scale(0.6)", transformOrigin: "top left" }}>
        <TaskCard f={999} pickAt={0} correctAt={0} />
      </Corner>
      <Corner at={b} from={[300, -240]} style={{ right: -190, top: 330, transform: "rotate(8deg) scale(0.5)", transformOrigin: "top right" }}>
        <ChartCard f={999} tipAt={0} />
      </Corner>
      <Corner at={c} from={[-300, 260]} style={{ left: -100, bottom: 400, transform: "rotate(7deg) scale(0.56)", transformOrigin: "bottom left" }}>
        <ScoreCard f={999} />
      </Corner>
      <Corner at={d} from={[300, 260]} style={{ right: 60, bottom: 580, transform: "rotate(-6deg)", transformOrigin: "bottom right" }}>
        <Card className="flex items-center gap-5 px-8 py-6">
          <BotAvatar type={AGENT.face} color={AGENT.color} size={72} interactive={false} turn={0} paused aria-hidden />
          <span className="text-[30px] font-medium leading-tight">
            {AGENT.name}
            <span className="flex items-center gap-2 text-[24px] font-normal text-vivid-green">
              <Check className="size-6" strokeWidth={3} />
              Dodano do roadmapy
            </span>
          </span>
        </Card>
      </Corner>

      {/* A clearing in the middle for the name */}
      <AbsoluteFill className="bg-[radial-gradient(ellipse_60%_26%_at_50%_50%,white_55%,transparent)]" />

      <AbsoluteFill style={{ transform: `translateY(-60px) scale(${0.8 + lock * 0.2})`, opacity: Math.min(1, lock * 1.5) }}>
        <Lockup scale={0.95} />
      </AbsoluteFill>
      <div className="absolute inset-x-0 top-[1000px] text-center font-satoshi text-[56px] font-medium tracking-[-0.01em]">
        <Words text="Zarejestruj się już dziś" at={24} step={4} from="#e5e5e5" to="#525252" />
      </div>
      <div className="absolute inset-x-0 top-[1090px] flex justify-center font-inter text-[48px] font-medium text-charcoal" style={{ opacity: ramp(frame, TYPING.url.at - 6, 8) }}>
        <span className="text-silver">↳&nbsp;</span>
        {url}
        <Caret />
      </div>
    </AbsoluteFill>
  );
}
