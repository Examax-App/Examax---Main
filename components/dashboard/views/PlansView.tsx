"use client";

import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { useOffline } from "@/lib/dashboard/connection";
import { NeedsConnection } from "@/components/dashboard/OfflineBanner";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import NumberFlow from "@number-flow/react";
import { BadgePercent, Brain, Check, ChevronRight, GraduationCap, LifeBuoy, LoaderCircle, PencilLine, Sparkles, Timer, Zap } from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { PlanColumn, type Includes } from "@/components/dashboard/PlanColumns";
import { activeProfile, getState, useDashboardState } from "@/lib/dashboard/store";
import { PLAN_LIMITS } from "@/lib/dashboard/plans";
import { DEFAULT_AI_PLANS, type AiPlan } from "@/lib/ai/planDefaults";
import { aiPlan } from "@/lib/dashboard/engine";
import { pluralWord } from "@/lib/dashboard/content";
import { syncPlan } from "@/lib/dashboard/syncPlan";
import { LIMITED_LINE, NO_PLAN_LINE, refreshPlan } from "@/lib/dashboard/planChange";
import { markCheckoutOpened, syncAgain } from "@/lib/dashboard/stripeSync";
import { openPortal } from "@/lib/dashboard/billing";
import { BillingNotice, PAUSED_LINE } from "@/components/dashboard/BillingNotice";
import { PageContent, ToggleGroup, buttonClass } from "@/components/dashboard/ui";
import { Tooltip } from "@/components/ui/Tooltip";
import { YEARLY_DISCOUNT_NOTE, tierCompareGroups, tierPlans, type CompareGroup, type CompareValue, type Plan, type PlanId } from "@/lib/pricing";
import type { IconComponent } from "@/lib/icon";
import { cn } from "@/lib/cn";

/*
 * Plany — the onboarding's "Wybierz swój plan" table (PlanColumns.tsx), the
 * design the student already met, so there is one pricing design in the
 * panel:
 *
 *   The header    "Ulepsz plan" (its own item under Ustawienia › Plan), and the billing period as dub's
 *                 toggle, the yearly option carrying its saving. The period
 *                 lives in the URL.
 *   The plans     the onboarding's joined table — the light following the
 *                 tier, "Polecany" on the recommended plan — with the
 *                 account's own buttons: the one black button upgrades to
 *                 the plan worth going to; a downgrade is outlined; the
 *                 current plan is a quiet chip.
 *   Dobierz plan  dub's "Adjust usage": two sliders — study sessions a day,
 *                 simulations a month — that move "Polecany" to the plan
 *                 that covers them.
 *   The table     the comparison from lib/pricing.ts, one folding section
 *                 per group; a dotted underline only where a tooltip adds
 *                 something the row doesn't say.
 */

type Period = "monthly" | "yearly";

const CHECKOUT_FAILED = "Nie udało się otworzyć płatności. Spróbuj ponownie.";

/** Each comparison group's icon — the rail's own glyphs — and where to read more. */
const GROUP_META: Record<string, { icon: IconComponent; href: string }> = {
  "Zakres egzaminów": { icon: GraduationCap, href: "/math" },
  Przygotowanie: { icon: PencilLine, href: "/training" },
  "Symulacja egzaminu": { icon: Timer, href: "/simulation" },
  "Wsparcie AI": { icon: Brain, href: "/agents" },
  "Analiza postępów": { icon: BadgePercent, href: "/progress" },
  "Wsparcie i konto": { icon: LifeBuoy, href: "/contact/support" },
};

/** Each paid plan's foot names what that plan adds, not the same line twice. */
const INCLUDES: Partial<Record<PlanId, Includes>> = {
  pro: { icon: Sparkles, accent: "blue", strong: "Korepetytora AI", lead: "", href: "/agents" },
  max: { icon: Brain, accent: "lavender", strong: "Pamięć Korepetytora", lead: "bez limitów", href: "/agents" },
};

/** The rows whose tooltip explains more than the row says — the only ones underlined. */
const EXPLAINED = new Set(["Quizy od Korepetytora AI", "Wskaźnik gotowości", "Pamięć rozmów i błędów", "Sesje nauki z Korepetytorem AI"]);

/** The card lists keep a tooltip — and its underline — only where it explains more than the label says. */
const CARD_EXPLAINED = new Set(["Quizy od Korepetytora AI", "Wskaźnik gotowości", "Pamięć Twoich błędów i postępów"]);
/** "25 sesji", "3 sesje": the count with its noun. */
const sessions = (count: number) => `${count} ${pluralWord(count, "sesja", "sesje", "sesji")}`;

