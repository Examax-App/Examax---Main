import "server-only";

/*
 * E4c (6 Dec 2026), development only: who the Stripe routes act for while the dev tool's cookie is on. The same student
 * the dashboard acts for (lib/dashboard/data/account.server.ts `who()`), before any signed-in Main account (23 Dec
 * 2026: the two used to disagree, and one student's page opened another's payments).
 *
 * Loaded only from lib/stripe/request.ts `currentUser`, inside `if (process.env.NODE_ENV === "development")` through a
 * dynamic import, so a production build drops the branch and never bundles this module.
 *
 *   undefined  the cookie isn't on, or isn't accepted (development, localhost or 127.0.0.1): the Main session decides
 *   null       it is on, but the Stripe key isn't a sandbox secret key (sk_test_): nobody, never the Main account instead
 *   a user     the dev tool student, the sweep student or the sample account, with its examax-dev id
 */
export async function devCheckoutUser(): Promise<{ id: string; email: string } | null | undefined> {
  if (process.env.NODE_ENV !== "development") return undefined;
  const account = await import("@/lib/dashboard/data/account.server");
  if (!(await account.wantsDevStudent())) return undefined;
  if (!(process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_test_")) return null;
  const [session, email] = await Promise.all([account.studentDb(), account.accountEmail()]);
  return email ? { id: session.userId, email } : null;
}
