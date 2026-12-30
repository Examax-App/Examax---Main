"use client";

import { useState } from "react";
import NumberFlow from "@number-flow/react";
import { Banknote, BookOpen, CalendarDays, Check, ClipboardList, GitPullRequestArrow, LifeBuoy, type LucideIcon, MessageCircle, Minus, PencilLine, Plus, Presentation, Route, Sparkles, Sunrise, UserPlus, Users } from "lucide-react";
import { Band, glue } from "@/components/enterprise/pieces";
import { PlanStepper, PricingCta } from "@/components/pricing/Cta";
import { PillToggle } from "@/components/pricing/PillToggle";
import { PLAN_STRIP, PRICE_FORMAT, PRICE_LOCALE, stripStyle } from "@/components/pricing/PlanCards";
import { Heading } from "@/components/tutors/Heading";
import { PlanSlider } from "@/components/tutors/PlanSlider";
import { AI_COUNTS, type Compared, COMPARED, type Feature, fitting, limit, saved, START, STOPS, stopsOf, TUTOR_PLANS, type TutorPlan, type Unit, yearly } from "@/components/tutors/plans";
import Link from "@/components/ui/Link";
import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/cn";
import { YEARLY_DISCOUNT_NOTE } from "@/lib/pricing";

const LAST = TUTOR_PLANS.length - 1;
/** Below lg one plan is on screen at a time; the others are out of reach there, for a keyboard too. */
const AWAY = "max-lg:invisible";
const FADES = "transition-opacity duration-150 motion-reduce:transition-none";
/** A word with something to explain. */
const TOLD = "underline decoration-dotted underline-offset-2";
const ICONS: Record<Feature["icon"], LucideIcon> = {
  calendar: Route,
  board: Presentation,
  homework: ClipboardList,
  library: BookOpen,
  draft: PencilLine,
  money: Banknote,
  summary: Sunrise,
  changes: GitPullRequestArrow,
  help: LifeBuoy,
  move: UserPlus,
  early: Sparkles,
};
const COUNTED: Record<Unit, { words: string; told: string; more: string }> = {
  students: { words: "uczniów", told: "Tylu uczniów możesz mieć na liście naraz.", more: "Masz więcej niż 100 uczniów?" },
  lessons: { words: "lekcji w\u00a0miesiącu", told: "Tyle lekcji możesz poprowadzić w jednym miesiącu.", more: "Masz więcej niż 500 lekcji w miesiącu?" },
};

/**
 * The planned prices, in the box of dub.co/pricing: its sizes, spacing, colours
 * and movement were measured on the live page, the code is ours. A dot says how
 * many students or lessons there are; the plans that are too small fade, and
 * the smallest that is enough has the black button.
 */
