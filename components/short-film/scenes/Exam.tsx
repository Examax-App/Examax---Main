import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { CircleCheck, FastForward, RefreshCcw, Send } from "lucide-react";
import { MaturaIcon } from "@/components/ui/MaturaIcon";
import { Roll } from "@/components/hero-film/kit";
import { ramp } from "@/components/hero-film/motion";
import { FinishedSheet } from "@/components/simulation/FinishedSheet";
import { SITTING } from "@/components/simulation/sitting";
import { Card, Headline, Pointer, Words, bob, pointerAt, useArrival } from "@/components/launch-film/parts";
import { ChartCard, ScoreCard } from "@/components/launch-film/pieces";
import { PROGRESS } from "@/components/short-film/fixture";
import { BEATS, SCENES } from "@/components/short-film/timeline";
import { Note, Scene, arrive, glide } from "@/components/short-film/parts";

/*
 * 52–66 s. The sitting and what it shows, as in the launch film: a full CKE
 * paper on the clock — the timer racing through the 141 minutes while
 * Zadanie 10 is written out on the squared sheet — handed in, and the
 * report rolling up to 42 / 50. Then the year's progress, climbing, over
 * the music's breakdown.
 */

const EXAM_SECONDS = SITTING.examMinutes * 60;
const USED_SECONDS = SITTING.minutes * 60;

