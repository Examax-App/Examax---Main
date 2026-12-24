"use client";

import { usePathname } from "next/navigation";
import { PageContent } from "@/components/dashboard/ui";
import { SKELETON_BAR } from "@/components/dashboard/DashboardSkeleton";
import { cn } from "@/lib/cn";

/*
 * Ustawienia's loading screen (E9b): the page's real title in its real header (PageContent), then the page's own
 * first shape at the loaded page's geometry, so nothing moves when it arrives: the frosted hero card on Ogólne and
 * Subskrypcja, the group cards (a header row, then rows of an outlined 36px circle, two text lines and a switch) on
 * Powiadomienia and the rest. Invisible for the first 180ms, then a 150ms fade; the bars breathe softly over 1.6s,
 * still with reduced motion.
 */

const TITLES: Record<string, string> = {
  "": "Ogólne",
  security: "Bezpieczeństwo",
  notifications: "Powiadomienia",
  appearance: "Wygląd",
  exam: "Profile egzaminów",
  learning: "Preferencje nauki",
  privacy: "Prywatność i dane",
  billing: "Subskrypcja",
  upgrade: "Ulepsz plan",
};

const BAR = cn(SKELETON_BAR, "motion-safe:animate-pulse [animation-duration:1.6s]");

/** A bar centred in a box of one text line's height, so a row is as tall as its loaded text. */
function Line({ box, bar }: { box: string; bar: string }) {
  return (
    <span className={cn("flex items-center", box)}>
      <span className={cn(BAR, "block", bar)} />
    </span>
  );
}

/** The frosted hero's card without its wash: the title (text-xl), the grey line, and on Ogólne the photo button. */
function HeroCard({ tall }: { tall: boolean }) {
  return (
    <section className={cn("relative mb-6 overflow-hidden rounded-cards border border-ash bg-white", tall && "min-h-44")}>
      <div className={cn("relative flex flex-col justify-center px-6 py-7 sm:px-8", tall && "min-h-44")}>
        <Line box="h-7" bar="h-5 w-56" />
        <Line box="mt-1 h-5" bar="h-3 w-40" />
        {tall ? <span className={cn(BAR, "mt-5 block h-8 w-36 rounded-lg")} /> : null}
      </div>
    </section>
  );
}

/** One group card as Powiadomienia draws it: the header row, then its rows. `switches` puts the two columns' pills in. */
function GroupCard({ rows, switches }: { rows: number; switches: boolean }) {
  return (
    <section className="overflow-hidden rounded-cards border border-ash bg-white">
      <div className="grid grid-cols-[minmax(0,1fr)_56px_56px] items-center border-b border-ash px-5 py-3">
        <Line box="h-6" bar="h-4 w-32" />
      </div>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="border-b border-ash/70 last:border-b-0">
          <div className="grid grid-cols-[minmax(0,1fr)_56px_56px] items-center px-5 py-4">
            <span className="flex min-w-0 items-center gap-3.5">
              <span aria-hidden className="size-9 shrink-0 rounded-full border border-ash" />
              <span className="min-w-0 flex-1">
                <Line box="h-5" bar="h-3 w-36" />
                <Line box="h-5" bar="h-3 w-64 max-w-full" />
              </span>
            </span>
            {switches ? <span className={cn(BAR, "mx-auto block h-5 w-9 rounded-full")} /> : <span />}
            <span className={cn(BAR, "mx-auto block h-5 w-9 rounded-full")} />
          </div>
        </div>
      ))}
    </section>
  );
}

export function SettingsSkeleton() {
  const page = (usePathname() ?? "").replace(/^\/dashboard\/settings\/?/, "").split("/")[0];
  const title = TITLES[page] ?? "Ustawienia";
  const hero = page === "" || page === "billing";
  return (
    <div aria-busy="true" aria-label="Wczytywanie" className="h-full">
      <PageContent title={title} wide={page === "billing" || page === "upgrade"}>
        {/* Nothing for the first 180ms (a quick load never flashes it), then a 150ms fade. */}
        <div className="[animation:fade-in_150ms_ease-out_180ms_both]">
          {hero ? (
            <HeroCard tall={page === ""} />
          ) : (
            <div className="flex flex-col gap-6">
              <GroupCard rows={1} switches={page === "notifications"} />
              <GroupCard rows={3} switches={page === "notifications"} />
            </div>
          )}
          {hero ? <GroupCard rows={2} switches={false} /> : null}
        </div>
      </PageContent>
    </div>
  );
}
