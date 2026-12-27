import { ChevronRight } from "lucide-react";
import { TaskTutor } from "@/components/agents/TaskTutor";
import { H2, Window, glue } from "@/components/agents/parts";
import { Button } from "@/components/ui/Button";
import Link from "@/components/ui/Link";
import { cn } from "@/lib/cn";

const X = <i className="font-serif text-[1.05em]">x</i>;
const Y = <i className="font-serif text-[1.05em]">y</i>;
/** E8, maths, May 2026 (OMAP-100-2605), task 5, word for word as the bank holds it. */
const CHOICES = [
  ["0,4", "0,2"],
  ["0,2", "0,4"],
  ["0,8", "0,6"],
  ["0,6", "0,8"],
];

/** Text on the left, a window on the right, as Dub's SDK pages set it. */
export function TaskSection() {
  return (
    <section aria-labelledby="task-heading" className="px-3 py-16 sm:py-24">
      <div className="mx-auto grid max-w-[1024px] items-center gap-x-6 gap-y-12 px-1 lg:grid-cols-[minmax(0,480px)_minmax(0,500px)] lg:justify-between">
        <div>
          <h2 id="task-heading" className={H2}>
            Podpowiedź zamiast wyniku
          </h2>
          <p className="mt-6 text-pretty text-lg leading-[29px] text-steel">{glue("Zapytaj przy zadaniu CKE, a Korepetytor AI pokaże następny krok. Gotowe rozwiązanie poda dopiero wtedy, gdy kilka razy o nie poprosisz.")}</p>
          <div className="mt-8 flex flex-wrap items-center gap-x-2 gap-y-3">
            <Button href="/signup">Zacznij za darmo</Button>
            <Link href="/training" className="focus-ring group inline-flex h-9 items-center gap-1 rounded-full px-5 text-body text-charcoal">
              Zobacz trening
              <ChevronRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" strokeWidth={2} aria-hidden />
            </Link>
          </div>
        </div>

        <Window title="Zadanie 5">
          <div className="p-4 sm:p-5">
            <p className="text-pretty text-body leading-6 text-charcoal">
              W&nbsp;pewnej hodowli rasowy kocur kosztuje {X} złotych, a&nbsp;rasowa kotka kosztuje {Y} złotych. Janek kupił z&nbsp;tej hodowli rasowego kocura ze zniżką 40% oraz rasową kotkę ze zniżką 20%.
            </p>
            <p className="mt-3 text-pretty text-body font-semibold leading-6 text-charcoal">Które wyrażenie poprawnie opisuje, ile złotych zapłacił Janek za te koty? Wybierz właściwą odpowiedź spośród podanych.</p>
            <ul className="mt-4 grid grid-cols-2 gap-2">
              {CHOICES.map(([a, b], index) => (
                <li key={index} className="flex h-10 items-center gap-2.5 rounded-lg border border-ash px-3 text-body text-charcoal">
                  <span className="font-medium text-fog">{"ABCD"[index]}</span>
                  <span className="whitespace-nowrap">
                    {a}
                    {X} + {b}
                    {Y}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-fog">Źródło: CKE, egzamin ósmoklasisty z matematyki, maj 2026, zadanie 5</p>
          </div>
          <div className={cn("rounded-b-2xl border-t border-ash bg-canvas-muted p-4 sm:p-5")}>
            <TaskTutor />
          </div>
        </Window>
      </div>
    </section>
  );
}
