import {
  BookOpenCheck, CalendarClock, ChartNoAxesColumn, FileText, History, ListChecks, MessageCircleQuestion, MessagesSquare, PencilLine, RefreshCcw, Route, ScrollText, Sparkles, SquareFunction, Target, Timer,
} from "lucide-react";
import { Band, BandHeading, glue } from "@/components/enterprise/pieces";
import { Stage } from "@/components/enterprise/Stage";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

/** Only what a student has in the app today. */
const PLAN = [
  { title: "Nauka", items: [{ icon: FileText, label: "Zadania z arkuszy CKE" }, { icon: PencilLine, label: "Trening z wybranego tematu" }, { icon: RefreshCcw, label: "Powtórki na podstawie błędów" }, { icon: CalendarClock, label: "Planowanie treningów" }] },
  { title: "Egzamin", items: [{ icon: Timer, label: "Pełne arkusze na czas" }, { icon: BookOpenCheck, label: "Zasady oceniania CKE" }, { icon: SquareFunction, label: "Karta wzorów" }, { icon: ListChecks, label: "Wynik według działów" }] },
  { title: "Postępy", items: [{ icon: ChartNoAxesColumn, label: "Statystyki nauki" }, { icon: Route, label: "Roadmapa tematów" }, { icon: Target, label: "Analiza błędów" }, { icon: History, label: "Historia treningów" }] },
  { title: "Korepetytor AI", items: [{ icon: Sparkles, label: "Wyjaśnienia krok po kroku" }, { icon: ScrollText, label: "Podpowiedzi w zadaniu" }, { icon: MessageCircleQuestion, label: "Pytania do zadania" }, { icon: MessagesSquare, label: "Historia rozmów" }] },
];

/** 11 January 2027 is a Monday, 4 May 2027 a Tuesday: each in the middle of its strip, which slides one day into place. */
const DATES = [
  { month: "Styczeń 2027", days: [["So", 9], ["Nd", 10], ["Pn", 11], ["Wt", 12], ["Śr", 13]], label: "Start", title: "Indywidualna oferta", text: "Dopasujemy ją do liczby uczniów i klas." },
  { month: "Maj 2027", days: [["Nd", 2], ["Pn", 3], ["Wt", 4], ["Śr", 5], ["Cz", 6]], label: "Cel", title: "Egzamin bez zaskoczeń", text: "Uczniowie mają już za sobą pełne arkusze rozwiązywane na czas." },
] as const;

const CHIP = "w-fit rounded-full bg-ash px-2 py-0.5 text-xs font-medium text-slate";

export function SchoolOffer() {
  return (
    <Band labelledBy="offer-heading">
      <BandHeading id="offer-heading" lines={["Oferta dla Twojej szkoły"]}>
        Napisz, ilu uczniów przygotowujecie, a przedstawimy indywidualną ofertę.
      </BandHeading>
      <div className="grid gap-4 px-4 pb-4 sm:gap-5 sm:px-5 sm:pb-5 md:grid-cols-2">
        <div className="rounded-largecards border border-ash bg-canvas-muted p-5 sm:p-8 md:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className={CHIP}>Szkoła</p>
              <h3 className="mt-3 text-2xl font-semibold text-charcoal sm:text-[30px] sm:leading-9">Examax dla szkół</h3>
              <p className="mt-1 text-body text-fog">{glue("Z tego korzysta każdy uczeń.")}</p>
            </div>
            <Button href="/pricing#enterprise" variant="outline" size="compare">
              Zobacz cennik
            </Button>
          </div>
          <div className="mt-7 grid gap-x-3 gap-y-7 min-[480px]:grid-cols-2 lg:grid-cols-4">
            {PLAN.map((group) => (
              <div key={group.title}>
                <h4 className="text-body font-medium text-charcoal">{group.title}</h4>
                <ul className="mt-3 space-y-2.5">
                  {group.items.map((item) => (
                    <li key={item.label} className="flex items-center gap-2 text-body text-steel">
                      <item.icon className="size-4 shrink-0 text-fog" strokeWidth={1.75} aria-hidden />
                      {item.label}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        {DATES.map((date) => (
          <div key={date.month} className="overflow-hidden rounded-largecards border border-ash bg-canvas-muted">
            <Stage className="group/stage flex flex-col items-center pt-9 [mask-image:linear-gradient(to_right,transparent,#000_38%,#000_62%,transparent)]">
              <p className="rounded-full bg-soft-blue/60 px-4 py-1 text-body-lg font-medium text-[#1d4ed8]">{date.month}</p>
              <div className="mt-3 flex gap-3.5 pb-4 transition-transform delay-300 duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)] group-data-[stage=wait]/stage:translate-x-[122px]">
                {date.days.map(([day, number], index) => (
                  <span key={number} className={cn("grid h-[132px] w-[108px] shrink-0 place-content-center rounded-[24px] border border-ash text-center", index === 2 ? "bg-white text-charcoal shadow-md" : "text-silver")}>
                    <span className="text-body-lg font-medium uppercase">{day}</span>
                    <span className="mt-2 text-[46px] font-medium leading-none tabular-nums">{number}</span>
                  </span>
                ))}
              </div>
            </Stage>
            <div className="p-5 pt-6 sm:p-8 sm:pt-14">
              <p className={CHIP}>{date.label}</p>
              <h3 className="mt-3 text-2xl font-semibold text-charcoal sm:text-[30px] sm:leading-9">{date.title}</h3>
              <p className="mt-2.5 max-w-[430px] text-pretty text-body-lg text-steel">{glue(date.text)}</p>
            </div>
          </div>
        ))}
      </div>
    </Band>
  );
}
