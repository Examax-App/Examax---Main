import { AbsoluteFill, useCurrentFrame } from "remotion";
import { BadgePercent, PencilLine, Route, Timer, Zap } from "lucide-react";
import { AccentTile, type Accent } from "@/components/ui/FeaturePill";
import { ramp } from "@/components/hero-film/motion";
import { Caret, Card, Headline, Words, bob, useArrival } from "@/components/launch-film/parts";
import { Lockup } from "@/components/launch-film/scenes/Opening";
import { BEATS, SCENES, TYPING, typed } from "@/components/short-film/timeline";
import { Scatter, Scene, arrive } from "@/components/short-film/parts";
import type { IconComponent } from "@/lib/icon";

/*
 * 0–10 s. dub opens on "Introducing" — its letters gathering out of the
 * frame — then the product's tile and wordmark, then "Turn your URLs" round
 * a link card, completed by a typed pill. Here: "Poznaj", the Examax
 * lockup, then "Cała nauka do egzaminu" completed by "w jednym miejscu",
 * with the five parts of the platform drifting in round it as dub's
 * integration tiles drift round its line.
 */

export function Intro() {
  const frame = useCurrentFrame();
  const away = ramp(frame, BEATS.introTile - 6, 14);
  const pop = useArrival(BEATS.introTile, 12);
  const slide = ramp(frame, BEATS.introSlide, 26);
  const reveal = ramp(frame, BEATS.introSlide + 6, 26);
  return (
    <Scene frames={SCENES.intro.frames}>
      <div
        className="absolute inset-x-0 top-[830px] text-center font-satoshi text-[150px] font-medium leading-none tracking-[-0.03em]"
        style={{ opacity: 1 - away, transform: `translateY(${-away * 80}px)`, filter: `blur(${away * 10}px)` }}
      >
        <Scatter text="Poznaj" at={BEATS.introWord} spread={[460, 700]} seed={3} />
      </div>
      <AbsoluteFill style={{ transform: `translateY(-40px) scale(${0.6 + pop * 0.4}) translateY(${bob(frame, 3)}px)`, opacity: Math.min(1, pop * 1.5) }}>
        <Lockup slide={slide} reveal={reveal} scale={1.12} />
      </AbsoluteFill>
      <div className="absolute inset-x-0 top-[1050px] text-center font-satoshi text-[54px] font-medium leading-[1.2] tracking-[-0.01em]">
        <Words text="Nauka do egzaminu" at={86} step={3} from="#e5e5e5" to="#737373" />
        <br />
        <Words text="ósmoklasisty i matury" at={95} step={3} from="#e5e5e5" to="#737373" />
      </div>
    </Scene>
  );
}

/** The five parts of the platform, in the order the film shows them, with their accents (PRODUCT.md). */
const AREAS: Array<{ label: string; icon: IconComponent; accent: Accent; x: number; y: number; tilt: number }> = [
  { label: "Trening", icon: PencilLine, accent: "green", x: 80, y: 1090, tilt: -5 },
  { label: "Roadmapa", icon: Route, accent: "blue", x: 560, y: 1060, tilt: 4 },
  { label: "Postępy", icon: BadgePercent, accent: "tangerine", x: 150, y: 1265, tilt: 3 },
  { label: "Symulacja", icon: Timer, accent: "lavender", x: 590, y: 1250, tilt: -4 },
  { label: "Korepetytor AI", icon: Zap, accent: "yellow", x: 300, y: 1440, tilt: -2 },
];

/** An accent chip at film size: the house tile, drawn at 26px and scaled whole. */
export function BigTile({ icon, accent, size = 58 }: { icon: IconComponent; accent: Accent; size?: number }) {
  return (
    <span className="grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <span style={{ transform: `scale(${size / 26})` }}>
        <AccentTile icon={icon} accent={accent} size="lg" />
      </span>
    </span>
  );
}

export function Hook() {
  const frame = useCurrentFrame();
  const lift = ramp(frame, BEATS.hookPill - 10, 20);
  const pill = useArrival(BEATS.hookPill, 15);
  const text = typed(TYPING.place, frame);
  return (
    <Scene frames={SCENES.hook.frames}>
      <div style={{ transform: `translateY(${-lift * 190}px)` }}>
        <Headline top={600} className="text-[124px]">
          <Words text="Cała nauka" at={2} step={5} />
          <br />
          <Words text="do egzaminu" at={14} step={5} />
        </Headline>
      </div>

      {/* The pill: dub's "into attribution engines", typed */}
      <div
        className="absolute left-1/2 top-[700px] flex h-[150px] items-center whitespace-nowrap rounded-[34px] border border-ash bg-canvas-muted px-14 font-satoshi text-[88px] font-medium tracking-[-0.02em] text-charcoal shadow-[inset_0_-3px_0_rgba(0,0,0,0.04),0_30px_60px_-30px_rgba(0,0,0,0.25)]"
        style={{ opacity: Math.min(1, pill * 1.5), transform: `translateX(-50%) scale(${0.85 + pill * 0.15})` }}
      >
        {text}
        <Caret className="text-electric-blue" />
      </div>

      {AREAS.map((area, i) => {
        const t = arrive(frame, BEATS.hookChips[i], 14);
        return (
          <Card
            key={area.label}
            className="absolute flex items-center gap-5 rounded-[26px] py-5 pl-5 pr-9 text-[38px] font-medium"
            style={{
              left: area.x,
              top: area.y,
              opacity: Math.min(1, t * 1.6),
              transform: `translateY(${(1 - t) * 70 + bob(frame, 7, 96, i * 23)}px) rotate(${area.tilt}deg) scale(${0.8 + t * 0.2})`,
            }}
          >
            <BigTile icon={area.icon} accent={area.accent} />
            {area.label}
          </Card>
        );
      })}
    </Scene>
  );
}
