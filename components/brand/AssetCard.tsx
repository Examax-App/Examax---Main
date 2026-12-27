import { Download } from "lucide-react";
import { BRAND_MARK_PATHS } from "@/components/ui/BrandMark";
import { LETTER_PATHS, WORDMARK } from "@/components/brand/outline";
import { BLACK_MARK_PATHS } from "@/lib/brand";
import { cn } from "@/lib/cn";

/** What a colour card shows over its corner: the action's name on hover or keyboard focus, and only its icon on a phone. */
export const CORNER = cn(
  "pointer-events-none absolute bottom-4 right-4 flex size-10 items-center justify-center gap-2 rounded-buttons border text-body leading-5 transition-opacity duration-150",
  "sm:h-[34px] sm:w-auto sm:px-3 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-visible:opacity-100",
);
export const CORNER_LIGHT = "border-ash bg-white text-charcoal";
export const CORNER_DARK = "border-white/15 bg-black text-white";

/** A soft wash of the product's accents, for a light card and for a dark one. */
const WASH = {
  light:
    "bg-white [background-image:radial-gradient(60%_80%_at_0%_30%,rgba(37,99,235,0.09),transparent),radial-gradient(55%_75%_at_100%_0%,rgba(124,58,237,0.08),transparent),radial-gradient(60%_60%_at_70%_100%,rgba(22,163,74,0.08),transparent)]",
  dark: "bg-black [background-image:radial-gradient(60%_80%_at_0%_30%,rgba(37,99,235,0.24),transparent),radial-gradient(55%_75%_at_100%_0%,rgba(124,58,237,0.22),transparent),radial-gradient(60%_60%_at_70%_100%,rgba(22,163,74,0.16),transparent)]",
};

const ART = {
  wordmark: { box: `0 0 ${WORDMARK.width} ${WORDMARK.height}`, paths: [...BRAND_MARK_PATHS, ...LETTER_PATHS], className: "h-8" },
  mark: { box: "0 0 224 202", paths: BRAND_MARK_PATHS, className: "h-[60px]" },
};

/** One version of the logo on its ground, with its download button. The card itself does nothing. */
export function AssetCard({ art, dark = false, href, label }: { art: keyof typeof ART; dark?: boolean; href: string; label: string }) {
  const { box, className } = ART[art];
  const paths = art === "mark" && !dark ? BLACK_MARK_PATHS : ART[art].paths;
  return (
    <div
      className={cn("relative flex h-60 items-center justify-center overflow-hidden rounded-cards border", dark ? "border-black text-white" : "border-ash text-black", WASH[dark ? "dark" : "light"])}
    >
      <svg viewBox={box} fill="currentColor" aria-hidden className={className}>
        {paths.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
      <DownloadButton href={href} label={label} dark={dark} />
    </div>
  );
}

/** "Pobierz", always in the bottom right corner of what it downloads. `label` names the file for a screen reader; `compact` leaves only the icon on a phone, where the picture is small. */
export function DownloadButton({ href, label, dark = false, compact = false }: { href: string; label: string; dark?: boolean; compact?: boolean }) {
  return (
    <a
      href={href}
      download
      aria-label={label}
      className={cn(
        "focus-ring absolute flex h-10 items-center gap-2 rounded-buttons border px-3 text-body leading-5 transition-colors sm:h-[34px]",
        compact ? "bottom-2 right-2 max-sm:w-10 max-sm:justify-center max-sm:px-0 sm:bottom-4 sm:right-4" : "bottom-4 right-4",
        dark ? cn(CORNER_DARK, "hover:border-white/30 hover:bg-[#171717]") : cn(CORNER_LIGHT, "hover:border-silver hover:bg-paper-mist"),
      )}
    >
      <Download className="size-4" strokeWidth={1.75} aria-hidden />
      <span className={cn(compact && "max-sm:hidden")}>Pobierz</span>
    </a>
  );
}
