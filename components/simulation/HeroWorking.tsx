import { Sigma } from "lucide-react";
import { AccentTile } from "@/components/ui/FeaturePill";
import { createHand, fractionWidth, type Stroke } from "@/components/simulation/handwriting";
import { cn } from "@/lib/cn";
import styles from "@/components/simulation/SimulationHero.module.css";

/*
 * What the hero's pen writes: Zadanie 10 of CKE's May 2025 basic maths paper,
 * 3(2x² + 1) < 11x, worked through on the card, then its graph along the foot
 * of the header, then the answer and its points. About seven seconds, once.
 */

/* The parabola, in the header's own px: symmetrical about the column's middle, its roots where it meets the axis. */
const WIDTH = 1080;
const TOP = 440;
const FOOT = 762;
const AXIS = 634;
const VERTEX = 684;
const STEEPNESS = 0.0008;
const MIDDLE = WIDTH / 2;
const REACH = Math.sqrt((VERTEX - AXIS) / STEEPNESS);
const ROOTS = [MIDDLE - REACH, MIDDLE + REACH];
const curve = (from: number, to: number, steps: number) =>
  Array.from({ length: steps + 1 }, (_, index) => {
    const x = from + ((to - from) * index) / steps;
    return `${x.toFixed(1)} ${(VERTEX - STEEPNESS * (x - MIDDLE) ** 2).toFixed(1)}`;
  }).join("L");

const LABEL = 1.05;

const hand = createHand(0.5);
const WORKING = [...hand.write("6x^2 - 11x + 3 < 0", 2, 12, 1.3), ...hand.write("Δ = 121 - 72 = 49", 2, 52, 1.3), ...hand.write("x_1 = {1/3} , x_2 = {3/2}", 2, 102, 1.3)];
const CURVE_AT = hand.wait(1.5);
const LABELS = ["{1/3}", "{3/2}"].flatMap((root, index) => hand.write(root, ROOTS[index] - fractionWidth(LABEL) / 2, AXIS + 30, LABEL));
const ANSWER = hand.write("x ∈ ({1/3} , {3/2})", 2, 18, 1.3);
const END = hand.wait(0);

function Strokes({ strokes }: { strokes: Stroke[] }) {
  return strokes.map((stroke, index) => (
    <path
      key={index}
      d={stroke.d}
      pathLength="1"
      transform={stroke.transform}
      strokeWidth={stroke.width}
      className={styles.stroke}
      style={{ animationDelay: `${stroke.delay}s`, animationDuration: `${stroke.duration}s` }}
    />
  ));
}

function Handwriting({ strokes, viewBox, className }: { strokes: Stroke[]; viewBox: string; className: string }) {
  return (
    <svg viewBox={viewBox} fill="none" stroke="#5b21b6" strokeLinecap="round" strokeLinejoin="round" className={cn("block overflow-visible", className)}>
      <Strokes strokes={strokes} />
    </svg>
  );
}

/** The task as it stands on the sheet, solved and marked. A picture: hidden from screen readers. */
export function WorkingCard() {
  return (
    <div
      aria-hidden
      className="animate-slide-up-fade relative rounded-lg border border-smoke bg-white text-left text-[13px] leading-[18px] text-slate"
      style={{ "--offset": "10px", "--delay": "200ms" } as React.CSSProperties}
    >
      <div className="m-1.5 flex items-center gap-2 rounded-[5px] border border-ash bg-paper-mist px-2 py-1.5">
        <AccentTile icon={Sigma} accent="lavender" size="xs" />
        <span className="font-medium">Matura 2025 · maj</span>
        <span className="ml-auto text-fog">matematyka</span>
      </div>
      <div className="px-3.5 pb-3.5 pt-2">
        <p className="font-medium text-charcoal">Zadanie 10. (0–2)</p>
        <p>
          Rozwiąż nierówność 3(2<i>x</i>² + 1) &lt; 11<i>x</i>.
        </p>
        <Handwriting strokes={WORKING} viewBox="0 0 280 132" className="mt-3 w-full" />
      </div>
      <div className="flex items-center justify-between border-t border-smoke px-3.5 py-[11px]">
        <Handwriting strokes={ANSWER} viewBox="0 0 170 48" className="w-[140px]" />
        <span className={cn("rounded-[5px] bg-soft-mint px-[7px] py-0.5 text-xs font-medium leading-[18px] text-[#166534]", styles.appear)} style={{ animationDelay: `${END}s` }}>
          2 / 2 pkt
        </span>
      </div>
    </div>
  );
}

/** The graph of the inequality along the header's foot: the part below the axis is the answer. */
export function WorkingGraph({ className }: { className?: string }) {
  const settled = { animationDelay: `${CURVE_AT + 1.3}s` };
  return (
    <svg
      aria-hidden
      viewBox={`0 ${TOP} ${WIDTH} ${FOOT - TOP}`}
      width={WIDTH}
      height={FOOT - TOP}
      fill="none"
      className={cn("pointer-events-none absolute bottom-0 left-1/2 max-w-none -translate-x-1/2 text-lavender", className)}
    >
      <defs>
        <linearGradient id="simulation-graph-curve" gradientUnits="userSpaceOnUse" x1="0" x2={WIDTH} y1="0" y2="0">
          <stop stopColor="currentColor" stopOpacity="0" />
          <stop offset=".22" stopColor="currentColor" />
          <stop offset=".78" stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="simulation-graph-axis" gradientUnits="userSpaceOnUse" x1="0" x2={WIDTH} y1="0" y2="0">
          <stop stopColor="#a78bfa" stopOpacity="0" />
          <stop offset=".25" stopColor="#a78bfa" />
          <stop offset=".75" stopColor="#a78bfa" />
          <stop offset="1" stopColor="#a78bfa" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`M${curve(ROOTS[0], ROOTS[1], 24)}Z`} fill="currentColor" fillOpacity=".13" className={styles.appear} style={settled} />
      <path d={`M0 ${AXIS}H${WIDTH}`} stroke="url(#simulation-graph-axis)" />
      <path
        d={`M${curve(0, WIDTH, 108)}`}
        pathLength="1"
        stroke="url(#simulation-graph-curve)"
        strokeWidth="2"
        strokeLinecap="round"
        className={styles.stroke}
        style={{ animationDelay: `${CURVE_AT}s`, animationDuration: "1.4s", animationTimingFunction: "ease-in-out" }}
      />
      <g stroke="#5b21b6" strokeLinecap="round" strokeLinejoin="round">
        <Strokes strokes={LABELS} />
      </g>
      <g className={cn("fill-white", styles.appear)} stroke="currentColor" strokeWidth="2" style={settled}>
        {ROOTS.map((x) => (
          <circle key={x} cx={x} cy={AXIS} r="4" />
        ))}
      </g>
    </svg>
  );
}