/**
 * Korepetytor AI's limit as the server holds it (private.plan_settings, SCHEMA.md §4c; the shared defaults until read):
 * study sessions a day, each paid plan with a longer context. The public page (lib/pricing.ts) words Pro's and Max's on its own.
 */
type Tier = "free" | "pro" | "max";
type AiPlans = Record<Tier, AiPlan>;
const CONTEXT_WORDS: Record<Tier, string> = { free: "", pro: ", dłuższy kontekst", max: ", najdłuższy kontekst" };
const sessionsLine = (ai: AiPlans, id: Tier) => `${sessions(ai[id].sessionsDaily)} nauki dziennie${CONTEXT_WORDS[id]}`;
const SESSIONS_ROW = "Sesje nauki z Korepetytorem AI";

function plansFor(ai: AiPlans): Plan[] {
  return tierPlans.map((plan) => ({
    ...plan,
    features: plan.features
      .map((feature) => (feature.icon === Zap && plan.id in ai ? { ...feature, label: sessionsLine(ai, plan.id as Tier) } : feature))
      .map((feature) => (CARD_EXPLAINED.has(feature.label) ? feature : { ...feature, tip: undefined })),
  }));
}

function groupsFor(ai: AiPlans): CompareGroup[] {
  const values = (["free", "pro", "max"] as const).map((id) => `**${ai[id].sessionsDaily}** ${pluralWord(ai[id].sessionsDaily, "sesja", "sesje", "sesji")} dziennie${CONTEXT_WORDS[id]}`);
  return tierCompareGroups.map((group) => ({ ...group, rows: group.rows.map((row) => (row.label === SESSIONS_ROW ? { ...row, values } : row)) }));
}

const ORDER: PlanId[] = ["free", "pro", "max"];

/** The plan that covers a given use: Free's daily study sessions and its trial simulation, Pro's, Max beyond that. */
function planFor(ai: AiPlans, sessions: number, simulations: number): PlanId {
  if (sessions <= ai.free.sessionsDaily && simulations <= (PLAN_LIMITS.free.simulations ?? 0)) return "free";
  if (sessions <= ai.pro.sessionsDaily && simulations <= (PLAN_LIMITS.pro.simulations ?? 0)) return "pro";
  return "max";
}

/** The table's three columns, sharing the /pricing carousel's slide with the cards. */
const GRID = "grid grid-cols-3 max-lg:w-[calc(300cqw+64px)] max-lg:gap-x-8 max-lg:[translate:calc(var(--index)*(-100cqw-2rem))] max-lg:transition-transform max-lg:duration-300";

