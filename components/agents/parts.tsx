import { ArrowUp, Plus } from "lucide-react";
import { cn } from "@/lib/cn";

/** Keeps Polish short words (a, i, w, z, na, do…) with the word after them. */
export const glue = (text: string) => text.replace(/(?<=^|\s)(a|i|o|u|w|z|bez|na|do|od|po|za|ze|we|to|Ty)\s/gi, "$1\u00a0");

/** The page's headings, 36px as on Dub's SDK pages. */
export const H2 = "font-satoshi text-3xl font-medium text-balance text-charcoal sm:text-4xl";

/** A window: three circles, a grey title in the middle, one control on the right, and a soft grey ring around it. */
export function Window({ title, control, className, children }: { title: string; control?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex min-w-0 flex-col rounded-2xl border border-black/20 bg-white bg-clip-padding ring-4 ring-black/10", className)}>
      <div className="flex h-12 shrink-0 items-center border-b border-ash px-4 lg:grid lg:grid-cols-[1fr_auto_1fr]">
        <span aria-hidden className="hidden gap-2 lg:flex">
          {[0, 1, 2].map((dot) => (
            <span key={dot} className="size-2 rounded-full border border-steel" />
          ))}
        </span>
        <p className="text-body text-steel">{title}</p>
        <span className="ml-auto flex">{control}</span>
      </div>
      {children}
    </div>
  );
}

export function PlanChip({ children }: { children: string }) {
  return <span className="inline-flex h-5 shrink-0 items-center rounded-md border border-ash bg-white px-1.5 text-xs font-medium text-steel">{children}</span>;
}

/** The app's small fact chip (10 zadań, Średni, Nauka). */
export function Fact({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex h-5 items-center rounded-md bg-paper-mist px-1.5 text-xs tabular-nums text-steel">{children}</span>;
}

/** What the student wrote, as the app's conversation shows it. */
export function Bubble({ className, children }: { className?: string; children: React.ReactNode }) {
  return <p className={cn("ml-auto w-fit max-w-[85%] text-pretty rounded-[18px] bg-charcoal px-3.5 py-2 text-body leading-5 text-white", className)}>{children}</p>;
}

/** The app's message field, drawn: what is being typed over its two keys. */
export function Field({ typing }: { typing?: React.ReactNode }) {
  return (
    <div aria-hidden className="select-none rounded-[14px] border border-ash bg-white p-1.5 shadow-subtle">
      <p className={cn("min-h-[46px] px-2 pt-1.5 text-body leading-5", typing ? "text-charcoal" : "text-fog")}>{typing ?? "Zapytaj o cokolwiek"}</p>
      <div className="flex items-center justify-between">
        <span className="grid size-8 place-items-center text-steel">
          <Plus className="size-4" strokeWidth={2} />
        </span>
        <span className={cn("grid size-8 place-items-center rounded-full transition-colors duration-200", typing ? "bg-charcoal text-white" : "bg-paper-mist text-fog")}>
          <ArrowUp className="size-4" strokeWidth={2} />
        </span>
      </div>
    </div>
  );
}

/** Pieces laid one on another in one cell, which is as tall as the tallest: a change never moves what is around it. */
export function Layers({ items, className }: { items: Array<{ key: string; on: boolean; node: React.ReactNode }>; className?: string }) {
  return (
    <div className={cn("grid", className)}>
      {items.map((item) => (
        <div key={item.key} className={cn("min-w-0 [grid-area:1/1]", item.on ? null : "invisible")}>
          {item.node}
        </div>
      ))}
    </div>
  );
}

/** A card in a reply, as the app's conversation draws it: a title over a white body. */
export function ReplyCard({ title, plan, children }: { title: string; plan?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col rounded-2xl bg-paper-mist p-2">
      <p className="flex items-center justify-between gap-2 px-1.5 pb-2 pt-0.5 text-[13px] font-semibold text-charcoal">
        {title}
        {plan}
      </p>
      <div className="flex flex-1 flex-col justify-center overflow-hidden rounded-xl border border-ash bg-white">{children}</div>
    </div>
  );
}

/** y = x² − 4x + 3 as the tutor draws it: thin grey axes, one blue line. */
export function Parabola({ className }: { className?: string }) {
  const x = (value: number) => 20 + (value + 1) * 46;
  const y = (value: number) => 16 + (4 - value) * 22;
  const curve = Array.from({ length: 53 }, (_, step) => {
    const at = -0.24 + step * 0.0862;
    return `${step ? "L" : "M"}${x(at).toFixed(1)} ${y(at * at - 4 * at + 3).toFixed(1)}`;
  }).join("");
  return (
    <svg viewBox="0 0 320 150" role="img" aria-label="Wykres funkcji y = x² − 4x + 3 z miejscami zerowymi 1 i 3 oraz wierzchołkiem W" className={cn("block h-auto w-full", className)}>
      <g stroke="var(--color-ash)" strokeWidth={0.75}>
        {[-1, 0, 1, 2, 3, 4, 5].map((tick) => (
          <path key={tick} d={`M${x(tick)} 10V144`} />
        ))}
        {[-1, 1, 2, 3, 4].map((tick) => (
          <path key={tick} d={`M14 ${y(tick)}H306`} />
        ))}
      </g>
      <g fill="none" stroke="var(--color-fog)" strokeWidth={1.25} strokeLinecap="round" strokeLinejoin="round">
        <path d={`M14 ${y(0)}H312m-6-4l6 4l-6 4`} />
        <path d={`M${x(0)} 144V8m-4 6l4-6l4 6`} />
      </g>
      <path d={curve} fill="none" stroke="var(--color-electric-blue)" strokeWidth={2} strokeLinecap="round" />
      <path d={`M${x(2)} ${y(4)}V${y(-1)}`} stroke="var(--color-electric-blue)" strokeWidth={1.25} strokeDasharray="4 4" opacity={0.6} />
      <g fill="var(--color-electric-blue)">
        <circle cx={x(1)} cy={y(0)} r={3.5} />
        <circle cx={x(3)} cy={y(0)} r={3.5} />
        <circle cx={x(2)} cy={y(-1)} r={3.5} />
      </g>
      <g className="fill-charcoal font-sans text-[12px] tabular-nums">
        <text x={x(1) - 13} y={y(0) + 15}>1</text>
        <text x={x(3) + 7} y={y(0) + 15}>3</text>
        <text x={x(2)} y={y(-1) + 16} textAnchor="middle">W</text>
      </g>
    </svg>
  );
}
