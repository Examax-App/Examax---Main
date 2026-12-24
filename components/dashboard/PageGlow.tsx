import { cn } from "@/lib/cn";

/*
 * The light behind the panel's focus pages (the onboarding, a session, a sitting, the reports): a faint 60px grid that
 * fades out down the page, and a band of colour above the top edge, of which only the glow is seen. The plan columns
 * carry the same light, wider and softer. A page about one subject takes that subject's colour alone.
 */

/** Our own colours in the order they cross the page: sapphire, tangerine, lime, green, brand blue, sky. */
const COLOURS = ["#1e2fc4", "#ee7a45", "#d5dc98", "#5f8a56", "#2563eb", "#9cc3fd"];

/** The band's paint: the colours evenly across it, clear at both ends; one colour is strongest left of the middle. */
const paint = (colours: string[]) => `linear-gradient(90deg, transparent, ${colours.join(", ")}, transparent)`;
const alone = (colour: string) => [`${colour}5c`, colour, `${colour}d9`, `${colour}4d`];

/** Two bands over each other, the second mirrored, drifting apart and back, so where they overlap the colour changes. */
export function GlowBands({ tint, strength, className }: { tint?: string; /** Opacity of the first and the second band. */ strength: [number, number]; className: string }) {
  const colours = tint ? alone(tint) : COLOURS;
  return [colours, [...colours].reverse()].map((order, index) => (
    <span key={index} className={cn("absolute block origin-top will-change-transform motion-reduce:animate-none", index ? "animate-aurora-reverse" : "animate-aurora", className)} style={{ backgroundImage: paint(order), opacity: strength[index] }} />
  ));
}

/** `tint` (#rrggbb) for a page in one colour. */
export function PageGlow({ tint, className }: { tint?: string; className?: string }) {
  return (
    <div className={cn("pointer-events-none absolute inset-x-0 top-0 h-20", className)} style={{ maskImage: "linear-gradient(#000, transparent), linear-gradient(90deg, transparent, #000 15% 85%, transparent)", maskComposite: "intersect" }}>
      <GlowBands tint={tint} strength={[1, 0.5]} className="-inset-x-[20%] -top-10 h-7 blur-[28px]" />
    </div>
  );
}

const LINE = "color-mix(in srgb, var(--color-ash) 50%, transparent) 1px, transparent 1px";

export function PageGrid({ className }: { className?: string }) {
  return (
    <div
      className={cn("pointer-events-none absolute inset-y-0 left-[calc(50%-600px)] w-[1200px]", className)}
      style={{
        background: `linear-gradient(${LINE}) 0 -1px / 60px 60px, linear-gradient(90deg, ${LINE}) 0 0 / 60px 60px`,
        maskImage: "linear-gradient(#000, transparent 320px), linear-gradient(90deg, transparent, #000 5% 95%, transparent)",
        maskComposite: "intersect",
      }}
    />
  );
}
