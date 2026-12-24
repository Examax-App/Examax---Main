"use client";

import Link from "next/link";
import NumberFlow, { continuous } from "@number-flow/react";
import { Loader2, Timer } from "lucide-react";
import { GlowBands } from "@/components/dashboard/PageGlow";
import { Button } from "@/components/dashboard/ui";
import { AccentTile, type Accent } from "@/components/ui/FeaturePill";
import type { IconComponent } from "@/lib/icon";
import { Tooltip } from "@/components/ui/Tooltip";
import { priceFor, type Plan } from "@/lib/pricing";
import { cn } from "@/lib/cn";

/*
 * The plan columns of the onboarding's "Wybierz swój plan" (dub's
 * pricingOnboarding), shared with Ustawienia › Subskrypcja › Plany so both
 * show one design: one joined table, the light following the tier, the
 * small dark "Polecany" pill, and the paid columns' "Includes …" strip.
 * `action` replaces the column's button where the account decides it.
 */

/** What a paid column's foot names — by default the simulations both paid plans have; the plans page gives each plan its own. */
export type Includes = { icon: IconComponent; accent: Accent; lead: string; strong: string; href: string };

export function PlanColumn({ plan, period, recommended, onPick, action, includes, busy = false, disabled = false }: { plan: Plan; period: "monthly" | "yearly"; recommended: boolean; onPick?: () => void; action?: React.ReactNode; includes?: Includes; /** Its checkout is opening (the onboarding, E4c). */ busy?: boolean; disabled?: boolean }) {
  const price = priceFor(plan, period === "yearly") ?? 0;
  const free = plan.monthly === 0;
  return (
    <section
      aria-label={`Plan ${plan.name}`}
      className={cn(
        "relative isolate grid grid-cols-1 grid-rows-[1fr_auto] overflow-hidden bg-white text-start",
        // Cards of their own on a phone; from 1024px one table: each column draws its top, bottom and left line, the last also its right.
        "max-lg:rounded-lg max-lg:ring-1 max-lg:ring-ash max-lg:ring-inset",
        "border-ash lg:border-y lg:border-l lg:first:rounded-s-lg lg:last:rounded-e-lg lg:last:border-r",
      )}
    >
      {free ? null : <ColumnGlow faint={plan.id === "pro"} />}
      <div className="flex flex-col gap-6 px-5 pb-3 pt-5">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-semibold text-graphite">{plan.name}</h2>
            {recommended ? <span className="w-fit whitespace-nowrap rounded-full bg-midnight-ink px-2 py-1.5 text-center text-[0.5rem] font-medium uppercase leading-none text-white">Polecany</span> : null}
          </div>
          <p className="mt-1">
            <NumberFlow value={price} locales="pl-PL" format={{ style: "currency", currency: "PLN", maximumFractionDigits: 0 }} className="text-base tabular-nums text-slate" plugins={[continuous]} />
            <span className="text-sm text-silver"> {free ? "na zawsze" : period === "yearly" ? "rocznie" : "miesięcznie"}</span>
          </p>
        </div>
        <p className="text-sm text-steel lg:min-h-15">{plan.description}</p>
        {action ?? (
          // One primary per screen (B16, 2026-11-20): the "Polecany" column's; the others are secondary.
          <Button size="lg" variant={recommended ? "primary" : "secondary"} className="w-full shadow-sm" onClick={onPick} disabled={disabled || busy} aria-busy={busy || undefined}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {free ? "Zacznij za darmo" : `Wybierz ${plan.name} ${period === "yearly" ? "rocznie" : "miesięcznie"}`}
          </Button>
        )}
        <div className="flex flex-col text-sm">
          <h3 className="mb-3 font-medium text-slate">{plan.featuresHeading}</h3>
          <ul className="flex flex-col gap-2.5 pb-3">
            {plan.features.map(({ icon: Icon, label, tip }) => (
              <li key={label} className="flex items-center gap-2 text-steel">
                <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                {tip ? (
                  // The tooltip's own trigger takes focus; the dotted underline shows only on hover or focus (B17).
                  <Tooltip content={tip} className="group">
                    <span className="decoration-dotted underline-offset-2 group-hover:underline group-focus-visible:underline">{label}</span>
                  </Tooltip>
                ) : (
                  <span>{label}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {free ? null : <IncludesStrip includes={includes} />}
    </section>
  );
}

/** A column's light, the page's own (PageGlow.tsx), gone by the middle: full on Max, a glint on Pro, so the dearer plan reads as such. */
function ColumnGlow({ faint = false }: { faint?: boolean }) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-x-0 top-0 -z-10", faint ? "bottom-2/3" : "bottom-1/2")} style={{ maskImage: "linear-gradient(#000, transparent)" }}>
      <GlowBands strength={faint ? [0.14, 0.08] : [0.38, 0.22]} className="-inset-x-[30%] -top-12 h-24 blur-[36px]" />
    </div>
  );
}

/**
 * dub's "Includes Dub Partners" foot: a grey strip under a rounded white lip,
 * naming what the paid plans add — full exam simulations — and turning into
 * a link to them on hover. One height in every column, so the feet line up (PAY3 7).
 */
function IncludesStrip({ includes = { icon: Timer, accent: "lavender", lead: "", strong: "Symulacje egzaminu", href: "/simulation" } }: { includes?: Includes }) {
  return (
    <div className="relative z-0 mt-auto bg-paper-mist">
      <div aria-hidden className="pointer-events-none relative z-10 -mx-px h-2.5 rounded-b-[10px] border-x border-b border-ash bg-white" />
      <Link
        href={includes.href}
        target="_blank"
        className={cn("group peer relative z-10 flex items-center justify-center px-5 outline-none transition-transform duration-100 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/50 active:scale-[0.97] py-3")}
      >
        <span className="relative flex items-center gap-2 transition-[transform,opacity] group-hover:-translate-y-1 group-hover:opacity-0">
          <AccentTile icon={includes.icon} accent={includes.accent} />
          <span className="truncate whitespace-nowrap text-sm text-graphite">
            Zawiera <strong className="font-semibold">{includes.strong}</strong>
            {includes.lead ? ` · ${includes.lead}` : null}
          </span>
        </span>
        <span className="absolute inset-0 flex translate-y-1 items-center justify-center opacity-0 transition-[transform,opacity] group-hover:translate-y-0 group-hover:opacity-100">
          <span className="whitespace-nowrap text-sm font-medium text-graphite">Dowiedz się więcej ↗</span>
        </span>
      </Link>
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-lavender opacity-0 duration-100 peer-hover:opacity-5" />
    </div>
  );
}
