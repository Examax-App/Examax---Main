"use client";

import { useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { SKELETON_BAR } from "@/components/dashboard/DashboardSkeleton";
import { PROCESSING_LINE } from "@/components/dashboard/BillingNotice";
import { ChoiceCards, type Choice } from "@/components/dashboard/kit";
import { Button } from "@/components/dashboard/ui";
import { Sheet } from "@/components/ui/Sheet";
import { PAYMENT_HOSTS, changeKind, type ChangePreview, type ChangeState, type ChangeTarget, type PaidPlan } from "@/lib/billing/change";
import { billingDate } from "@/lib/billing/dates";
import { useOffline } from "@/lib/dashboard/connection";
import { openPortal } from "@/lib/dashboard/billing";
import { LIMITED_LINE, NO_PLAN_LINE, UNKNOWN_LINE, askChange, confirmChange, refreshPlan } from "@/lib/dashboard/planChange";
import { PLAN_LIMITS } from "@/lib/dashboard/plans";
import { setSettledChange } from "@/lib/dashboard/stripeSync";
import { plans, priceFor } from "@/lib/pricing";
import { cn } from "@/lib/cn";

/*
 * "Zmień plan" (PAY6, 16 Dec 2026): the plans as rows, what the chosen one costs and from when, one button. Every
 * amount and date is Stripe's own preview (/api/stripe/change-plan); the server charges exactly the amount on the
 * button or shows the new one. Opened from Subskrypcja and Ulepsz plan through usePlanChange().
 */

const PLN = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" });
const money = (grosze: number) => PLN.format(grosze / 100);

const PAID: PaidPlan[] = [
  { plan: "pro", period: "monthly" },
  { plan: "pro", period: "yearly" },
  { plan: "max", period: "monthly" },
  { plan: "max", period: "yearly" },
];
type Key = "free" | `${PaidPlan["plan"]}-${PaidPlan["period"]}`;
const keyOf = ({ plan, period }: PaidPlan): Key => `${plan}-${period}`;
const planOfKey = (key: Key) => PAID.find((paid) => keyOf(paid) === key)!;
const same = (a: PaidPlan | null, b: PaidPlan) => a?.plan === b.plan && a.period === b.period;
/** "79 zł miesięcznie" */
const priceOf = ({ plan, period }: PaidPlan) => `${priceFor(plans.find((candidate) => candidate.id === plan)!, period === "yearly")} zł ${period === "yearly" ? "rocznie" : "miesięcznie"}`;

const FAILED = "Nie udało się zmienić planu. Spróbuj ponownie.";
const failureLine = (status: string, otherwise: string) => (status === "none" ? NO_PLAN_LINE : status === "limited" ? LIMITED_LINE : otherwise);

function optionsFor(state: ChangeState): Array<Choice<Key>> {
  const undo = state.ending || state.next !== null;
  const paid = PAID.filter((plan) => changeKind(state.current, plan) !== "not-offered").map((plan): Choice<Key> => {
    const name = PLAN_LIMITS[plan.plan].name;
    const current = same(state.current, plan);
    const scheduled = !state.ending && same(state.next, plan);
    const detail = current ? `${priceOf(plan)} · Obecny plan` : scheduled ? `${priceOf(plan)} · Od ${billingDate(state.periodEnd)}` : priceOf(plan);
    return { value: keyOf(plan), title: current && undo ? `Zostań przy ${name}` : name, detail, disabled: state.pastDue || state.processing || scheduled || (current && !undo) };
  });
  return [...paid, { value: "free", title: "Free", detail: state.ending ? `Bez opłat · Od ${billingDate(state.periodEnd)}` : "Bez opłat", disabled: state.ending || state.processing }];
}

/** What the change does, in the student's words. */
function previewLine(preview: ChangePreview, current: PaidPlan, target: PaidPlan | null) {
  const name = PLAN_LIMITS[current.plan].name;
  if (preview.kind === "free") return `Plan ${name} działa do ${billingDate(preview.until)}, bez kolejnych opłat.`;
  if (preview.kind === "keep") return `Plan ${name} zostaje. Następna płatność: ${billingDate(preview.nextPayment)}.`;
  if (preview.kind === "period-end") return `Plan ${name} działa do ${billingDate(preview.from)}. Potem ${PLAN_LIMITS[target!.plan].name}, ${priceOf(target!)}.`;
  if (preview.carried) return `Dziś nic nie zapłacisz. Do następnej płatności, ${billingDate(preview.nextPayment)}, doliczymy ${money(preview.amount)}. Potem ${priceOf(target!)}.`;
  if (!preview.newYear) return `Dziś zapłacisz ${money(preview.amount)}. Potem ${priceOf(target!)}, od ${billingDate(preview.nextPayment)}.`;
  // The sum is spelled out only when it adds up to what is paid (a discount or a balance on the account changes it).
  const sum = preview.credit > 0 && preview.price - preview.credit === preview.amount ? ` (${money(preview.price)} minus ${money(preview.credit)} za niewykorzystany miesiąc)` : "";
  return `Dziś zapłacisz ${money(preview.amount)}${sum}. Następna płatność: ${billingDate(preview.nextPayment)}.`;
}

type Note = { text: string; card: boolean };

/**
 * The sheet and what opens it: `open()` on the plans, `open(target)` with one already chosen. `onChanged` runs after a
 * change was made here, for what the page itself reads (Faktury).
 */
export function usePlanChange({ onChanged }: { onChanged?: () => void } = {}) {
  const { notify } = useDashboard();
  const offline = useOffline();
  const [shown, setShown] = useState(false);
  const [state, setState] = useState<ChangeState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Key | null>(null);
  // One confirmation id per preview: a second try of the same one is the same payment, never another.
  const [offer, setOffer] = useState<{ preview: ChangePreview; id: string } | null>(null);
  const preview = offer?.preview ?? null;
  const setPreview = (next: ChangePreview | null) => setOffer(next && { preview: next, id: crypto.randomUUID() });
  const [note, setNote] = useState<Note | null>(null);
  const [busy, setBusy] = useState(false);
  // An answer counts only for the choice it was asked for; the ref also blocks a second click before React has rendered.
  const run = useRef(0);
  const sending = useRef(false);

  const targetFor = (key: Key, from: ChangeState): ChangeTarget => (key === "free" ? "free" : same(from.current, planOfKey(key)) ? "keep" : planOfKey(key));

  const pick = async (key: Key, from: ChangeState, keepNote = false) => {
    const mine = ++run.current;
    setPicked(key);
    setPreview(null);
    if (!keepNote) setNote(null);
    const answer = await askChange({ target: targetFor(key, from) });
    if (run.current !== mine) return;
    if (answer.status === "preview") setPreview(answer.preview);
    else setNote({ text: failureLine(answer.status, FAILED), card: false });
  };

  const open = async (wanted?: PaidPlan) => {
    const mine = ++run.current;
    setShown(true);
    setState(null);
    setError(null);
    setPicked(null);
    setPreview(null);
    setNote(null);
    const answer = await askChange({});
    if (run.current !== mine) return;
    if (answer.status !== "state") {
      if (answer.status === "none") void refreshPlan();
      return setError(failureLine(answer.status, "Nie udało się wczytać subskrypcji. Spróbuj ponownie."));
    }
    setState(answer.state);
    if (!wanted) return;
    // Pro yearly has only Max yearly above it, whatever period the page shows.
    const target = changeKind(answer.state.current, wanted) === "not-offered" ? { ...wanted, period: "yearly" as const } : wanted;
    if (optionsFor(answer.state).some((option) => option.value === keyOf(target) && !option.disabled)) void pick(keyOf(target), answer.state);
  };

  const close = () => {
    // A payment being made is never left half-said.
    if (sending.current) return;
    run.current++;
    setShown(false);
  };

  const confirm = async () => {
    if (!state || !picked || !offer || sending.current) return;
    const { preview } = offer;
    sending.current = true;
    setBusy(true);
    setNote(null);
    const free = () => {
      sending.current = false;
      setBusy(false);
    };
    const target = targetFor(picked, state);
    const send = (shown: ChangePreview, id: string) => confirmChange(target, shown.kind === "pay" ? { id, amount: shown.amount, prorationDate: shown.prorationDate } : { id });
    let answer = await send(preview, offer.id);
    // Only the preview's ten minutes ran out, and the amount is the one on the button: carry on with the new one.
    if (answer.status === "changed" && answer.preview.kind === "pay" && preview.kind === "pay" && answer.preview.amount === preview.amount) answer = await send(answer.preview, crypto.randomUUID());
    if (answer.status === "redirect") {
      const url = new URL(answer.url);
      if (url.protocol === "https:" && PAYMENT_HOSTS.has(url.host)) {
        // Back through the browser's own button, the page may be restored as it was left.
        window.addEventListener("pageshow", () => (free(), setShown(false)), { once: true });
        return window.location.assign(url);
      }
    }
    if (answer.status === "done") {
      await refreshPlan();
      free();
      setShown(false);
      notify(preview.kind === "pay" ? `Masz teraz plan ${PLAN_LIMITS[planOfKey(picked).plan].name}.` : preview.kind === "free" ? "Subskrypcja anulowana." : preview.kind === "keep" ? "Plan zostaje bez zmian." : "Zmiana planu zapisana.");
      onChanged?.();
      return;
    }
    free();
    if (answer.status === "processing") {
      setSettledChange("processing");
      setShown(false);
    } else if (answer.status === "changed") {
      setPreview(answer.preview);
      setNote({ text: "Kwota się zmieniła. Sprawdź nową.", card: false });
    } else if (answer.status === "declined") {
      setNote({ text: "Płatność nie powiodła się. Twój plan się nie zmienił.", card: true });
      void pick(picked, state, true);
    } else if (answer.status === "unsupported") setNote({ text: "Tą metodą płatności nie zmienisz planu.", card: true });
    else if (answer.status === "past-due") setNote({ text: "Płatność nie powiodła się.", card: true });
    else setNote({ text: failureLine(answer.status, answer.status === "unknown" ? UNKNOWN_LINE : FAILED), card: false });
  };

  const changeCard = async () => {
    const result = await openPortal("payment");
    if (result !== "opened") notify(failureLine(result, "Nie udało się otworzyć ustawień płatności. Spróbuj ponownie."), "error");
  };

  const line = state?.processing ? { text: PROCESSING_LINE, card: false } : state?.pastDue && !note ? { text: "Płatność nie powiodła się.", card: true } : note;
  const paying = preview?.kind === "pay" && preview.amount > 0 && !preview.carried;
  const sheet = (
    <Sheet
      open={shown}
      onClose={close}
      title="Zmień plan"
      bar
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>
            Anuluj
          </Button>
          <Button onClick={confirm} disabled={!preview || busy || offline} aria-busy={busy}>
            {busy ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
            {paying ? `Zapłać ${money(preview.amount)}` : "Potwierdź zmianę"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5 p-5">
        {error ? (
          <p role="alert" className="text-sm text-steel">
            {error}
          </p>
        ) : !state ? (
          <div aria-busy className="grid gap-2">
            {Array.from({ length: 5 }, (_, index) => (
              <span key={index} aria-hidden className={cn("block h-[62px] rounded-lg", SKELETON_BAR)} />
            ))}
          </div>
        ) : (
          <>
            {/* While a payment is being made the choice stands still. */}
            <div inert={busy} className={cn("transition-opacity", busy && "opacity-60")}>
              <ChoiceCards<Key> label="Plan" layout="rows" value={picked} onChange={(key) => void pick(key, state)} options={optionsFor(state)} />
            </div>
            <div aria-live="polite" className="flex min-h-11 flex-col gap-2 text-pretty text-sm">
              {line ? (
                <p className="text-steel">
                  {line.text}
                  {line.card ? (
                    <>
                      {" "}
                      <button type="button" onClick={changeCard} className="rounded-sm font-medium text-charcoal underline decoration-ash underline-offset-4 outline-none transition-colors hover:decoration-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
                        {state.pastDue ? "Zaktualizuj kartę." : "Zmień kartę"}
                      </button>
                    </>
                  ) : null}
                </p>
              ) : null}
              {preview && picked ? <p className="text-charcoal">{previewLine(preview, state.current, picked === "free" ? null : planOfKey(picked))}</p> : picked && !note ? <span aria-hidden className={cn("block h-4 w-3/4", SKELETON_BAR)} /> : null}
            </div>
          </>
        )}
      </div>
    </Sheet>
  );

  return { open, sheet };
}
