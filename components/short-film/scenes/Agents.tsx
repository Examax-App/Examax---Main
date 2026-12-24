import { memo } from "react";
import { interpolateColors, useCurrentFrame } from "remotion";
import { BotAvatar, type BotAvatarType } from "bot-avatars";
import { ArrowUp, BookOpenCheck, CalendarClock, Check, FileCheck2, RefreshCcw, Route, ScanSearch, Search } from "lucide-react";
import { ramp } from "@/components/hero-film/motion";
import { Caret, Card, Headline, Pointer, Words, bob, pointerAt } from "@/components/launch-film/parts";
import { AGENT } from "@/components/short-film/fixture";
import { BEATS, SCENES, TYPING, typed, typedEnd } from "@/components/short-film/timeline";
import { Scene, Sweep, arrive } from "@/components/short-film/parts";
import { Bubble } from "@/components/short-film/scenes/Learning";
import { cn } from "@/lib/cn";
import type { IconComponent } from "@/lib/icon";

/*
 * 42–52 s. The agents. First /agents' builder (components/agents/
 * TeamSection.tsx, AgentFilm.tsx): a face, a name, what it is for, two more
 * permissions, "Utwórz agenta". Then the agent at work: the learner asks for
 * a plan before the mock exam, the agent proposes a routine and a change to
 * the roadmap — and nothing moves until the learner approves it, as
 * PRODUCT.md requires ("changes need consent").
 */

/** The builder's faces and permissions — the same as /agents' own builder. */
const FACES: Array<{ type: BotAvatarType; color?: string }> = [
  { type: "blob" },
  { type: "flower", color: AGENT.color },
  { type: "ghost" },
  { type: "drop" },
  { type: "alien" },
  { type: "mech" },
  { type: "cloud" },
  { type: "pill" },
  { type: "hexagon" },
  { type: "pebble", color: "#f59e0b" },
];

const PERMISSIONS: Array<{ label: string; icon: IconComponent; on: number }> = [
  { label: "Tłumaczy krok po kroku", icon: BookOpenCheck, on: 0 },
  { label: "Sprawdza rozwiązania", icon: ScanSearch, on: 0 },
  { label: "Układa sprawdziany", icon: FileCheck2, on: Infinity },
  { label: "Dobiera zadania CKE", icon: Search, on: BEATS.agentToggles[0] },
  { label: "Zmienia roadmapę", icon: CalendarClock, on: BEATS.agentToggles[1] },
  { label: "Pilnuje powtórek", icon: RefreshCcw, on: 0 },
];

/* Geometry, in composition pixels: the card's corner and its rows. */
const CARD = { x: 60, y: 430, w: 960, h: 1112, pad: 40 };
const TILES = { y: 76, size: 76, pitch: 88 };
const NAME = { y: 218, h: 78 };
const BRIEF = { y: 362, h: 116 };
const LIST = { y: 548, row: 70 };
const CREATE = { y: 996, h: 76, w: 300 };
const PART_B = 166;

const screen = (x: number, y: number) => ({ x: CARD.x + x, y: CARD.y + y });
const toggleAt = (row: number) => screen(CARD.w - CARD.pad - 36, LIST.y + row * LIST.row + LIST.row / 2);

/** A face drawn once and held: the films' faces never need to blink at this size. */
const Face = memo(function Face({ type, color, size }: { type: BotAvatarType; color?: string; size: number }) {
  return <BotAvatar type={type} color={color} size={size} interactive={false} turn={0} paused aria-hidden />;
});

function Switch({ on }: { on: number }) {
  return (
    <span className="relative block h-[40px] w-[72px] shrink-0 rounded-full" style={{ background: interpolateColors(on, [0, 1], ["#d4d4d4", "#2563eb"]) }}>
      <span className="absolute top-[5px] size-[30px] rounded-full bg-white shadow-sm" style={{ left: 5 + on * 32 }} />
    </span>
  );
}

function Label({ y, children }: { y: number; children: React.ReactNode }) {
  return (
    <span className="absolute text-[24px] font-medium text-steel" style={{ left: CARD.pad, top: y - 40 }}>
      {children}
    </span>
  );
}

