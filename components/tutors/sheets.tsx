import { Check } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { cn } from "@/lib/cn";

/* Section 6's six kinds of homework, each drawn as the sheet itself. Pictures: the words under them say what they are. */

const PAPER = "relative h-[304px] w-[224px] overflow-hidden bg-white shadow-md";
const Bar = ({ w, className }: { w: string; className?: string }) => <span className={cn("block h-1.5 rounded-full bg-ash", className)} style={{ width: w }} />;

export function QuizSheet() {
  return (
    <div className={cn(PAPER, "rounded-largecards p-5")}>
      <span className="flex gap-1">
        {[0, 1, 2, 3, 4].map((part) => (
          <span key={part} className={cn("h-1 flex-1 rounded-full", part < 3 ? "bg-electric-blue" : "bg-ash")} />
        ))}
      </span>
      <p className="mt-6 text-body-lg font-medium leading-6 text-charcoal">I{"\u2019"}ve known her ___ 2020.</p>
      <div className="mt-5 flex flex-col gap-2.5">
        {["for", "since", "from"].map((answer) => (
          <span key={answer} className={cn("flex h-10 items-center gap-3 rounded-buttons border px-3 text-body", answer === "since" ? "border-electric-blue bg-soft-blue/50 text-deep-sapphire" : "border-ash text-charcoal")}>
            <span className={cn("size-3.5 rounded-full border", answer === "since" ? "border-[4px] border-electric-blue" : "border-smoke")} />
            {answer}
          </span>
        ))}
      </div>
    </div>
  );
}

/** A real task, with its source: the one /agents shows (components/agents/TaskSection.tsx). */
export function ExamaxSheet() {
  const [x, y] = ["x", "y"].map((name) => (
    <i key={name}>
      {name}
    </i>
  ));
  return (
    <div className="flex h-[374px] w-[228px] flex-col bg-white px-4 py-3.5 text-xs leading-4 text-charcoal shadow-md">
      <p className="flex items-center justify-between border-b border-charcoal pb-1.5 font-medium">
        Zadanie 5
        <span className="h-3.5 origin-top-right scale-[0.55]">
          <Logo wordmark={false} />
        </span>
      </p>
      <p className="mt-2.5">
        W{"\u00a0"}pewnej hodowli rasowy kocur kosztuje {x} złotych, a{"\u00a0"}rasowa kotka kosztuje {y} złotych. Janek kupił z{"\u00a0"}tej hodowli rasowego kocura ze zniżką 40% oraz rasową kotkę ze zniżką 20%.
      </p>
      <p className="mt-2 font-semibold">Które wyrażenie poprawnie opisuje, ile złotych zapłacił Janek za te koty? Wybierz właściwą odpowiedź spośród podanych.</p>
      <div className="mt-2.5 grid grid-cols-2 gap-y-1.5">
        {[
          ["0,4", "0,2"],
          ["0,2", "0,4"],
          ["0,8", "0,6"],
          ["0,6", "0,8"],
        ].map(([a, b], index) => (
          <span key={index}>
            {"ABCD"[index]}. {a}
            {x} + {b}
            {y}
          </span>
        ))}
      </div>
      <p className="mt-auto text-steel">Źródło: CKE, egzamin ósmoklasisty z{"\u00a0"}matematyki, maj 2026, zadanie{"\u00a0"}5</p>
    </div>
  );
}

export function ReadingSheet() {
  return (
    <div className={cn(PAPER, "grid grid-cols-[1fr_52px] rounded-[3px]")}>
      <div className="px-4 py-5">
        <p className="text-[17px] leading-5 text-charcoal">Pan Tadeusz</p>
        <p className="mt-1 text-xs italic text-steel">Księga pierwsza</p>
        <div className="mt-4 flex flex-col gap-[9px]">
          {["100%", "92%", "96%", "88%"].map((w, index) => (
            <Bar key={index} w={w} className="h-[5px]" />
          ))}
          <span className="-mx-1.5 flex flex-col gap-[9px] rounded-[3px] bg-soft-blue px-1.5 py-2">
            {["96%", "100%", "64%"].map((w) => (
              <Bar key={w} w={w} className="h-[5px] bg-[#93b4f0]" />
            ))}
          </span>
          {["94%", "100%", "86%", "98%", "90%", "52%"].map((w, index) => (
            <Bar key={index} w={w} className="h-[5px]" />
          ))}
        </div>
      </div>
      <div className="border-l border-[#bfdbfe] bg-canvas-muted">
        <svg viewBox="0 0 52 304" fill="none" stroke="#2563eb" strokeWidth="1.8" strokeLinecap="round" className="size-full">
          <path d="M7 134Q2 134 3 146T7 176M16 146Q22 138 25 147T33 146T42 147M16 158Q21 151 26 158T38 157" />
        </svg>
      </div>
    </div>
  );
}

