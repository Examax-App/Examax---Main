/*
 * A checkout the onboarding came back from, confirmed by the server (PAY7, 16 Dec 2026). Only Stripe's own answer is
 * final: a lost connection, a 429 or a 500 is tried again, and is then "unknown", never "not paid".
 */

type PaidPlan = { plan: "pro" | "max"; period: "monthly" | "yearly" };
export type ConfirmedPayment = ({ status: "paid" | "pending" } & PaidPlan) | { status: "refused" | "ended" | "unknown" };

const WAITS = [0, 2_000, 4_000];

/** The server's answer about this checkout; null when there was none after a few tries. */
async function ask(path: string, sessionId: string): Promise<Response | null> {
  for (const wait of WAITS) {
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    try {
      const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId }) });
      if (response.status !== 429 && response.status < 500) return response;
    } catch {
      // No answer: tried again.
    }
  }
  return null;
}

/** Said while nobody can tell whether the payment went through. */
export const UNCONFIRMED = { title: "Nie możemy jeszcze potwierdzić płatności", text: "Sprawdzimy to ponownie." };

export async function confirmPayment(sessionId: string): Promise<ConfirmedPayment> {
  const response = await ask("/api/stripe/confirm-checkout", sessionId);
  const answer = response?.ok ? ((await response.json().catch(() => null)) as ConfirmedPayment | null) : null;
  return answer && ["paid", "pending", "refused", "ended"].includes(answer.status) ? answer : { status: "unknown" };
}

/** Back from Ulepsz plan: whether this is the student's own finished checkout; null when nobody could tell. */
export async function checkoutFinished(sessionId: string): Promise<boolean | null> {
  const response = await ask("/api/stripe/checkout-status", sessionId);
  if (!response) return null;
  // Refused outright (signed out, not a session id): nothing to say, as before.
  if (!response.ok) return false;
  const body = (await response.json().catch(() => null)) as { confirmed?: unknown } | null;
  return body ? body.confirmed === true : null;
}