export function PlansView({ initialPeriod, initialPlan }: { initialPeriod: Period; initialPlan?: PlanId }) {
  const { notify, purchasesPaused } = useDashboard();
  const router = useDashboardRouter();
  const state = useDashboardState();
  const ai = useMemo(() => ({ free: aiPlan(state, "free"), pro: aiPlan(state, "pro"), max: aiPlan(state, "max") }), [state]);
  const plans = useMemo(() => plansFor(ai), [ai]);
  const groups = useMemo(() => groupsFor(ai), [ai]);
  const currentPlan = state.plan;
  // "Polecany" as on /pricing, by the student's exam: Max for the extended matura, Pro otherwise — until "Dobierz plan" picks another.
  const profile = activeProfile(state);
  const suggested: PlanId = initialPlan ?? (profile.exam === "matura" && profile.level === "extended" ? "max" : "pro");
  const [period, setPeriod] = useState<Period>(initialPeriod);
  const [usage, setUsage] = useState<{ sessions: number; simulations: number } | null>(null);
  const recommended = usage ? planFor(ai, usage.sessions, usage.simulations) : suggested;
  // The comparison table below follows the recommended plan on phones.
  // On phones the table shows one plan's column: the recommended one until the student picks another above it.
  const [shown, setShown] = useState<PlanId | null>(null);
  const index = Math.max(0, plans.findIndex((plan) => plan.id === (shown ?? recommended)));
  const rank = (id: PlanId) => ORDER.indexOf(id);
  // The one black button: the recommended plan when it is an upgrade, else the next plan up.
  const target = rank(recommended) > rank(currentPlan) ? recommended : ORDER[rank(currentPlan) + 1];

  const changePeriod = (next: Period) => {
    setPeriod(next);
    const url = new URL(window.location.href);
    url.searchParams.set("period", next);
    window.history.replaceState(null, "", url);
  };

  // The plan whose checkout is opening. The ref blocks a second click before the state has rendered.
  const [checkingOut, setCheckingOut] = useState<PlanId | null>(null);
  const checkoutOpening = useRef(false);
  const freeCheckout = () => {
    checkoutOpening.current = false;
    setCheckingOut(null);
  };
  // Set once a checkout tab has gone to Stripe: paying there can change the plan this tab shows.
  const checkoutTabOpened = useRef(false);
  useEffect(() => {
    const refreshPlan = () => {
      if (checkoutTabOpened.current) syncPlan();
    };
    // Back from Stripe in this tab, the browser can restore this page as it was left: mid-redirect.
    window.addEventListener("pageshow", freeCheckout);
    window.addEventListener("focus", refreshPlan);
    return () => {
      window.removeEventListener("pageshow", freeCheckout);
      window.removeEventListener("focus", refreshPlan);
    };
  }, []);

  const offline = useOffline();
  const startCheckout = async (plan: "pro" | "max") => {
    if (offline) return;
    if (checkoutOpening.current) return;
    checkoutOpening.current = true;
    setCheckingOut(plan);
    /** Opens a Stripe page, only on the host expected: in a new tab, or in this one if the browser blocks that, where the button keeps loading until the page leaves. */
    const goTo = (value: unknown, host: string) => {
      if (typeof value !== "string") return false;
      const url = new URL(value);
      if (url.protocol !== "https:" || url.host !== host) return false;
      markCheckoutOpened();
      // Not the "noopener" feature: with it window.open always answers null, and a blocked tab could not be told apart.
      const tab = window.open(url.href, "_blank");
      if (!tab) {
        window.location.assign(url);
        return true;
      }
      try {
        tab.opener = null;
      } catch {
        // The Cross-Origin-Opener-Policy header has already cut the tab off from this page.
      }
      checkoutTabOpened.current = true;
      freeCheckout();
      return true;
    };
    try {
      const response = await fetch("/api/stripe/create-checkout-session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan, period }) });
      if (response.status === 401) {
        router.push("/login?next=/dashboard/settings/upgrade");
        return;
      }
      const body: { url?: unknown; error?: unknown; owner?: unknown } = await response.json();
      if (response.ok && goTo(body.url, "checkout.stripe.com")) return;
      if (response.status === 409 && body.owner === "user") {
        // Already subscribed, and this page didn't know: the plan is read from Stripe, and an upgrade from it is made on the portal's plan switch.
        await syncAgain();
        await refreshPlan();
        freeCheckout();
        const now = getState().plan;
        if (rank(plan) > rank(now)) return void switchPlan(plan);
        return notify(`Masz już plan ${PLAN_LIMITS[now].name}.`);
      }
      // Someone else's subscription under this e-mail, or too many tries: the server's line says what to do.
      if ((response.status === 409 || response.status === 429) && typeof body.error === "string") {
        freeCheckout();
        return notify(body.error, "error");
      }
    } catch {
      // Falls through to the notice below.
    }
    freeCheckout();
    notify(CHECKOUT_FAILED, "error");
  };

  /** Already paying: the plan changes in Stripe's portal, opened straight on its plan switch (PAY, 13 Dec 2026; PAY8). */
  const switchPlan = async (plan: "pro" | "max") => {
    if (offline || checkoutOpening.current) return;
    checkoutOpening.current = true;
    setCheckingOut(plan);
    const result = await openPortal("update");
    if (result === "opened") return;
    freeCheckout();
    notify(result === "none" ? NO_PLAN_LINE : result === "limited" ? LIMITED_LINE : CHECKOUT_FAILED, "error");
  };

  const cta = (plan: Plan) => {
    if (plan.id === currentPlan)
      return (
        // The other plans' button, switched off (2026-11-18, replacing the plain label): same size, paper-mist, fog, no hover.
        <button type="button" disabled aria-disabled="true" className="flex h-10 w-full min-w-0 cursor-default items-center justify-center rounded-lg border border-ash bg-paper-mist px-3 text-sm font-medium text-fog">
          <span className="truncate">Obecny plan</span>
        </button>
      );
    // A lower plan has no button: going down is done in Subskrypcja. The empty row keeps the columns level, on desktop only (PAY3).
    if (rank(plan.id as "free" | "pro" | "max") < rank(currentPlan)) return <span aria-hidden className="hidden h-10 lg:block" />;
    const label = `Przejdź na ${plan.name}`;
    const style = buttonClass(plan.id === target ? "primary" : "secondary", "lg", "w-full min-w-0 shadow-sm");
    const paidPlan = plan.id === "pro" || plan.id === "max" ? plan.id : null;
    if (paidPlan && rank(paidPlan) > rank(currentPlan))
      return (
        // Checkout needs the server and is never queued (E8): offline it waits, with "Wymaga połączenia".
        <NeedsConnection className="flex w-full min-w-0 rounded-lg">
          <button type="button" onClick={() => (currentPlan === "free" ? startCheckout(paidPlan) : switchPlan(paidPlan))} disabled={checkingOut !== null || offline || purchasesPaused} aria-busy={checkingOut === paidPlan} className={style}>
            {checkingOut === paidPlan ? <LoaderCircle className="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
            <span className="truncate">{label}</span>
          </button>
        </NeedsConnection>
      );
    return null;
  };

  return (
    <PageContent
      wide
      title="Ulepsz plan"
      controls={
        <ToggleGroup<Period>
          label="Okres rozliczenia"
          value={period}
          onChange={changePeriod}
          options={[
            { value: "monthly", label: "Miesięcznie" },
            {
              value: "yearly",
              label: "Rocznie",
              badge: <span className="hidden rounded-md bg-gradient-to-r from-soft-blue to-[#e0e7ff] [html[data-dashboard-theme=dark]_&]:to-[#6366f1]/20 px-1.5 py-0.5 text-xs font-medium text-deep-sapphire sm:inline">{YEARLY_DISCOUNT_NOTE}</span>,
            },
          ]}
        />
      }
    >
      <BillingNotice className="mb-4" />
      {purchasesPaused && currentPlan !== "max" ? <p className="mb-4 text-sm text-steel">{PAUSED_LINE}</p> : null}
      <div className="grid gap-8">
        {/* The onboarding's plan table, as it is there: one joined table, the light following the tier, "Polecany" on the recommended plan. */}
        <div>
          <div className="mx-auto grid w-full gap-4 lg:grid-cols-3 lg:gap-0">
            {plans.map((plan) => (
              <PlanColumn key={plan.id} plan={plan} period={period} recommended={plan.id === recommended} action={cta(plan)} includes={INCLUDES[plan.id]} />
            ))}
          </div>
          <div className="mt-4 overflow-hidden rounded-lg border border-ash bg-canvas-muted">
            <UsageTray usage={usage} onChange={setUsage} />
          </div>
        </div>

        <div className="flex flex-col pb-12">
          <div className="sticky top-0 z-10 -mx-1 mb-2 flex justify-center bg-white/90 px-1 py-2 backdrop-blur-sm lg:hidden">
            <ToggleGroup<PlanId> label="Porównaj plan" value={shown ?? recommended} onChange={setShown} options={plans.map((plan) => ({ value: plan.id, label: plan.name }))} />
          </div>
          {groups.map((group) => (
            <CompareSection key={group.heading} group={group} recommended={recommended} index={index} />
          ))}
        </div>
      </div>
    </PageContent>
  );
}

/* ── Dobierz plan ────────────────────────────────────────────────────────── */

const SESSIONS_RANGE = { min: 0, max: 120, step: 1, start: DEFAULT_AI_PLANS.free.sessionsDaily };
const SIMULATIONS_RANGE = { min: 0, max: 8, step: 1, start: 1 };

/** Opens and closes over its own height; `--fade-in` slows the contents' appearing. */
function Fold({ open, className, children }: { open: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div
      inert={!open}
      className={cn("grid ease-out [transition-property:grid-template-rows,opacity] motion-reduce:transition-none", open ? "grid-rows-[1fr] [transition-duration:150ms,var(--fade-in,150ms)]" : "grid-rows-[0fr] opacity-0 duration-150", className)}
    >
      <div className="min-h-0 min-w-0 overflow-hidden">{children}</div>
    </div>
  );
}

/**
 * A ruled strip with one small button, which opens two
 * sliders above it. Moving them picks the plan that covers that use.
 */
function UsageTray({ usage, onChange }: { usage: { sessions: number; simulations: number } | null; onChange: (usage: { sessions: number; simulations: number }) => void }) {
  const [open, setOpen] = useState(false);
  const value = usage ?? { sessions: SESSIONS_RANGE.start, simulations: SIMULATIONS_RANGE.start };

  return (
    <div>
      <Fold open={open} className="[--fade-in:500ms]">
        <div className="grid gap-10 p-6 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
          <UsageSlider label="Sesje nauki dziennie" range={SESSIONS_RANGE} value={value.sessions} onChange={(sessions) => onChange({ ...value, sessions })} max="120+" />
          <UsageSlider label="Symulacje w miesiącu" range={SIMULATIONS_RANGE} value={value.simulations} onChange={(simulations) => onChange({ ...value, simulations })} max="8+" />
        </div>
      </Fold>
      <div className="relative grid place-items-center overflow-clip rounded-b-[12px] p-2">
        <div
          aria-hidden
          className="absolute inset-0 [background-image:linear-gradient(to_right,var(--color-ash)_1px,transparent_1px),linear-gradient(to_bottom,var(--color-ash)_1px,transparent_1px)] [background-size:21px_21px] [mask-image:radial-gradient(ellipse_70%_120%_at_bottom,#000_50%,transparent)]"
        />
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="relative flex h-6 w-fit items-center rounded-lg border border-ash bg-white px-1.5 text-xs text-graphite outline-none transition-colors hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-black/50"
        >
          {open ? "Zamknij" : "Dobierz plan"}
        </button>
      </div>
    </div>
  );
}

function UsageSlider({ label, range, value, onChange, max }: { label: string; range: { min: number; max: number; step: number }; value: number; onChange: (value: number) => void; max: string }) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between gap-4">
        <span className="text-sm font-medium text-charcoal">{label}</span>
        <NumberFlow value={value} locales="pl-PL" className="text-sm font-medium tabular-nums text-graphite" />
      </span>
      <input
        type="range"
        name={label}
        min={range.min}
        max={range.max}
        step={range.step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-3 w-full cursor-pointer accent-electric-blue"
      />
      <span aria-hidden className="mt-1 flex justify-between text-xs tabular-nums text-fog">
        <span>{range.min}</span>
        <span>{max}</span>
      </span>
    </label>
  );
}

/* ── The comparison ──────────────────────────────────────────────────────── */

/** `**x**` in a cell sets x in medium, as lib/pricing.ts writes it. */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/).map((part, i) =>
        part.startsWith("**") ? (
          <strong key={i} className="font-medium">
            {part.slice(2, -2)}
          </strong>
        ) : (
          part
        ),
      )}
    </>
  );
}

