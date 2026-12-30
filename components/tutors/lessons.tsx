import { Check, ClipboardList } from "lucide-react";
import { CARD_AFTER, type Layout, SCRIPTS, type Stroke, type Who, writeWord } from "@/components/tutors/board-script";
import { cn } from "@/lib/cn";

/*
 * What lies on the board in each of the three lessons. Nothing here moves by
 * itself: every part says when, in seconds, and Board.tsx's clock does it.
 *   data-ink, data-from, data-to   a pen stroke, and who draws it
 *   data-shows, data-hides         something that is there from one moment (to another)
 *   data-hand, data-at             somebody's pointer goes to it
 */

export type Size = "wide" | "mid" | "tall";
export const INK: Record<Who, string> = { marta: "#2563eb", student: "#7c3aed" };
const POPS = "transition-[transform,opacity] duration-[420ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none data-[on=false]:opacity-0";

export function Pen({ who, d, from, to, width, faint = false }: Stroke & { width: number; /** A highlighter. */ faint?: boolean }) {
  return <path data-ink={who} data-from={from} data-to={to} d={d} fill="none" stroke={INK[who]} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" strokeOpacity={faint ? 0.24 : undefined} opacity={0} />;
}

export function MathsLesson({ layout, strokes, fit }: { layout: Layout; strokes: Stroke[]; fit: { scale: number; x: number; y: number } }) {
  return (
    <>
      <svg className="absolute inset-0 size-full">
        <g transform={`translate(${fit.x} ${fit.y}) scale(${fit.scale})`}>
          {strokes.map((stroke, index) => (
            <Pen key={`${layout.width}-${index}`} {...stroke} width={2.2 + layout.scale / 3.4} />
          ))}
        </g>
      </svg>
      <Quiz
        lesson={0}
        style={{ left: fit.x + layout.quiz[0] * fit.scale, top: fit.y + layout.quiz[1] * fit.scale }}
        question={`Przyprostokątne mają 6 i\u00a08. Ile ma przeciwprostokątna?`}
        answers={["9", "10", "12", "14"]}
        right="10"
        numbers
      />
    </>
  );
}

const PAPER = "absolute rounded-[4px] bg-white shadow-md";
const SHEET: Record<Size, string> = {
  wide: "left-[116px] top-[80px] w-[560px] px-11 py-9",
  mid: "left-[108px] top-[36px] w-[424px] px-7 py-7",
  tall: "inset-x-2.5 top-2.5 px-4 py-3.5",
};
const QUIZ: Record<Size, string> = { wide: "bottom-[84px] right-[84px]", mid: "bottom-[40px] right-[32px]", tall: "bottom-[70px] left-1/2 -ml-[159px]" };

/** The opening of "Pan Tadeusz". */
export function PolishLesson({ size }: { size: Size }) {
  return (
    <>
      <div className={cn(PAPER, SHEET[size])}>
        <p className="text-xs text-steel sm:text-body-sm">Adam Mickiewicz, „Pan Tadeusz”</p>
        <div className={cn("whitespace-nowrap text-charcoal", { wide: "mt-5 text-[22px] leading-[44px]", mid: "mt-3 text-[17.5px] leading-[36px]", tall: "mt-1.5 text-[min(15px,3.7vw)] leading-[29px]" }[size])}>
          <p>
            <Under
              ink={
                <svg viewBox="0 0 200 24" preserveAspectRatio="none" className="absolute -left-1.5 inset-y-[12%] h-[76%] w-[calc(100%+8px)]">
                  <Pen who="marta" d="M7 13Q60 10 100 12.5T193 11.5" from={1.6} to={3.1} width={19} faint />
                </svg>
              }
            >
              Litwo! Ojczyzno moja!
            </Under>{" "}
            ty jesteś{" "}
            <Under
              ink={
                <svg viewBox="0 0 100 8" preserveAspectRatio="none" className="absolute inset-x-0 bottom-[8%] h-2 w-full">
                  <Pen who="student" d="M1 4.5Q26 2 50 4.5T99 3.5" from={5.7} to={6.7} width={2.6} />
                </svg>
              }
            >
              jak zdrowie;
            </Under>
          </p>
          <p>Ile cię trzeba cenić, ten tylko się dowie,</p>
          <p>Kto cię stracił.</p>
        </div>
      </div>
      <Note who="marta" at={3.9} className={{ wide: "left-[712px] top-[100px] -rotate-2", mid: "right-[26px] top-[58px] -rotate-2", tall: "left-7 top-[146px] -rotate-2" }[size]}>
        apostrofa
      </Note>
      <Note who="student" at={7.5} className={{ wide: "left-[752px] top-[194px] rotate-2", mid: "right-[44px] top-[134px] rotate-2", tall: "right-7 top-[150px] rotate-2" }[size]}>
        porównanie
      </Note>
      <Quiz lesson={1} className={QUIZ[size]} question="Do kogo zwraca się poeta?" answers={["do ojczyzny", "do matki", "do czytelnika"]} right="do ojczyzny" />
    </>
  );
}

