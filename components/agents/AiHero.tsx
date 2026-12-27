import { ChevronRight } from "lucide-react";
import { Face } from "@/components/agents/Face";
import { glue } from "@/components/agents/parts";
import { Button } from "@/components/ui/Button";

/** The specks over the panel's lower half: x and y in percent, side in px. */
const SPECKS = [
  [6, 47, 3], [11, 58, 5], [15, 30, 4], [18, 24, 4], [2, 88, 5], [15, 74, 4], [32, 95, 5], [34, 86, 3], [41, 59, 4], [5, 95, 4], [24, 67, 3],
  [62, 61, 5], [78, 51, 4], [83, 53, 4], [93, 52, 5], [96, 51, 6], [89, 69, 5], [97, 72, 3], [91, 80, 5], [95, 92, 4], [81, 95, 5], [82, 22, 4], [98, 41, 3], [85, 42, 4],
];

/**
 * Laid out as Dub's SDK pages open: a tinted panel with round lower corners, the copy centred in it and one large app tile
 * standing on its lower edge. The tile is Korepetytor AI itself, looking where the pointer goes.
 */
export function AiHero() {
  return (
    <section aria-labelledby="agents-heading" className="px-3">
      <div className="relative mx-auto max-w-[1216px]">
        <div aria-hidden className="absolute inset-x-0 bottom-[120px] top-0 overflow-hidden rounded-b-[48px] border border-t-0 border-smoke [mask-image:linear-gradient(transparent,#000_60%)]">
          <div className="absolute inset-0 bg-[radial-gradient(55%_60%_at_18%_104%,rgb(250_204_21/0.2),transparent),radial-gradient(45%_62%_at_82%_104%,rgb(167_139_250/0.2),transparent),radial-gradient(60%_70%_at_50%_110%,rgb(253_230_138/0.16),transparent)]" />
          {SPECKS.map(([left, top, side], index) => (
            <span key={index} className="absolute rounded-[1px] bg-[#eab308]/45" style={{ left: `${left}%`, top: `${top}%`, width: side, height: side }} />
          ))}
        </div>

        <div className="relative flex flex-col items-center px-4 pt-20 text-center">
          <h1 id="agents-heading" className="font-satoshi text-[44px] font-medium leading-[1.1] text-charcoal sm:text-[60px] sm:leading-[69px]">
            Korepetytor AI
          </h1>
          <p className="mt-6 max-w-[512px] text-balance text-lg text-steel sm:mt-8 sm:text-xl sm:leading-7">{glue("Tłumaczy krok po kroku i układa naukę z zadań CKE. Zadania rozwiązujesz Ty.")}</p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-x-2 gap-y-3">
            <Button href="/signup">Zacznij za darmo</Button>
            <a href="#rozmowa" className="focus-ring group inline-flex h-9 items-center gap-1 rounded-full px-5 text-body text-charcoal">
              Zobacz rozmowę
              <ChevronRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" strokeWidth={2} aria-hidden />
            </a>
          </div>

          <div className="relative mt-[70px] grid size-[200px] place-items-center overflow-hidden rounded-[48px] border border-black/15 bg-white bg-clip-padding ring-4 ring-black/10 sm:size-[240px] sm:rounded-[56px]">
            <span aria-hidden className="absolute inset-0 bg-[radial-gradient(80%_70%_at_10%_0%,rgb(254_240_138/0.55),transparent),radial-gradient(80%_70%_at_100%_100%,rgb(196_181_253/0.45),transparent)]" />
            <Face size={136} follow />
          </div>
        </div>
      </div>
    </section>
  );
}