function CompareSection({ group, recommended, index }: { group: CompareGroup; recommended: PlanId; index: number }) {
  const [open, setOpen] = useState(true);
  const meta = GROUP_META[group.heading] ?? { icon: Check, href: "/pricing" };
  const Icon = meta.icon;

  return (
    <section className="@container overflow-x-hidden">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center border-b border-ash">
        <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="group flex grow items-center gap-2 px-5 py-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/50">
          <Icon className="size-4 text-steel" strokeWidth={1.75} aria-hidden />
          <h3 className="text-base font-medium text-midnight-ink">{group.heading}</h3>
          <ChevronRight className={cn("size-4 text-silver transition-[transform,color] group-hover:text-fog", open && "rotate-90")} strokeWidth={2} aria-hidden />
        </button>
        <Link href={meta.href} className="mr-5 shrink-0 rounded-sm text-xs font-medium text-fog underline decoration-dotted underline-offset-2 outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
          Dowiedz się więcej ↗
        </Link>
      </div>
      <Fold open={open}>
        <table className={cn(GRID, "overflow-hidden text-sm text-graphite")} style={{ "--index": index } as React.CSSProperties}>
          <thead className="sr-only">
            <tr>
              {tierPlans.map((plan) => (
                <th key={plan.id} scope="col">
                  {plan.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="contents">
            {group.rows.map((row) => (
              <tr key={row.label} className="contents">
                {tierPlans.map((plan, column) => (
                  <Cell key={plan.id} value={row.values[column]} label={row.label} tip={row.tip} recommended={plan.id === recommended} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Fold>
    </section>
  );
}

function Cell({ value, label, tip, recommended }: { value: CompareValue; label: string; tip?: string; recommended: boolean }) {
  const included = value !== false;
  const text = typeof value === "string" ? <Rich text={value} /> : label;
  return (
    <td className={cn("flex items-center gap-2 border-b border-ash bg-white px-5 py-4 transition-colors duration-200", !included && "text-smoke", recommended && "lg:bg-[#eff6ff] lg:[html[data-dashboard-theme=dark]_&]:bg-[#60a5fa]/10")}>
      {included ? (
        <Check className="size-3 shrink-0 text-fog" strokeWidth={2.5} aria-hidden />
      ) : (
        <span aria-hidden className="w-3 shrink-0 text-center">
          &bull;
        </span>
      )}
      {!included ? <span className="sr-only">Brak: </span> : null}
      {tip && included && EXPLAINED.has(label) ? (
        <Tooltip content={tip} className="cursor-help underline decoration-dotted decoration-silver underline-offset-4">
          {text}
        </Tooltip>
      ) : (
        <span>{text}</span>
      )}
    </td>
  );
}