export function PricingSection() {
  const [unit, setUnit] = useState<Unit>("students");
  const [byYear, setByYear] = useState(false);
  const [counts, setCounts] = useState(START);
  const count = counts[unit];
  const fit = fitting(unit, count);
  const setCount = (next: number) => setCounts((all) => ({ ...all, [unit]: next }));
  /* Step by step, each plan starts at its first mark. */
  const step = (plan: number) => setCount(stopsOf(unit, plan)[0]);

  return (
    <Band id="cennik" labelledBy="pricing-heading">
      <Heading id="pricing-heading" left lines={["Planowane", "ceny"]}>
        Plany różnią się liczbą uczniów, lekcji i limitem AI.
      </Heading>
      <div className="flex flex-col items-start gap-3 px-5 pb-8 sm:-mt-[22px] sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <PillToggle
          layoutId="tutors-unit"
          size="lg"
          ariaLabel="Co liczy suwak"
          options={[
            { value: "students", label: "Uczniowie" },
            { value: "lessons", label: "Lekcje" },
          ]}
          selected={unit}
          onSelect={setUnit}
        />
        <PillToggle
          layoutId="tutors-billing"
          size="lg"
          ariaLabel="Okres rozliczenia"
          options={[
            { value: "month", label: "Miesięcznie" },
            {
              value: "year",
              label: (
                <>
                  Rocznie
                  <span className="whitespace-nowrap rounded-full border border-blue-200 bg-soft-blue/50 px-2 leading-4 text-blue-900">{YEARLY_DISCOUNT_NOTE}</span>
                </>
              ),
            },
          ]}
          selected={byYear ? "year" : "month"}
          onSelect={(value) => setByYear(value === "year")}
        />
      </div>
      <div className="border-y border-ash p-2">
        <div data-plans data-fit={TUTOR_PLANS[fit].id} className="rounded-cards border border-[#ededed] bg-canvas-muted">
          <Strip shown={fit}>
            {TUTOR_PLANS.map((plan, index) => (
              <div key={plan.id} data-plan-head={plan.id} className={cn("px-4 pt-4", FADES, index < fit && "lg:opacity-60", index !== fit && AWAY)}>
                <h3 className="text-body-lg font-medium leading-6 tracking-[-0.02em] text-graphite">{plan.name}</h3>
                <p data-price={byYear ? yearly(plan) : plan.price} className="mt-1 flex h-9 items-center gap-1 whitespace-nowrap font-medium tracking-[-0.02em]">
                  <NumberFlow value={byYear ? yearly(plan) : plan.price} format={PRICE_FORMAT} locales={PRICE_LOCALE} className="text-[24px] tabular-nums text-graphite" />
                  <span className="mt-1.5 text-body leading-5 text-charcoal/50">{byYear && plan.price ? "/ rok" : "/ miesiąc"}</span>
                </p>
                {/* Its place is kept by the month too, so the switch moves nothing. */}
                <div data-saved={plan.id} className="h-4">
                  {byYear && plan.price ? (
                    <p style={{ animationDuration: "0.4s" }} className="animate-slide-up-fade text-xs leading-4 text-fog [--offset:4px]">
                      Oszczędzasz <strong className="font-medium text-slate">{saved(plan).amount} zł</strong> ({saved(plan).percent}%)
                    </p>
                  ) : null}
                </div>
                <p className="mt-1 min-h-8 max-w-[260px] text-xs font-medium leading-4 tracking-[-0.02em] text-fog">{glue(plan.line)}</p>
                <p data-amount={plan.id} className="mt-6 flex h-5 items-center whitespace-pre text-body font-medium leading-5 tracking-[-0.02em] text-charcoal">
                  {index === fit ? null : <span className="opacity-50">Do </span>}
                  <NumberFlow value={index === fit ? count : plan[unit]} locales={PRICE_LOCALE} className="font-semibold tabular-nums" />
                  <span className="opacity-50">
                    {" "}
                    {index === fit ? `z\u00a0${plan[unit]} ` : null}
                    <Tooltip content={COUNTED[unit].told} className={TOLD}>
                      {COUNTED[unit].words}
                    </Tooltip>
                  </span>
                </p>
              </div>
            ))}
          </Strip>

          <PlanSlider unit={unit} stops={STOPS[unit]} count={count} onCount={setCount} className="mt-[17px] hidden lg:block" />
          <PlanSlider unit={unit} stops={stopsOf(unit, fit)} count={count} onCount={setCount} className="mt-[17px] lg:hidden" />

          <Strip shown={fit}>
            {TUTOR_PLANS.map((plan, index) => (
              <div key={plan.id} className={cn("px-3 pb-5 pt-3", index !== fit && AWAY)}>
                <div className="flex h-10 gap-3 lg:h-9 [&>a]:h-full">
                  <PlanStepper direction="previous" placement="card" disabled={!index} onClick={() => step(index - 1)} />
                  <PricingCta href="/contact/support" primary={index === fit} placement="card">
                    Napisz do nas
                  </PricingCta>
                  <PlanStepper direction="next" placement="card" disabled={index === LAST} onClick={() => step(index + 1)} />
                </div>
                <div className={cn("px-2 pt-7", FADES, index < fit && "lg:opacity-60")}>
                  <h4 className="pb-1 text-body font-semibold leading-5 text-graphite">{plan.heading}</h4>
                  <ul aria-label={`Plan ${plan.name}`} className="mt-3 flex flex-col gap-3">
                    {/* The line over the track says one of the two; this is the other. */}
                    <Row icon={unit === "students" ? CalendarDays : Users}>{limit(unit === "students" ? "lessons" : "students", plan)}</Row>
                    <Row icon={MessageCircle}>
                      <Tooltip content={AI_COUNTS} className={TOLD}>
                        {glue(plan.ai)}
                      </Tooltip>
                    </Row>
                    {plan.features.map(({ name, icon }) => (
                      <Row key={name} icon={ICONS[icon]}>
                        {glue(name)}
                      </Row>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </Strip>
        </div>
      </div>
      <div className="px-5 py-6 text-body text-steel sm:px-8">
        <p className="font-medium text-charcoal">
          {glue(COUNTED[unit].more)}{" "}
          <Link href="/contact" className="focus-ring rounded-[4px] underline underline-offset-4">
            Napisz do nas
          </Link>
          .
        </p>
        <p className="mt-1 text-pretty">{glue("Ceny i limity są planowane, mogą się zmienić przed startem.")}</p>
      </div>
      <Compare shown={fit} onShown={step} />
    </Band>
  );
}

/** The comparison's own arrows: below lg it shows one plan at a time too. */
function Steps({ plan, onStep }: { plan: number; onStep: (plan: number) => void }) {
  return (
    <span className="flex h-10 gap-2 lg:hidden">
      <PlanStepper direction="previous" placement="compare" disabled={!plan} onClick={() => onStep(plan - 1)} />
      <PlanStepper direction="next" placement="compare" disabled={plan === LAST} onClick={() => onStep(plan + 1)} />
    </span>
  );
}

function Row({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <li className="flex gap-2 text-body leading-5 text-steel">
      <Icon className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
      <span className="text-balance">{children}</span>
    </li>
  );
}

/** Four columns from lg; below it a strip that slides to the plan `shown`. */
function Strip({ shown, className, children }: { shown: number; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("overflow-x-hidden [container-type:inline-size]", className)}>
      <div style={stripStyle(TUTOR_PLANS.length, shown)} className={PLAN_STRIP}>
        {children}
      </div>
    </div>
  );
}

/** Everything side by side, folded until asked for. */
function Compare({ shown, onShown }: { shown: number; onShown: (plan: number) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-ash">
      <h3>
        <button type="button" aria-expanded={open} aria-controls="tutor-plans-compared" onClick={() => setOpen(!open)} className="focus-ring group flex h-[72px] w-full cursor-pointer items-center gap-4 px-5 text-left sm:h-20 sm:px-8">
          <span className="flex-1 text-subheading font-medium text-charcoal">Porównaj plany</span>
          <Plus className={cn("size-5 text-fog transition-transform duration-[320ms] ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:text-charcoal motion-reduce:transition-none", open && "rotate-45")} strokeWidth={1.5} aria-hidden />
        </button>
      </h3>
      <div
        id="tutor-plans-compared"
        inert={!open}
        className={cn("grid transition-[grid-template-rows] duration-[420ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}
      >
        <div className="min-h-0 overflow-hidden">
          <Strip shown={shown} className="border-t border-ash">
            {TUTOR_PLANS.map((plan, index) => (
              <div key={plan.id} className={cn("flex h-16 items-center gap-3 px-5 lg:px-8", index !== shown && AWAY)}>
                <span className="flex-1 text-body-lg font-medium text-charcoal">{plan.name}</span>
                <Steps plan={index} onStep={onShown} />
              </div>
            ))}
          </Strip>
          {COMPARED.map(({ heading, rows }) => (
            <div key={heading}>
              <h4 id={`compared-${heading}`} className="border-y border-ash bg-canvas-muted px-5 py-3 text-body font-medium text-charcoal lg:px-8">
                {heading}
              </h4>
              <div className="overflow-x-hidden [container-type:inline-size]">
                <table aria-labelledby={`compared-${heading}`} style={stripStyle(TUTOR_PLANS.length, shown)} className={cn(PLAN_STRIP, "text-body text-steel")}>
                  <thead className="sr-only">
                    <tr>
                      {TUTOR_PLANS.map((plan) => (
                        <th key={plan.id} scope="col">
                          {plan.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="contents">
                    {rows.map((row) => (
                      <tr key={row.name} className="contents [&:last-of-type_td]:border-b-0">
                        {TUTOR_PLANS.map((plan) => (
                          <Cell key={plan.id} plan={plan} row={row} />
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Cell({ plan, row: { name, from, say } }: { plan: TutorPlan; row: Compared }) {
  const has = TUTOR_PLANS.indexOf(plan) >= TUTOR_PLANS.findIndex(({ id }) => id === from);
  return (
    <td className={cn("flex items-start gap-2.5 border-b border-ash px-5 py-3.5 lg:px-8 lg:pr-3", !has && "text-fog")}>
      {has ? <Check className="mt-[3px] size-3.5 shrink-0 text-electric-blue" strokeWidth={2.5} aria-hidden /> : <Minus className="mt-[3px] size-3.5 shrink-0 text-silver" strokeWidth={2} aria-hidden />}
      <span>
        {glue(say ? say(plan) : name)}
        {has ? null : <span className="sr-only">: brak</span>}
      </span>
    </td>
  );
}