export function WorkbookSheet() {
  return (
    <div className={cn(PAPER, "rounded-r-[10px] rounded-l-[3px] pl-9 [background-image:linear-gradient(#dbeaff_1px,transparent_1px),linear-gradient(90deg,#dbeaff_1px,transparent_1px)] [background-size:14px_14px]")}>
      <span className="absolute inset-y-0 left-0 flex w-7 flex-col items-center justify-around bg-white py-2">
        {Array.from({ length: 12 }, (_, hole) => (
          <span key={hole} className="size-2.5 rounded-full border border-smoke bg-[#e8f0fe]" />
        ))}
      </span>
      <span className="absolute inset-y-0 left-7 w-px bg-[#fca5a5]" />
      <svg viewBox="0 0 180 304" fill="none" stroke="#1e40af" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="size-full">
        {/* 2x + 6 = 14, then 2x = 8, then x = 4 under a double line */}
        <path d="M12 38Q14 31 20 33Q25 37 12 50L25 49M32 39L42 50M42 39L31 50M52 45H63M57.500 39V51M82 33Q71 38 72 46Q76 54 82 47Q82 40 73 44M94 42H105M94 48H105M116 36L121 32V50M136 32L128 45H141M137 40V51" />
        <path d="M40 80Q42 73 48 75Q53 79 40 92L53 91M60 81L70 92M70 81L59 92M94 84H105M94 90H105M124 75Q115 77 121 82Q129 89 121 92Q113 90 121 83Q129 76 122 75" />
        <path d="M60 122L70 133M70 122L59 133M94 125H105M94 131H105M126 115L118 128H131M127 123V134" />
        <path d="M54 146Q94 142 138 145M56 151Q94 147 136 150" stroke="#2563eb" />
        <path d="M20 250H160M30 262V180M30 250Q60 160 90 222T152 190" strokeWidth="2" />
      </svg>
    </div>
  );
}

export function ListSheet() {
  return (
    <div className={cn(PAPER, "rounded-cards")}>
      <p className="bg-deep-sapphire px-5 pb-4 pt-5 text-body-lg font-medium text-white">Na poniedziałek</p>
      <ul className="divide-y divide-ash px-5">
        {[
          ["Powtórz wzory", true],
          ["Zadania 1–4", true],
          ["Obejrzyj tablicę", true],
          ["Zadania 5–8", false],
          ["Zapisz pytania", false],
        ].map(([item, done]) => (
          <li key={String(item)} className={cn("flex h-[46px] items-center gap-3 text-body-sm", done ? "text-steel line-through" : "text-charcoal")}>
            <span className={cn("grid size-4 shrink-0 place-items-center rounded-[4px] border", done ? "border-electric-blue bg-electric-blue text-white" : "border-smoke")}>{done ? <Check className="size-3" strokeWidth={3} /> : null}</span>
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TestSheet() {
  return (
    <div className={cn(PAPER, "rounded-[3px] px-5 py-5")}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-body-lg font-medium text-charcoal">Sprawdzian</p>
          <p className="mt-0.5 text-xs text-steel">Środki stylistyczne</p>
        </div>
        <span className="rounded-md border border-charcoal px-1.5 py-0.5 tabular-nums text-xs text-charcoal">45 min</span>
      </div>
      <p className="mt-3 border-b border-dotted border-silver pb-1 text-xs text-steel">Imię</p>
      <table className="mt-4 w-full text-xs text-charcoal">
        <tbody>
          {["3", "2", "4", "5"].map((points, index) => (
            <tr key={index} className="border border-smoke">
              <td className="w-7 border-r border-smoke text-center font-medium">{index + 1}.</td>
              <td className="h-[38px] px-2">
                <Bar w={["80%", "62%", "88%", "70%"][index]} />
                <Bar w={["46%", "30%", "58%", "40%"][index]} className="mt-1.5" />
              </td>
              <td className="w-10 border-l border-smoke text-center tabular-nums text-steel">/{points}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
