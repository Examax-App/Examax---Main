import type { ChangeTarget } from "@/lib/billing/change";
import { changeState, confirmChange, previewChange, type Confirmation } from "@/lib/stripe/changePlan";
import { StripeConfigError, logStripeError } from "@/lib/stripe/client";
import { isCheckoutPeriod, isCheckoutPlan } from "@/lib/stripe/plans";
import { checkoutEnabled, checkoutOrigin, clientIp, currentUser, isSameOrigin, readJsonBody } from "@/lib/stripe/request";
import { takeLasting } from "@/lib/lastingLimit.server";
import { take } from "@/lib/rateLimit";

/*
 * POST /api/stripe/change-plan — PAY6 (16 Dec 2026), the signed-in user's own subscription only (lib/stripe/changePlan.ts):
 *   {}                          the subscription as the sheet opens on it
 *   { target }                  what that change would do and cost; changes nothing
 *   { target, confirm }         makes it, when the amount is still the one shown
 * `target` is "free", "keep" or { plan, period }; `confirm` is { id, amount, prorationDate } from the preview. Answers a
 * ChangeAnswer (lib/billing/change.ts), or 404 with no subscription. No price, customer or URL is ever read from the body.
 */

const MAX_BODY_BYTES = 512;
const TEN_MINUTES = 10 * 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const json = (body: object, status = 200, headers?: HeadersInit) => Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
const tooMany = (retryAfter: number) => json({ error: "Zbyt wiele prób. Spróbuj ponownie później." }, 429, { "Retry-After": String(retryAfter) });
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function targetOf(value: unknown): ChangeTarget | null {
  if (value === "free" || value === "keep") return value;
  return isObject(value) && isCheckoutPlan(value.plan) && isCheckoutPeriod(value.period) ? { plan: value.plan, period: value.period } : null;
}

function confirmationOf(value: unknown): Confirmation | null {
  if (!isObject(value) || typeof value.id !== "string" || !UUID.test(value.id)) return null;
  if (!Number.isSafeInteger(value.amount) || (value.prorationDate !== null && !Number.isSafeInteger(value.prorationDate))) return null;
  return { id: value.id, amount: value.amount as number, prorationDate: value.prorationDate as number | null };
}

export async function POST(request: Request) {
  if (!checkoutEnabled()) return new Response(null, { status: 404 });
  if (!isSameOrigin(request)) return json({ error: "Niedozwolone źródło zgłoszenia." }, 403);

  const perIp = take([{ key: `stripe:change:ip:${clientIp(request)}`, max: 120, windowMs: TEN_MINUTES }]);
  if (!perIp.ok) return tooMany(perIp.retryAfter);

  const body = await readJsonBody(request, MAX_BODY_BYTES);
  const target = body?.target === undefined ? undefined : targetOf(body.target);
  const confirm = body?.confirm === undefined ? undefined : confirmationOf(body.confirm);
  if (!body || target === null || confirm === null || (confirm && !target)) return json({ error: "Nieprawidłowe zgłoszenie." }, 400);

  try {
    const user = await currentUser();
    if (!user) return json({ error: "Zaloguj się, aby kontynuować." }, 401);
    const perUser = await takeLasting([confirm ? { key: `stripe:change:user:${user.id}`, max: 20, windowMs: TEN_MINUTES } : { key: `stripe:change-preview:user:${user.id}`, max: 60, windowMs: TEN_MINUTES }]);
    if (!perUser.ok) return tooMany(perUser.retryAfter);

    const owner = { id: user.id, email: user.email };
    const answer = !target ? await changeState(owner) : confirm ? await confirmChange(owner, target, confirm, `${checkoutOrigin(request)}/dashboard/settings/billing?billing=updated`) : await previewChange(owner, target);
    if (!answer) return json({ error: "Nie znaleziono subskrypcji." }, 404);
    if (answer === "refused") return json({ error: "Ta zmiana planu nie jest dostępna." }, 400);
    return json(answer);
  } catch (error) {
    logStripeError("plan not changed", error);
    return json({ error: "Nie udało się zmienić planu." }, error instanceof StripeConfigError ? 503 : 500);
  }
}
