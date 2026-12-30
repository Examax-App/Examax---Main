import { cn } from "@/lib/cn";

const WASH = {
  below: "radial-gradient(80% 85% at 50% 112%, TINT4d, TINT24 50%, transparent 82%)",
  corners: "radial-gradient(60% 65% at 100% 0%, TINT42, transparent 72%), radial-gradient(60% 65% at 0% 100%, TINT38, transparent 72%), radial-gradient(50% 50% at 55% 50%, TINT12, transparent 75%)",
  right: "radial-gradient(75% 80% at 108% 40%, TINT47, transparent 74%), radial-gradient(60% 50% at 70% 108%, TINT2e, transparent 72%)",
};
/** Where the light is, the grid shows. The rest is painted over in the ground's colour: a mask would do it too, but WebKit draws a masked layer again on every frame that something moves over it. */
const COVER = {
  below: "linear-gradient(to bottom, GROUND, transparent 45%)",
  corners: "radial-gradient(100% 100% at 50% 50%, transparent 40%, GROUND)",
  right: "linear-gradient(to right, GROUND, transparent 55%)",
};
export type FrostSide = keyof typeof WASH;

/** One hue's light (`tint`, #rrggbb) over our fine 28 px grid, for a box whose content rests on glass. `ground` is that box's own colour. */
export function Frost({ tint = "#2563eb", from = "below", ground = "#fff", className }: { tint?: string; from?: FrostSide; ground?: string; className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0", className)}>
      <div
        className="absolute inset-0 [background-size:auto,28px_28px,28px_28px]"
        style={{ backgroundImage: `${COVER[from].replace("GROUND", ground)}, linear-gradient(to right, ${tint}12 1px, transparent 1px), linear-gradient(to bottom, ${tint}12 1px, transparent 1px)` }}
      />
      <div className="absolute inset-0" style={{ backgroundImage: WASH[from].replaceAll("TINT", tint) }} />
    </div>
  );
}

/** What a pane of glass is made of. `blur` costs a layer: only where something shows through it, and at most three on one screen. */
export const GLASS = "border border-white/80 bg-white/60 shadow-[0_14px_36px_-18px_rgb(15_23_42/0.28),inset_0_1px_0_rgb(255_255_255/0.7)]";
export function Glass({ blur = false, className, children }: { blur?: boolean; className?: string; children: React.ReactNode }) {
  return <div className={cn("rounded-cards", GLASS, blur && "backdrop-blur-md", className)}>{children}</div>;
}
