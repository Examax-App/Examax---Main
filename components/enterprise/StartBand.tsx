import { BadgePercent, BookMarked, FileText, GraduationCap, Languages, PencilLine, Route, Sigma, Sparkles, Timer } from "lucide-react";
import { Stage } from "@/components/enterprise/Stage";
import { POP, after } from "@/components/enterprise/pieces";
import { Button } from "@/components/ui/Button";
import Link from "@/components/ui/Link";
import { cn } from "@/lib/cn";
import { prefetchFor } from "@/lib/routes";

/** Places on the 80px grid, counted from the picture's top left corner. */
const TILES = [
  { icon: Sigma, x: 4, y: 0, fill: "from-[#525252] to-[#262626]" },
  { icon: Timer, x: 0, y: 1, fill: "from-[#fb923c] to-[#ea580c]" },
  { icon: Languages, x: 2, y: 1, fill: "from-[#a78bfa] to-[#7c3aed]" },
  { icon: BookMarked, x: 6, y: 1, fill: "from-[#4ade80] to-[#16a34a]" },
  { icon: PencilLine, x: 1, y: 2, fill: "from-[#0f766e] to-[#134e4a]" },
  { icon: Route, x: 4, y: 2, fill: "from-[#38bdf8] to-[#0284c7]" },
  { icon: Sparkles, x: 3, y: 3, fill: "from-[#facc15] to-[#ca8a04]" },
  { icon: BadgePercent, x: 1, y: 4, fill: "from-[#60a5fa] to-[#2563eb]" },
  { icon: FileText, x: 5, y: 4, fill: "from-[#818cf8] to-[#4338ca]" },
];

const SUBJECTS = [
  { icon: Sigma, name: "Matematyka", href: "/math", fill: "from-[#60a5fa] to-[#1d4ed8]" },
  { icon: BookMarked, name: "Język polski", href: "/polish", fill: "from-[#4ade80] to-[#15803d]" },
  { icon: Languages, name: "Język angielski", href: "/english", fill: "from-[#a78bfa] to-[#6d28d9]" },
];

const TILE = "grid size-20 place-items-center rounded-[22px] border border-black/10 bg-gradient-to-b text-white shadow-md ring-1 ring-inset ring-white/25";

export function StartBand() {
  return (
    <section aria-labelledby="start-heading" className="relative overflow-clip border-b border-ash bg-paper-mist px-4">
      <div className="relative mx-auto grid max-w-[var(--page-max-width)] border-x border-ash lg:h-[546px] lg:grid-cols-2">
        <div className="relative z-10 flex flex-col px-5 pb-4 pt-12 sm:px-10 lg:pb-9">
          <h2 id="start-heading" className="font-satoshi text-3xl font-medium leading-[1.05] text-charcoal sm:text-[40px]">
            Wszystko zaczyna się <br />
            od pierwszego zadania
          </h2>
          <p className="mt-3 text-body-lg text-steel sm:text-body-xl">
            Matematyka, język polski i{"\u00a0"}język angielski <br className="hidden sm:block" />
            w{"\u00a0"}jednym miejscu.
          </p>
          <Button href="#kontakt" className="mt-8 w-fit">
            Napisz do nas
          </Button>
          <div className="mt-10 lg:mt-auto lg:max-w-[440px]">
            <p className="text-body font-medium text-steel">Przedmioty</p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {SUBJECTS.map((subject) => (
                <li key={subject.name}>
                  <Link
                    href={subject.href}
                    prefetch={prefetchFor(subject.href)}
                    className="focus-ring flex items-center gap-2 rounded-[14px] border border-ash bg-white p-1 pr-3 text-body-sm font-medium text-charcoal shadow-subtle transition-shadow hover:ring-4 hover:ring-ash"
                  >
                    <span className={cn("grid size-9 place-items-center rounded-[10px] bg-gradient-to-br text-white", subject.fill)}>
                      <subject.icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
                    </span>
                    {subject.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="relative h-[300px] overflow-hidden lg:absolute lg:inset-y-0 lg:left-[518px] lg:h-auto lg:w-[640px]">
          <Stage className="group/stage absolute left-1/2 top-3 h-[490px] w-[560px] origin-top -translate-x-1/2 scale-[0.58] select-none sm:scale-[0.6] lg:left-0 lg:top-[36px] lg:translate-x-0 lg:scale-100">
            <span
              className="absolute -inset-x-20 -inset-y-[80px] [mask-image:radial-gradient(closest-side,#000_40%,transparent)]"
              style={{ backgroundImage: "linear-gradient(to right, rgb(0 0 0 / 0.07) 1px, transparent 1px), linear-gradient(to bottom, rgb(0 0 0 / 0.07) 1px, transparent 1px)", backgroundSize: "80px 80px" }}
            />
            {TILES.map((tile, index) => (
              <span key={index} className="absolute" style={{ left: tile.x * 80, top: tile.y * 80 }}>
                <span className={cn(TILE, tile.fill, POP)} style={after(index * 70)}>
                  <tile.icon className="size-9" strokeWidth={1.75} />
                </span>
              </span>
            ))}
            {/* The school's own tile, settling into the place left for it. */}
            <span className="absolute left-[240px] top-[400px]">
              <span className="absolute inset-0.5 rounded-[22px] border-2 border-dashed border-pebble" />
              <span className={cn(TILE, "relative from-[#404040] to-black transition-transform delay-700 duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)] group-data-[stage=wait]/stage:translate-x-10 group-data-[stage=wait]/stage:-translate-y-5 group-data-[stage=wait]/stage:rotate-12")}>
                <GraduationCap className="size-9" strokeWidth={1.75} />
              </span>
              <span className="absolute left-[92px] top-6 whitespace-nowrap rounded-full bg-white px-4 py-1.5 text-body font-medium text-slate shadow-md max-lg:text-subheading">Twoja szkoła</span>
            </span>
          </Stage>
        </div>
      </div>
    </section>
  );
}