function Builder({ frame }: { frame: number }) {
  const picked = frame >= BEATS.agentFace ? 1 : 0;
  const hop = ramp(frame, BEATS.agentFace, 14);
  const name = typed(TYPING.agentName, frame);
  const brief = typed(TYPING.agentBrief, frame);
  const pressed = frame >= BEATS.agentCreate && frame < BEATS.agentCreate + 8;
  const nameFocused = frame >= TYPING.agentName.at - 4 && frame < TYPING.agentBrief.at;
  const briefFocused = frame >= TYPING.agentBrief.at && frame < BEATS.agentCreate;
  const field = "absolute flex rounded-[18px] border-2 bg-white px-6 text-[30px]";
  return (
    <>
      <Label y={TILES.y}>Twarz</Label>
      {FACES.map((face, i) => {
        const on = i === picked;
        return (
          <span
            key={face.type}
            className={cn("absolute grid place-items-center rounded-[20px] border-2", on ? "border-charcoal bg-white" : "border-transparent bg-paper-mist")}
            style={{
              left: CARD.pad + i * TILES.pitch,
              top: TILES.y,
              width: TILES.size,
              height: TILES.size,
              transform: on && i === 1 ? `translateY(${-Math.sin(hop * Math.PI) * 10}px) scale(${1 + Math.sin(hop * Math.PI) * 0.08})` : undefined,
            }}
          >
            <Face type={face.type} color={face.color} size={52} />
          </span>
        );
      })}

      <Label y={NAME.y}>Nazwa</Label>
      <span className={cn(field, "items-center", nameFocused ? "border-electric-blue" : "border-ash")} style={{ left: CARD.pad, right: CARD.pad, top: NAME.y, height: NAME.h }}>
        {name || <span className="text-silver">Twój agent</span>}
        {nameFocused ? <Caret className="text-charcoal" /> : null}
      </span>

      <Label y={BRIEF.y}>Czym ma się zajmować</Label>
      <span className={cn(field, "py-4 leading-[1.35]", briefFocused ? "border-electric-blue" : "border-ash")} style={{ left: CARD.pad, right: CARD.pad, top: BRIEF.y, height: BRIEF.h }}>
        <span>
          {brief}
          {briefFocused && frame <= typedEnd(TYPING.agentBrief) + 10 ? <Caret className="text-charcoal" /> : null}
        </span>
      </span>

      <Label y={LIST.y}>Uprawnienia</Label>
      {PERMISSIONS.map((permission, i) => {
        const on = permission.on === 0 ? 1 : ramp(frame, permission.on, 8);
        return (
          <span
            key={permission.label}
            className={cn("absolute flex items-center gap-5 text-[29px]", i > 0 && "border-t border-ash")}
            style={{ left: CARD.pad, right: CARD.pad, top: LIST.y + i * LIST.row, height: LIST.row }}
          >
            <permission.icon className="size-8 shrink-0 text-steel" strokeWidth={1.75} />
            <span className="flex-1">{permission.label}</span>
            <Switch on={on} />
          </span>
        );
      })}

      <span
        className="absolute flex items-center justify-center overflow-hidden rounded-[18px] bg-charcoal text-[30px] font-medium text-white"
        style={{ right: CARD.pad, top: CREATE.y, width: CREATE.w, height: CREATE.h, transform: `scale(${pressed ? 0.95 : 1})` }}
      >
        Utwórz agenta
        <Sweep at={BEATS.agentCreate - 26} color="rgba(255,255,255,0.28)" />
      </span>
    </>
  );
}

/** The agent's proposal: a routine on the weak sections and a change to the roadmap, waiting for a yes. */
function Proposal({ frame }: { frame: number }) {
  const approved = ramp(frame, BEATS.agentApprove + 2, 10);
  const pressed = frame >= BEATS.agentApprove && frame < BEATS.agentApprove + 7;
  return (
    <div className="mt-4 rounded-[20px] border border-ash bg-white p-6">
      <span className="flex items-center gap-3 text-[28px] font-semibold">
        <CalendarClock className="size-7 text-electric-blue" strokeWidth={2} />
        Rutyna: Funkcje i prawdopodobieństwo
      </span>
      <div className="mt-5 flex gap-2.5">
        {AGENT.routine.days.map((day) => {
          const on = AGENT.routine.on.includes(day);
          return (
            <span key={day} className={cn("grid h-[56px] w-[64px] place-items-center rounded-[14px] border-2 text-[24px] font-medium", on ? "border-charcoal bg-white text-charcoal" : "border-ash text-silver")}>
              {day}
            </span>
          );
        })}
      </div>
      <p className="mt-4 text-[26px] text-fog">
        {AGENT.routine.time} · {AGENT.routine.length} · do próbnej matury
      </p>
      <p className="mt-2 flex items-center gap-2.5 text-[26px] text-steel">
        <Route className="size-6 text-electric-blue" strokeWidth={2} />
        Funkcje na początek roadmapy
      </p>
      <div className="mt-5 flex gap-3">
        <span
          className="relative grid h-[68px] w-[340px] place-items-center overflow-hidden rounded-[16px] text-[27px] font-medium text-white"
          style={{ background: interpolateColors(approved, [0, 1], ["#171717", "#16a34a"]), transform: `scale(${pressed ? 0.95 : 1})` }}
        >
          <span className="absolute" style={{ opacity: 1 - approved }}>
            Dodaj do roadmapy
          </span>
          <span className="absolute flex items-center gap-2" style={{ opacity: approved, transform: `scale(${0.85 + approved * 0.15})` }}>
            <Check className="size-7" strokeWidth={3} />
            Dodano
          </span>
        </span>
        <span className="grid h-[68px] place-items-center rounded-[16px] border border-ash px-7 text-[27px] font-medium text-steel" style={{ opacity: 1 - approved * 0.6 }}>
          Nie teraz
        </span>
      </div>
    </div>
  );
}