const ING = writeWord("+ing", 5.8, 1.9);

/** An e-mail with one mistake in it, corrected by hand. */
export function EmailSheet({ size, className }: { size: Size; className?: string }) {
  return (
    <div className={cn("rounded-[4px] bg-white shadow-md", className)}>
      <p className="border-b border-ash pb-2.5 text-xs text-steel sm:pb-3 sm:text-body-sm">
        Temat: <span className="text-charcoal">Summer course</span>
      </p>
      <div className={cn("whitespace-nowrap text-charcoal", { wide: "mt-4 text-[19px] leading-[46px]", mid: "mt-3 text-[16px] leading-[40px]", tall: "mt-1 text-[min(14.5px,3.55vw)] leading-[34px]" }[size])}>
        <p>Dear Sir or Madam,</p>
        <p>I am writing to ask about the summer course.</p>
        <p>
          I look forward to{" "}
          <Under
            className="mx-1.5"
            ink={
              <>
                <svg viewBox="0 0 64 36" preserveAspectRatio="none" className="absolute -inset-x-2 inset-y-[10%] h-[80%] w-[calc(100%+16px)]">
                  <Pen who="marta" d="M46 4.5Q24 0 9 8T5 26Q16 36 38 33T61 19Q61 8 36 3.5" from={2.4} to={3.6} width={2.4} />
                </svg>
                <svg viewBox="0 0 44 24" className="absolute bottom-[74%] left-[64%] h-[1.5em] w-auto overflow-visible">
                  {ING.map((part) => (
                    <Pen key={part.d} who="student" {...part} width={2.1} />
                  ))}
                </svg>
              </>
            }
          >
            hear
          </Under>{" "}
          from you.
        </p>
      </div>
    </div>
  );
}

export function EnglishLesson({ size }: { size: Size }) {
  return (
    <>
      <EmailSheet size={size} className={cn("absolute", SHEET[size])} />
      <Quiz lesson={2} className={QUIZ[size]} question="She ___ to school yesterday." answers={["go", "goes", "went"]} right="went" />
    </>
  );
}

/** Around it, the ink is there from the start: a picture of a board that is finished. */
export const INKED = "[&_[data-ink]]:opacity-100";

/** Words with ink on or under them; the ink is as wide as they are. */
export function Under({ ink, className, children }: { ink: React.ReactNode; className?: string; children: string }) {
  return (
    <span className={cn("relative inline-block", className)}>
      {ink}
      <span className="relative">{children}</span>
    </span>
  );
}

/** A sticky note in its author's colour. */
function Note({ who, at, className, children }: { who: Who; at: number; className?: string; children: string }) {
  return (
    <span
      data-shows={at}
      data-hand={who}
      data-at={at - 0.1}
      data-on="false"
      className={cn(POPS, "absolute rounded-[4px] px-3.5 py-2 text-body font-medium shadow-sm data-[on=false]:scale-75 sm:px-4 sm:py-3", who === "marta" ? "bg-[#dbeaff] text-deep-sapphire" : "bg-[#ede9fe] text-[#5b21b6]", className)}
    >
      {children}
    </span>
  );
}

function Quiz({ lesson, question, answers, right, numbers = false, className, style }: { lesson: number; question: string; answers: string[]; right: string; numbers?: boolean; className?: string; style?: React.CSSProperties }) {
  const { add, answer: answered } = SCRIPTS[lesson];
  return (
    <div data-shows={add + CARD_AFTER} data-on="false" style={style} className={cn(POPS, "absolute w-[318px] rounded-cards border border-ash bg-white p-4 shadow-md data-[on=false]:-translate-y-6 data-[on=false]:scale-95", className)}>
      <p className="flex items-center gap-1.5 text-xs font-medium text-steel">
        <ClipboardList className="size-3.5" strokeWidth={1.75} />
        Quiz
      </p>
      <p className="mt-1.5 text-pretty text-body font-medium text-charcoal">{question}</p>
      <div className="mt-3 flex gap-2">
        {answers.map((answer) => (
          <span
            key={answer}
            {...(answer === right ? { "data-shows": answered, "data-hand": "student", "data-at": answered } : {})}
            data-on="false"
            className={cn(
              "group/answer flex h-9 flex-auto items-center justify-center gap-1 whitespace-nowrap rounded-buttons border border-ash px-1.5 text-body-sm text-charcoal transition-colors duration-150 data-[on=true]:border-[#86efac] data-[on=true]:bg-soft-mint data-[on=true]:text-[#15803d]",
              numbers && "tabular-nums",
            )}
          >
            <Check className="hidden size-3.5 group-data-[on=true]/answer:block" strokeWidth={2.5} />
            {answer}
          </span>
        ))}
      </div>
    </div>
  );
}
