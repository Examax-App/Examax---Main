import { useCurrentFrame } from "remotion";
import { ArrowUp, CheckCheck, Flame, Layers, Sparkles } from "lucide-react";
import { MaturaIcon } from "@/components/ui/MaturaIcon";
import { ramp } from "@/components/hero-film/motion";
import { V } from "@/components/simulation/math";
import { Caret, Card, Headline, Pointer, Words, bob, pointerAt, useArrival } from "@/components/launch-film/parts";
import { TaskCard } from "@/components/launch-film/pieces";
import { START } from "@/components/short-film/fixture";
import { BEATS, SCENES, TYPING, typed, typedEnd } from "@/components/short-film/timeline";
import { Note, Scene, arrive } from "@/components/short-film/parts";
import { cn } from "@/lib/cn";

/*
 * 28–42 s. Practice, then the tutor. The launch film's CKE task (Zadanie 1,
 * May 2025 basic maths) is answered and marked right; then dub's "Ask AI"
 * sequence becomes a lesson with Korepetytor AI on Zadanie 10 of the same
 * paper — the tutor gives the first step and hands the next one back. It
 * never solves the task for the learner.
 */

export function Practice() {
  const frame = useCurrentFrame();
  const card = useArrival(8);
  const pointer = pointerAt(frame, [
    { at: 40, x: 900, y: 1500 },
    { at: BEATS.practiceClick - 4, x: 430, y: 938 },
    { at: BEATS.practiceClick, x: 430, y: 938, click: true },
    { at: BEATS.practiceClick + 28, x: 560, y: 1030 },
  ]);
  const [checkedAt, streakAt, nextAt] = BEATS.practiceChips;

  return (
    <Scene frames={SCENES.practice.frames}>
      <Headline top={210} className="text-[96px]">
        <Words text="Prawdziwe zadania" at={2} step={5} />
        <br />
        <Words text="z arkuszy CKE" at={12} step={5} from="#e5e5e5" to="#a3a3a3" />
      </Headline>

      <div className="absolute left-1/2 top-[560px]" style={{ perspective: 2400 }}>
        <TaskCard
          f={frame}
          pickAt={BEATS.practiceClick}
          correctAt={BEATS.practiceCorrect}
          style={{
            transform: `translateX(-50%) translateY(${(1 - card) * 260 + bob(frame, 5)}px) rotateX(${4 + (1 - card) * 20}deg)`,
            opacity: Math.min(1, card * 1.4),
          }}
        />
      </div>

      {/* What happens after the answer: it's checked against CKE's rules, the streak grows, the next task waits */}
      <Note
        icon={CheckCheck}
        tone="bg-soft-mint text-[#15803d]"
        title="Sprawdzone według"
        meta="zasad oceniania CKE"
        t={arrive(frame, checkedAt, 15)}
        frame={frame}
        tilt={-3}
        className="left-[50px] top-[1150px]"
      />
      <Note
        icon={Flame}
        tone="bg-soft-peach text-tangerine"
        title="Seria nauki"
        meta={`${START.streak} z rzędu`}
        t={arrive(frame, streakAt, 15)}
        frame={frame}
        tilt={4}
        phase={30}
        className="right-[50px] top-[1290px]"
      />
      <Note
        icon={Layers}
        tone="bg-soft-blue text-electric-blue"
        title="Następne: Zadanie 2."
        meta="Potęgi i pierwiastki"
        t={arrive(frame, nextAt, 15)}
        frame={frame}
        tilt={-2}
        phase={50}
        className="left-[110px] top-[1450px]"
      />
      <Pointer {...pointer} />
    </Scene>
  );
}

/** Words of a streamed reply visible `frame` frames after it starts, two frames a word. */
function streamed(text: string, frame: number, start: number): string {
  const words = text.split(" ");
  const count = Math.max(0, Math.floor((frame - start) / 2) + 1);
  return words.slice(0, Math.min(words.length, count)).join(" ");
}

const FIRST_REPLY = "Zacznij od przeniesienia wszystkiego na jedną stronę. Co policzysz teraz?";
const SECOND_REPLY = "Dokładnie tak. √Δ = 7 — teraz policz oba pierwiastki.";

/** One chat bubble at phone size: the learner's on the right in ink, the tutor's on the left on paper. */
export function Bubble({ from, children, style, className, face }: { from: "learner" | "tutor"; children: React.ReactNode; style?: React.CSSProperties; className?: string; face?: React.ReactNode }) {
  return (
    <div className={cn("flex", from === "learner" ? "justify-end" : "justify-start", className)} style={style}>
      {from === "tutor"
        ? (face ?? (
            <span className="mr-4 mt-1 grid size-[56px] shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,#ede9fe,#dbeafe)] text-lavender">
              <Sparkles className="size-7" strokeWidth={2} />
            </span>
          ))
        : null}
      <div
        className={cn(
          "max-w-[700px] rounded-[26px] px-7 py-5 text-[32px] leading-[1.4]",
          from === "learner" ? "rounded-br-[8px] bg-charcoal text-white" : "rounded-tl-[8px] border border-ash bg-canvas-muted text-charcoal",
        )}
      >
        {children}
      </div>
    </div>
  );
}