function clock(seconds: number): string {
  const left = Math.max(0, Math.round(seconds));
  const h = Math.floor(left / 3600);
  const m = Math.floor((left % 3600) / 60);
  const s = left % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** The hand-in button's centre on screen, where the pointer clicks. */
const HAND_IN = { x: 540, y: 905 };

export function Simulation() {
  const frame = useCurrentFrame();
  const timer = useArrival(6);
  const sheet = useArrival(16);
  // The paper, fast-forwarded: 141 minutes between frames 24 and 140.
  const used = interpolate(frame, [24, 140], [0, USED_SECONDS], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const writing = interpolate(frame, [30, 140], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const handIn = ramp(frame, BEATS.simulationClick + 4, 16);
  const score = useArrival(BEATS.simulationScore, 15);
  const pointer = pointerAt(frame, [
    { at: 112, x: 900, y: 1560 },
    { at: BEATS.simulationClick - 4, ...HAND_IN },
    { at: BEATS.simulationClick, ...HAND_IN, click: true },
    { at: BEATS.simulationClick + 20, x: HAND_IN.x + 110, y: HAND_IN.y + 110 },
  ]);

  return (
    <Scene frames={SCENES.simulation.frames}>
      <Headline top={200} className="text-[90px]">
        <Words text="Symulacja egzaminu" at={2} step={5} />
        <br />
        <Words text="na prawdziwym czasie" at={12} step={5} from="#e5e5e5" to="#a3a3a3" />
      </Headline>

      <AbsoluteFill style={{ perspective: 2400, opacity: 1 - handIn, filter: `blur(${handIn * 10}px)` }}>
        {/* The clock */}
        <Card
          className="absolute left-[70px] top-[470px] w-[940px] p-10"
          style={{
            opacity: Math.min(1, timer * 1.4),
            transform: `translateY(${(1 - timer) * 220 + bob(frame, 5) - handIn * 80}px) rotateX(${(1 - timer) * 18}deg) rotateZ(-1deg)`,
          }}
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-4 text-[30px] font-medium">
              <MaturaIcon className="h-10 w-12" />
              {SITTING.exam} · {SITTING.subject}
            </span>
            <span className="rounded-[12px] bg-paper-mist px-4 py-2 font-mono text-[22px] text-fog">{SITTING.code}</span>
          </div>
          <div className="mt-6 flex items-end justify-between">
            <span className="font-mono text-[124px] font-medium leading-none tracking-[-0.04em] tabular-nums">{clock(EXAM_SECONDS - used)}</span>
            <span className="mb-3 flex items-center gap-2 text-[26px] text-fog">
              <FastForward className="size-7" strokeWidth={2} />
              do końca
            </span>
          </div>
          <div className="mt-7 h-[14px] overflow-hidden rounded-full bg-paper-mist">
            <div className="h-full rounded-full bg-lavender" style={{ width: `${(used / EXAM_SECONDS) * 100}%` }} />
          </div>
          <span
            className="mt-8 flex h-[90px] items-center justify-center gap-3 rounded-[20px] bg-charcoal text-[32px] font-medium text-white"
            style={{ transform: `scale(${pointer.pressed ? 1 - pointer.pressed * 0.04 : 1})` }}
          >
            <Send className="size-8" strokeWidth={2} />
            Oddaj arkusz
          </span>
        </Card>

        {/* The sheet, written out line by line */}
        <Card
          className="absolute left-[70px] top-[1010px] h-[560px] w-[940px] overflow-hidden"
          style={{
            opacity: Math.min(1, sheet * 1.4),
            transform: `translateY(${(1 - sheet) * 260 + bob(frame, 6, 100, 20) + handIn * 120}px) rotateX(${(1 - sheet) * 18}deg) rotateZ(1deg)`,
          }}
        >
          {/* The hero card's sheet at its own 320px width, scaled up whole */}
          <div className="absolute left-[6px] top-[6px] h-[300px] w-[320px] origin-top-left scale-[2.9]">
            <div className="absolute inset-0" style={{ clipPath: `inset(0 0 ${(1 - writing) * 82}% 0)` }}>
              <FinishedSheet />
            </div>
          </div>
        </Card>
      </AbsoluteFill>

      {/* The report */}
      <div className="absolute left-1/2 top-[620px] w-[1040px] -translate-x-1/2 scale-[0.92]" style={{ perspective: 2400 }}>
        <ScoreCard
          f={frame}
          at={BEATS.simulationScore + 8}
          style={{
            transform: `translateY(${(1 - score) * 220 + bob(frame, 4)}px) rotateX(${(1 - score) * 20}deg) scale(${0.9 + score * 0.1})`,
            opacity: Math.min(1, score * 1.4),
          }}
        />
      </div>
      <Note
        icon={RefreshCcw}
        tone="bg-soft-violet text-lavender"
        title="Stracone punkty"
        meta="wracają w powtórkach"
        t={arrive(frame, BEATS.simulationResult + 10, 15)}
        frame={frame}
        tilt={-3}
        className="left-[70px] top-[1180px]"
      />
      <Pointer {...pointer} />
    </Scene>
  );
}

export function Progress() {
  const frame = useCurrentFrame();
  const { frames } = SCENES.progress;
  const card = useArrival(8);
  const drift = glide(frame, frames);
  const mastered = arrive(frame, 56, 15);
  return (
    <Scene frames={frames}>
      <Headline top={220} className="text-[96px]">
        <Words text="Widzisz, jak rośnie" at={2} step={5} />
        <br />
        <Words text="Twój wynik" at={16} step={5} from="#e5e5e5" to="#2563eb" />
      </Headline>
      <div className="absolute left-1/2 top-[560px]" style={{ perspective: 2200 }}>
        <div className="origin-top" style={{ transform: "translateX(-50%) scale(0.8)" }}>
          <ChartCard
            f={frame}
            at={10}
            tipAt={BEATS.progressTip}
            style={{
              transform: `translateX(${interpolate(drift, [0, 1], [50, -30])}px) translateY(${(1 - card) * 280}px) rotateX(${16 - drift * 8 + (1 - card) * 14}deg) rotateZ(${-3 + drift * 2}deg) scale(${0.96 + drift * 0.06})`,
              opacity: Math.min(1, card * 1.4),
            }}
          />
        </div>
      </div>
      <Card
        className="absolute left-[80px] top-[1200px] w-[480px] px-9 py-7"
        style={{ opacity: Math.min(1, mastered * 1.6), transform: `translateY(${(1 - mastered) * 60 + bob(frame, 6, 100)}px) rotate(-3deg)` }}
      >
        <span className="flex items-center gap-3 text-[28px] text-fog">
          <CircleCheck className="size-7 text-vivid-green" strokeWidth={2} />
          Opanowane tematy
        </span>
        <Roll frame={frame} at={64} from={PROGRESS.mastered.from} to={PROGRESS.mastered.to} className="mt-3 font-satoshi text-[96px] font-medium leading-none" />
      </Card>
      <Card
        className="absolute right-[80px] top-[1290px] flex items-center gap-5 px-8 py-6"
        style={{
          opacity: Math.min(1, ramp(frame, 80, 16) * 1.4),
          transform: `translateY(${(1 - ramp(frame, 80, 16)) * 50 + bob(frame, 6, 110, 30)}px) rotate(3deg)`,
        }}
      >
        <span className="grid size-[64px] place-items-center rounded-[18px] bg-soft-peach text-tangerine">
          <PROGRESS.icon className="size-9" strokeWidth={2} />
        </span>
        <span className="text-[32px] font-medium leading-tight">
          Postępy
          <span className="block text-[26px] font-normal text-fog">w każdym temacie</span>
        </span>
      </Card>
    </Scene>
  );
}
