import { Timer } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AccentTile } from "@/components/ui/FeaturePill";
import { GridPattern } from "@/components/training/GridPattern";
import { HeroDrawing } from "@/components/simulation/HeroDrawing";
import { WorkingCard, WorkingGraph } from "@/components/simulation/HeroWorking";

/* ---------------------------------------------------------------------------
 * The /simulation hero (27 Dec 2026): the /progress hero's frame (grid,
 * column edges, a 15% sweep, here in the simulation's lavender), and in it a
 * task of the May 2025 maths paper being solved by hand: the working on a
 * card, its graph along the foot of the header, and three pens to write with.
 *
 * From 1112px the copy and the card share one grid row, so they line up by
 * themselves: the pill with the card's top, the buttons with the foot of the
 * tools (or of the card, where there is no mouse and so no tools). Narrower,
 * the card follows the copy and the graph and the tools are left out.
 *
 * Layers: graph, card, drawing (HeroDrawing), then the copy, which lets the
 * pointer through to the drawing everywhere but on its links. The right
 * column must stay unpositioned: the drawing is placed against the frame.
 * ------------------------------------------------------------------------- */

export function SimulationHero() {
  return (
    <section aria-labelledby="simulation-heading" className="relative overflow-clip border-b border-ash bg-white px-4">
      <div className="relative z-0 mx-auto max-w-[var(--page-max-width)] px-4 pb-12 pt-16 sm:px-12 sm:pt-20 min-[69.5rem]:pb-[325px] min-[69.5rem]:[@media(hover:hover)]:pb-[279px]">
        {/* The column's edges, fading in as they come down */}
        <div aria-hidden className="pointer-events-none absolute inset-0 border-x border-ash [mask-image:linear-gradient(transparent,black)]" />

        {/* The grid: one field across the column and two wings beyond it */}
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-1/2 w-[1800px] -translate-x-1/2 opacity-80 [mask-image:linear-gradient(transparent,black)]">
          <div className="absolute inset-x-[360px] inset-y-0">
            <GridPattern id="simulation-grid-left" className="bottom-0 right-full h-[600px] w-[360px] text-ash/60 [mask-image:linear-gradient(90deg,transparent,black)]" />
            <GridPattern id="simulation-grid-right" className="bottom-0 left-full h-[600px] w-[360px] text-ash/60 [mask-image:linear-gradient(270deg,transparent,black)]" />
          </div>
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-x-px inset-y-0 overflow-hidden opacity-80 [mask-image:linear-gradient(transparent,black)]">
          <GridPattern id="simulation-grid" className="bottom-0 left-1/2 h-[600px] w-[var(--page-max-width)] -translate-x-1/2 text-ash/60" />
        </div>

        {/* The sweep: a wash at 15%, in the simulation's lavender */}
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -left-1/4 top-0 h-full w-[150%] opacity-15">
            <div className="size-full bg-[linear-gradient(90deg,#C4B5FD,#7C3AED,#93C5FD)] [mask-image:linear-gradient(transparent_25%,black)]" />
          </div>
        </div>

        <WorkingGraph className="hidden min-[69.5rem]:block" />

        <div className="grid grid-cols-1 gap-y-10 min-[69.5rem]:grid-cols-[minmax(0,1fr)_312px] min-[69.5rem]:gap-x-3">
          <div className="pointer-events-none relative z-[2] flex flex-col items-start justify-between gap-y-8 sm:items-center sm:text-center min-[69.5rem]:items-start min-[69.5rem]:gap-y-4 min-[69.5rem]:text-left">
            <div className="flex flex-col items-start sm:items-center md:-mx-6 min-[69.5rem]:mx-0 min-[69.5rem]:items-start">
              <span
                className="animate-slide-up-fade flex w-fit items-center gap-2 rounded-full border border-ash bg-white px-3 py-1.5 text-xs font-medium leading-tight text-steel"
                style={{ "--offset": "10px" } as React.CSSProperties}
              >
                <AccentTile icon={Timer} accent="lavender" size="xs" />
                Symulacja egzaminu
              </span>
              <h1
                id="simulation-heading"
                className="animate-slide-up-fade mt-5 text-balance font-satoshi text-4xl font-medium text-charcoal md:text-5xl md:leading-[1.15] min-[69.5rem]:[@media(hover:hover)]:mt-8"
                style={{ "--offset": "20px", "--delay": "100ms" } as React.CSSProperties}
              >
                Sprawdź się, zanim nadejdzie prawdziwy egzamin
              </h1>
              <p
                className="animate-slide-up-fade mt-5 text-base text-steel sm:text-xl min-[69.5rem]:[@media(hover:hover)]:mt-7"
                style={{ "--offset": "10px", "--delay": "200ms" } as React.CSSProperties}
              >
                Pełny arkusz w&nbsp;oficjalnym czasie CKE. <br className="hidden sm:block" />
                Wynik i&nbsp;raport dostajesz zaraz po oddaniu.
              </p>
            </div>
            <div
              className="animate-slide-up-fade pointer-events-auto flex flex-wrap gap-2 sm:gap-4"
              style={{ "--offset": "5px", "--delay": "300ms" } as React.CSSProperties}
            >
              <Button href="/signup" variant="primary">
                Zacznij za darmo
              </Button>
              <Button href="/pricing" variant="outline">
                Zobacz cennik
              </Button>
            </div>
          </div>

          <div className="flex w-full max-w-[400px] flex-col gap-1 sm:mx-auto min-[69.5rem]:mx-0">
            <WorkingCard />
            <HeroDrawing />
          </div>
        </div>
      </div>
    </section>
  );
}