export function Tutor() {
  const frame = useCurrentFrame();
  const window = useArrival(4);
  const question = typed(TYPING.question, frame);
  const sent = frame >= BEATS.tutorSend;
  const thinking = frame >= BEATS.tutorSend + 6 && frame < BEATS.tutorSend + 22;
  const replyStart = BEATS.tutorSend + 22;
  const choicesAt = replyStart + 30;
  const choices = ramp(frame, choicesAt, 12);
  const picked = frame >= BEATS.tutorChoice;
  const pointer = pointerAt(frame, [
    { at: choicesAt + 6, x: 940, y: 1560 },
    { at: BEATS.tutorChoice - 4, x: 280, y: 1336 },
    { at: BEATS.tutorChoice, x: 280, y: 1336, click: true },
    { at: BEATS.tutorChoice + 22, x: 400, y: 1430 },
  ]);

  return (
    <Scene frames={SCENES.tutor.frames}>
      <Headline top={170} className="text-[86px]">
        <Words text="Korepetytor AI" at={2} step={5} />
        <br />
        <Words text="tłumaczy krok po kroku" at={12} step={4} />
        <br />
        <Words text="— rozwiązujesz Ty" at={BEATS.tutorChoice - 34} step={4} from="#e5e5e5" to="#a3a3a3" />
      </Headline>

      <div className="absolute left-1/2 top-[500px]" style={{ perspective: 2400 }}>
        <Card
          className="relative h-[1060px] w-[960px] overflow-hidden"
          style={{ transform: `translateX(-50%) translateY(${(1 - window) * 260 + bob(frame, 4)}px) rotateX(${3 + (1 - window) * 18}deg)`, opacity: Math.min(1, window * 1.4) }}
        >
          <div className="flex items-center justify-between border-b border-ash px-9 py-7">
            <span className="flex items-center gap-4 text-[32px] font-semibold">
              <span className="grid size-[60px] place-items-center rounded-[16px] bg-[linear-gradient(135deg,#ede9fe,#dbeafe)] text-lavender">
                <Sparkles className="size-8" strokeWidth={2} />
              </span>
              Korepetytor AI
            </span>
            <span className="flex items-center gap-3 rounded-[12px] bg-paper-mist px-4 py-2 text-[24px] text-steel">
              <MaturaIcon className="h-7 w-9" />
              Zadanie 10
            </span>
          </div>

          <div className="absolute inset-x-0 bottom-[150px] top-[118px] overflow-hidden [mask-image:linear-gradient(transparent,black_12%)]">
            {/* Anchored to the bottom, so older messages rise out of view as new ones arrive */}
            <div className="absolute inset-x-8 bottom-6 flex flex-col gap-6">
              {sent ? (
                <Bubble from="learner" style={{ opacity: ramp(frame, BEATS.tutorSend, 8) }}>
                  {TYPING.question.text}
                </Bubble>
              ) : null}
              {thinking ? (
                <Bubble from="tutor">
                  <span className="flex gap-2.5 py-3">
                    {[0, 1, 2].map((i) => (
                      <span key={i} className="size-3.5 rounded-full bg-silver" style={{ opacity: 0.35 + 0.65 * Math.abs(Math.sin(frame / 6 + i)) }} />
                    ))}
                  </span>
                </Bubble>
              ) : null}
              {frame >= replyStart ? (
                <Bubble from="tutor">
                  <p>{streamed(FIRST_REPLY, frame, replyStart)}</p>
                  <p className="mt-4 rounded-[14px] border border-ash bg-white px-5 py-3 font-serif text-[36px] italic text-[#1e3a8a]" style={{ opacity: ramp(frame, replyStart + 16, 10) }}>
                    6<V>x</V>
                    <sup className="text-[0.6em]">2</sup> − 11<V>x</V> + 3 &lt; 0
                  </p>
                  <div className="mt-5 flex flex-wrap items-center gap-3 text-[26px]" style={{ opacity: choices, transform: `translateY(${(1 - choices) * 10}px)` }}>
                    {["Policz Δ", "Wyciągnij x", "Nie wiem"].map((choice, i) => (
                      <span
                        key={choice}
                        className={
                          i === 0 && picked
                            ? "rounded-full border-2 border-lavender bg-soft-violet px-5 py-2 font-medium text-lavender"
                            : "rounded-full border-2 border-ash bg-white px-5 py-2 font-medium text-slate"
                        }
                      >
                        {choice}
                      </span>
                    ))}
                  </div>
                </Bubble>
              ) : null}
              {frame >= BEATS.tutorChoice + 6 ? (
                <Bubble from="learner" style={{ opacity: ramp(frame, BEATS.tutorChoice + 6, 8) }}>
                  Δ = 121 − 72 = 49
                </Bubble>
              ) : null}
              {frame >= BEATS.tutorReply ? <Bubble from="tutor">{streamed(SECOND_REPLY, frame, BEATS.tutorReply)}</Bubble> : null}
            </div>
          </div>

          <div className="absolute inset-x-8 bottom-8 flex h-[96px] items-center gap-4 rounded-[24px] border border-ash bg-white px-6 shadow-[0_6px_20px_-10px_rgba(0,0,0,0.15)]">
            <Sparkles className="size-8 shrink-0 text-lavender" strokeWidth={2} />
            <span className="min-w-0 flex-1 truncate text-[30px]">
              {sent || frame < TYPING.question.at ? <span className="text-silver">Zapytaj Korepetytora AI…</span> : question}
              {!sent && frame >= TYPING.question.at ? <Caret className="text-charcoal" /> : null}
            </span>
            <span
              className="grid size-[58px] shrink-0 place-items-center rounded-full bg-charcoal text-white"
              style={{ transform: `scale(${frame >= BEATS.tutorSend - 2 && frame < BEATS.tutorSend + 6 ? 0.88 : 1})`, opacity: frame >= typedEnd(TYPING.question) - 6 ? 1 : 0.3 }}
            >
              <ArrowUp className="size-7" strokeWidth={2.5} />
            </span>
          </div>
        </Card>
      </div>
      <Pointer {...pointer} />
    </Scene>
  );
}
