import { cn } from "@/lib/cn";

const tints = [
  "bg-soft-blue text-electric-blue",
  "bg-soft-mint text-[#166534] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]",
  "bg-soft-violet text-lavender",
  "bg-paper-mist text-steel",
];

/**
 * Initials avatar on a soft tinted disc — no stock photography (DESIGN.md).
 *
 * `fill` takes the size of its parent, for slots sized by their container
 * (a square photo well in a fixed-height card); `square` swaps the disc for
 * the reference's 6px-radius tile.
 */
export function Avatar({
  name,
  size = "md",
  square = false,
  className,
}: {
  name: string;
  size?: "xs" | "sm" | "rail" | "md" | "lg" | "xl" | "2xl" | "fill";
  square?: boolean;
  className?: string;
}) {
  const label = name.trim();
  const initials = label
    .split(/\s+/)
    .map((part) => part[0] ?? "")
    .slice(0, 2)
    .join("")
    .toUpperCase();
  // An empty name keeps the circle in the first tint, never charCodeAt(0)'s NaN.
  const tint = tints[label ? (label.charCodeAt(0) + label.length) % tints.length : 0];
  const sizes = {
    xs: "size-5 text-[8px]",
    sm: "size-6 text-[9px]",
    /** The dashboard rail's 28px disc (dub's avatar in the same slot). */
    rail: "size-7 text-[10px]",
    md: "size-8 text-[11px]",
    lg: "size-10 text-[13px]",
    xl: "size-11 text-[14px]",
    /** The onboarding's finish (dub's 96px workspace logo). */
    "2xl": "size-24 text-[28px]",
    fill: "size-full text-[15px]",
  } as const;

  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center font-semibold",
        square ? "rounded-inputs" : "rounded-full",
        sizes[size],
        tint,
        className,
      )}
    >
      {initials}
    </span>
  );
}