function Chat({ frame }: { frame: number }) {
  const request = typed(TYPING.request, frame);
  const sent = frame >= BEATS.agentSend;
  const thinking = frame >= BEATS.agentSend + 4 && frame < BEATS.agentSend + 16;
  const replyAt = BEATS.agentSend + 16;
  const face = (
    <span className="mr-4 mt-1 shrink-0">
      <Face type={AGENT.face} color={AGENT.color} size={56} />
    </span>
  );
  return (
    <>
      <div className="flex items-center justify-between border-b border-ash px-9 py-6">
        <span className="flex items-center gap-4 text-[32px] font-semibold">
          <Face type={AGENT.face} color={AGENT.color} size={60} />
          {AGENT.name}
        </span>
        <span className="flex items-center gap-2 rounded-[12px] bg-soft-mint px-4 py-2 text-[22px] font-medium text-[#15803d]">
          <span className="size-2.5 rounded-full bg-vivid-green" />
          Gotowy do pracy
        </span>
      </div>
      <div className="absolute inset-x-0 bottom-[150px] top-[112px] overflow-hidden [mask-image:linear-gradient(transparent,black_10%)]">
        <div className="absolute inset-x-8 bottom-6 flex flex-col gap-6">
          <Bubble from="tutor" face={face} style={{ opacity: ramp(frame, PART_B + 6, 10) }}>
            Cześć! Od czego zaczynamy?
          </Bubble>
          {sent ? (
            <Bubble from="learner" style={{ opacity: ramp(frame, BEATS.agentSend, 8) }}>
              {TYPING.request.text}
            </Bubble>
          ) : null}
          {thinking ? (
            <Bubble from="tutor" face={face}>
              <span className="flex gap-2.5 py-3">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="size-3.5 rounded-full bg-silver" style={{ opacity: 0.35 + 0.65 * Math.abs(Math.sin(frame / 6 + i)) }} />
                ))}
              </span>
            </Bubble>
          ) : null}
          {frame >= replyAt ? (
            <Bubble from="tutor" face={face} style={{ opacity: ramp(frame, replyAt, 8), transform: `translateY(${(1 - ramp(frame, replyAt, 12)) * 20}px)` }}>
              Proponuję trzy sesje w tygodniu:
              <Proposal frame={frame} />
            </Bubble>
          ) : null}
        </div>
      </div>
      <div className="absolute inset-x-8 bottom-8 flex h-[96px] items-center gap-4 rounded-[24px] border border-ash bg-white px-6 shadow-[0_6px_20px_-10px_rgba(0,0,0,0.15)]">
        <span className="min-w-0 flex-1 truncate text-[30px]">
          {sent || frame < TYPING.request.at ? <span className="text-silver">Napisz do: {AGENT.name}</span> : request}
          {!sent && frame >= TYPING.request.at ? <Caret className="text-charcoal" /> : null}
        </span>
        <span
          className="grid size-[58px] shrink-0 place-items-center rounded-full bg-charcoal text-white"
          style={{ transform: `scale(${frame >= BEATS.agentSend - 2 && frame < BEATS.agentSend + 6 ? 0.88 : 1})`, opacity: frame >= typedEnd(TYPING.request) - 6 ? 1 : 0.3 }}
        >
          <ArrowUp className="size-7" strokeWidth={2.5} />
        </span>
      </div>
    </>
  );
}

