import { cn } from "@/lib/cn";

/*
 * The passkey announcement's band light and dots, shared with the onboarding's own bands. On their own (2c, 2 Dec 2026),
 * so the onboarding doesn't compile the announcement's modal (and the training builder behind it).
 */

/** The announcement band's light: blue into indigo and lavender, lit from the top left. Shared with the onboarding's own bands. */
export const ANNOUNCEMENT_LIGHT =
  "radial-gradient(60% 90% at 12% 18%, rgba(255,255,255,0.85), transparent 60%), radial-gradient(45% 70% at 92% 8%, rgba(237,233,254,0.9), transparent 70%), radial-gradient(70% 60% at 70% 100%, rgba(167,139,250,0.75), transparent 70%), linear-gradient(118deg, #c7d2fe 0%, #818cf8 30%, #4f46e5 52%, #6d28d9 70%, #a78bfa 88%, #ddd6fe 100%)";

/** A still 4px field of white points over the light. */
export function AnnouncementDots({ className }: { className?: string }) {
  return <div aria-hidden className={cn("absolute inset-0 opacity-50 [background-image:radial-gradient(rgba(255,255,255,0.9)_0.6px,transparent_0.9px)] [background-size:4px_4px]", className)} />;
}
