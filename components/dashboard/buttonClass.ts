import { cn } from "@/lib/cn";

/*
 * The panel's button look as class strings, kept apart from components/dashboard/ui.tsx (which imports the shell)
 * so a page outside the panel (app/error.tsx, app/global-error.tsx) can wear it without the dashboard's store.
 * ui.tsx re-exports all of it; import from there inside the panel.
 */

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "glass";

const BUTTON_BASE =
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border outline-none transition-[background-color,border-color,box-shadow,color] duration-150 focus-visible:ring-2 focus-visible:ring-black/50 disabled:cursor-not-allowed";

/** The primary (ink) button in dark mode: a white fill with near-black text, so the one primary action per screen stays the brightest thing on it. Focus rings are untouched. */
export const INK_DARK =
  "[html[data-dashboard-theme=dark]_&]:border-[#ffffff] [html[data-dashboard-theme=dark]_&]:bg-[#ffffff] [html[data-dashboard-theme=dark]_&]:text-[#0a0a0a] [html[data-dashboard-theme=dark]_&]:shadow-none [html[data-dashboard-theme=dark]_&]:hover:not-disabled:border-[#e5e5e5] [html[data-dashboard-theme=dark]_&]:hover:not-disabled:bg-[#e5e5e5] [html[data-dashboard-theme=dark]_&]:hover:not-disabled:ring-[rgb(255_255_255/0.1)] [html[data-dashboard-theme=dark]_&]:disabled:border-ash [html[data-dashboard-theme=dark]_&]:disabled:bg-paper-mist [html[data-dashboard-theme=dark]_&]:disabled:text-silver [html[data-dashboard-theme=dark]_&]:disabled:shadow-none";

const BUTTON_VARIANT: Record<ButtonVariant, string> = {
  primary: `border-midnight-ink bg-midnight-ink text-white hover:bg-graphite hover:ring-4 hover:ring-ash disabled:border-ash disabled:bg-paper-mist disabled:text-silver disabled:ring-0 ${INK_DARK}`,
  secondary: "border-ash bg-white text-charcoal hover:bg-canvas-muted data-[state=open]:border-smoke data-[state=open]:ring-4 data-[state=open]:ring-ash disabled:bg-paper-mist disabled:text-silver",
  ghost: "border-transparent text-graphite hover:bg-charcoal/5",
  // Frosted glass, the chat composer's own pane: translucent white, blurred, a faint rim lit along its top and a soft lift.
  glass:
    "border-black/[0.08] bg-white/75 text-charcoal shadow-[0_1px_2px_rgb(0_0_0/0.04),0_8px_24px_-12px_rgb(0_0_0/0.18),inset_0_1px_0_rgb(255_255_255/0.9)] backdrop-blur-xl backdrop-saturate-150 hover:border-black/[0.14] hover:bg-white/95 disabled:bg-paper-mist disabled:text-silver disabled:shadow-none [html[data-dashboard-theme=dark]_&]:border-[rgb(255_255_255/0.1)] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.06)] [html[data-dashboard-theme=dark]_&]:shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] [html[data-dashboard-theme=dark]_&]:hover:bg-[rgb(255_255_255/0.1)]",
  danger: "border-alert-red bg-alert-red text-[#ffffff] hover:bg-[#b91c1c] hover:ring-4 hover:ring-[#fee2e2] [html[data-dashboard-theme=dark]_&]:hover:ring-[#dc2626]/25 disabled:border-ash disabled:bg-paper-mist disabled:text-silver disabled:ring-0",
};

/**
 * Heights and padding per size, kept in one map because `cn` only joins
 * classes: a second height passed in from outside would not win reliably.
 * `toolbar` is the 40px row of filters and search; `icon` its square "⋮";
 * `submit` dub's "Create link ↵", tight on the right around its return key.
 */
const BUTTON_SIZE = {
  xs: "h-7 px-2.5 text-xs",
  sm: "h-8 px-3 text-sm",
  md: "h-9 px-4 text-sm",
  lg: "h-10 px-4 text-sm",
  toolbar: "h-10 px-3 text-sm",
  icon: "size-10 text-sm",
  submit: "h-8 pl-2.5 pr-1.5 text-sm",
} as const;

export type ButtonSize = keyof typeof BUTTON_SIZE;

export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) {
  return cn(BUTTON_BASE, BUTTON_VARIANT[variant], BUTTON_SIZE[size], className);
}