export function Agents() {
  const frame = useCurrentFrame();
  const card = arrive(frame, 4, 17);
  const swap = ramp(frame, BEATS.agentCreate + 10, 16);
  const chat = arrive(frame, PART_B, 16);
  const made = arrive(frame, BEATS.agentCreate + 8, 12);
  const madeAway = ramp(frame, PART_B - 4, 12);
  const firstLine = 1 - ramp(frame, PART_B - 16, 12);

  const pointer = pointerAt(frame, [
    { at: 12, x: 760, y: 1560 },
    { at: BEATS.agentFace, ...screen(CARD.pad + TILES.pitch + TILES.size / 2, TILES.y + TILES.size / 2), click: true },
    { at: TYPING.agentName.at - 4, ...screen(420, NAME.y + NAME.h / 2), click: true },
    { at: BEATS.agentToggles[0], ...toggleAt(3), click: true },
    { at: BEATS.agentToggles[1], ...toggleAt(4), click: true },
    { at: BEATS.agentCreate, ...screen(CARD.w - CARD.pad - CREATE.w / 2, CREATE.y + CREATE.h / 2), click: true },
    { at: BEATS.agentCreate + 12, ...screen(CARD.w - CARD.pad - CREATE.w / 2 + 60, CREATE.y + CREATE.h / 2 + 70) },
  ]);
  const approve = pointerAt(frame, [
    { at: BEATS.agentSend + 26, x: 900, y: 1620 },
    { at: BEATS.agentApprove, x: 350, y: 1316, click: true },
    { at: BEATS.agentApprove + 20, x: 420, y: 1400 },
  ]);

  return (
    <Scene frames={SCENES.agents.frames}>
      <Headline top={190} className="text-[94px]">
        {frame < PART_B ? (
          <span style={{ opacity: firstLine }}>
            <Words text="Stwórz własnego" at={2} step={5} />
            <br />
            <Words text="agenta" at={12} step={5} from="#e5e5e5" to="#a3a3a3" />
          </span>
        ) : (
          <span className="text-[84px]">
            <Words text="Zmiany w planie" at={PART_B} step={4} />
            <br />
            <Words text="tylko za Twoją zgodą" at={PART_B + 10} step={4} from="#e5e5e5" to="#a3a3a3" />
          </span>
        )}
      </Headline>

      <div className="absolute" style={{ left: CARD.x, top: CARD.y, perspective: 2400 }}>
        {/* The builder, leaving once the agent exists */}
        {swap < 1 ? (
          <Card
            className="relative overflow-hidden"
            style={{
              width: CARD.w,
              height: CARD.h,
              opacity: Math.min(1, card * 1.4) * (1 - swap),
              filter: `blur(${swap * 12}px)`,
              transform: `translateY(${(1 - card) * 260 + bob(frame, 4)}px) rotateX(${3 + (1 - card) * 18}deg) scale(${1 - swap * 0.06})`,
            }}
          >
            <Builder frame={frame} />
          </Card>
        ) : null}

        {/* The conversation with it */}
        {frame >= PART_B ? (
          <Card
            className="absolute left-0 top-0 overflow-hidden"
            style={{
              width: CARD.w,
              height: CARD.h,
              opacity: Math.min(1, chat * 1.4),
              transform: `translateY(${(1 - chat) * 200 + bob(frame, 4)}px) rotateX(${3 + (1 - chat) * 14}deg)`,
            }}
          >
            <Chat frame={frame} />
          </Card>
        ) : null}
      </div>

      {/* The new agent, introduced between the two */}
      {made > 0 && madeAway < 1 ? (
        <div
          className="absolute inset-x-0 top-[760px] flex flex-col items-center"
          style={{ opacity: Math.min(1, made * 1.6) * (1 - madeAway), transform: `scale(${0.7 + made * 0.3 + madeAway * 0.1})`, filter: `blur(${madeAway * 10}px)` }}
        >
          <span className="rounded-full border border-ash bg-white px-6 py-2.5 text-[28px] font-medium shadow-sm">Gotowy do pracy!</span>
          <span className="mt-6">
            <Face type={AGENT.face} color={AGENT.color} size={260} />
          </span>
          <span className="mt-4 font-satoshi text-[64px] font-medium">{AGENT.name}</span>
        </div>
      ) : null}

      {frame < PART_B ? <Pointer {...pointer} /> : <Pointer {...approve} />}
    </Scene>
  );
}
