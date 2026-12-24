"use client";

import { PageGlow, PageGrid } from "@/components/dashboard/PageGlow";
import { BrandMark } from "@/components/ui/BrandMark";
import { cn } from "@/lib/cn";

/*
 * Examax's error screen, the look alone: the panel's faint grid and glow in the brand blue, the mark, one
 * heading, one line, then the actions. Shared by the panel's ErrorScreen and by the error pages outside it
 * (app/error.tsx, app/global-error.tsx), so it imports nothing of the dashboard's store, shell or session.
 * Theme follows the tokens: light by default, dark under html[data-dashboard-theme=dark].
 */

export function ErrorPage({ title, line, actions, children, className }: { title: string; line?: string; actions: React.ReactNode; children?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("relative isolate flex items-center justify-center overflow-hidden px-6 py-16", className)}>
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <PageGrid />
        <PageGlow tint="#2563eb" />
      </div>
      <div className="flex max-w-md flex-col items-center text-center">
        <span aria-hidden className="grid size-14 place-items-center rounded-2xl bg-[#0a0a0a] text-[#ffffff] shadow-[0_0_0_6px_var(--color-white),0_0_0_7px_var(--color-ash)]">
          <BrandMark className="h-5 w-auto" />
        </span>
        <h1 className="mt-8 text-balance text-2xl font-semibold tracking-[-0.01em] text-charcoal">{title}</h1>
        {line ? <p className="mt-2 text-pretty text-[15px] text-steel">{line}</p> : null}
        <div className="mt-7 flex w-full flex-col gap-2 sm:w-auto sm:flex-row">{actions}</div>
        {children}
      </div>
    </div>
  );
}
