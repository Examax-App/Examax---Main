import { Stage } from "@/components/enterprise/Stage";
import { Button } from "@/components/ui/Button";
import { Reveal } from "@/components/ui/Reveal";
import { cn } from "@/lib/cn";
import type { IconComponent } from "@/lib/icon";
import { SECTION_H2 } from "@/lib/type";

/*
 * What the sections of /enterprise share: the ruled band, the centred
 * heading, a cell (picture on top, then a title and a line) and the small
 * white cards the pictures are drawn with. The pictures repeat the app's own
 * words (lib/dashboard/engine.ts, TrainingBuilder, Sitting), so the page never
 * shows a label a student won't find.
 */

/** Keeps Polish short words (a, i, w, z, na, do…) with the word after them, never alone at a line's end. */
export const glue = (text: string) => text.replace(/(?<=^|\s)(a|i|o|u|w|z|bez|na|do)\s/gi, "$1\u00a0");

/** A full-width white band around the ruled 1080px column. */
export function Band({ id, labelledBy, className, children }: { id?: string; labelledBy: string; className?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={labelledBy} className="relative scroll-mt-14 overflow-clip border-b border-ash bg-white px-4">
      <div className={cn("relative mx-auto max-w-[var(--page-max-width)] border-x border-ash", className)}>{children}</div>
    </section>
  );
}

/** The band's heading. `lines` are its one or two lines. */
export function BandHeading({ id, lines, children, action }: { id: string; lines: [string] | [string, string]; children: string; action?: React.ReactNode }) {
  return (
    <Reveal className="flex flex-col items-center px-5 pb-10 pt-12 text-center sm:pb-[62px] sm:pt-24">
      <h2 id={id} className={cn("text-charcoal", SECTION_H2)}>
        {glue(lines[0])}
        {lines[1] ? (
          <>
            {" "}
            <br />
            {glue(lines[1])}
          </>
        ) : null}
      </h2>
      <p className="mt-3 max-w-[600px] text-balance text-body-lg text-fog sm:text-body-xl">{glue(children)}</p>
      {action ? <div className="mt-7">{action}</div> : null}
    </Reveal>
  );
}

/** Cells side by side, divided by hairlines; one under another on a phone. */
export function Cells({ columns, children }: { columns: 2 | 3; children: React.ReactNode }) {
  return (
    <div className={cn("grid grid-cols-1 divide-y divide-ash border-t border-ash", columns === 3 ? "lg:grid-cols-3 lg:divide-x lg:divide-y-0" : "md:grid-cols-2 md:divide-x md:divide-y-0")}>
      {children}
    </div>
  );
}

export function Cell({
  title,
  wide = false,
  link,
  picture,
  children,
}: {
  title: string;
  /** One of two across. Of three, a tablet shows the picture beside its text instead. */
  wide?: boolean;
  link?: { href: string; label: string };
  /** Drawn, not read: the text under it says the same. */
  picture: React.ReactNode;
  children: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-x-10 px-5 pb-7 pt-5 sm:p-8", wide ? null : "md:flex-row md:items-center lg:flex-col lg:items-stretch")}>
      <Stage className={cn("group/stage flex min-h-[230px] select-none items-center justify-center py-2 lg:h-[294px]", wide ? null : "md:w-[320px] md:shrink-0 lg:w-auto")}>
        {picture}
      </Stage>
      <div className={cn("mt-4 flex flex-col sm:mt-6", wide ? null : "md:mt-0 lg:mt-6")}>
        <h3 className="text-body-lg font-medium text-charcoal">{title}</h3>
        <p className="mt-2 max-w-[460px] text-pretty text-body text-fog">{glue(children)}</p>
        {link ? (
          <Button href={link.href} variant="outline" className="mt-6 w-fit">
            {link.label}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** A blue word in a drawn sentence: what the student picks. */
export function Pick({ children }: { children: React.ReactNode }) {
  return <span className="whitespace-nowrap rounded bg-soft-blue/60 px-1.5 py-0.5 font-medium text-[#1d4ed8]">{children}</span>;
}

/** The pictures' foot dissolves into the page. */
export const FADE_OUT = "[mask-image:linear-gradient(to_bottom,#000_68%,transparent)]";

/* ── Inside the pictures ─────────────────────────────────────────────────── */

const EASE = "transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]";
/** A part that arrives when its picture comes on screen (Stage.tsx); give it a transitionDelay. */
export const LATE = `${EASE} group-data-[stage=wait]/stage:translate-y-2 group-data-[stage=wait]/stage:opacity-0`;
/** A part that fades in where it stands, and one that fades away under it. */
export const FADE_IN = `${EASE} group-data-[stage=wait]/stage:opacity-0`;
export const AWAY = `${EASE} opacity-0 group-data-[stage=wait]/stage:opacity-100`;
/** A part that pops up from its centre. */
export const POP = `${EASE} group-data-[stage=wait]/stage:scale-50 group-data-[stage=wait]/stage:opacity-0`;
export const after = (ms: number) => ({ transitionDelay: `${ms}ms` });

export function Panel({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("w-full rounded-cards border border-ash bg-white shadow-subtle", className)}>{children}</div>;
}

const TONE = {
  neutral: "bg-paper-mist text-steel",
  amber: "bg-soft-amber text-[#b45309]",
  blue: "bg-soft-blue text-[#1d4ed8]",
  green: "bg-soft-mint text-[#15803d]",
} as const;

/** Says that a picture's results are made up, where they could be read as somebody's. */
export function SampleNote({ className }: { className?: string }) {
  return <span className={cn("block text-xs text-fog", className)}>Przykładowe dane</span>;
}

/** The app's status badge (components/dashboard/kit.tsx), in its light tones. */
export function Tag({ tone, icon: Icon, children }: { tone: keyof typeof TONE; icon?: IconComponent; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-xs font-medium", TONE[tone])}>
      {Icon ? <Icon className="size-3" strokeWidth={2.25} /> : null}
      {children}
    </span>
  );
}

/** A picture's button: looks like the app's, does nothing. */
export function DrawnButton({ secondary = false, className, children }: { secondary?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-buttons border px-3 text-body-sm font-medium", secondary ? "border-ash bg-white text-charcoal" : "border-midnight-ink bg-primary-action-fill text-white", className)}>
      {children}
    </span>
  );
}
