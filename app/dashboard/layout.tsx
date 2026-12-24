import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { ShellErrorBoundary } from "@/components/dashboard/ShellErrorBoundary";
import { AccountEmailProvider } from "@/lib/dashboard/accountEmail";
import { DASHBOARD_ENABLED } from "@/lib/dashboard/enabled";

export const metadata: Metadata = {
  title: {
    default: "Panel",
    template: "%s — Panel Examax",
  },
  robots: { index: false, follow: false },
};

/**
 * /dashboard — the learning platform's shell (components/dashboard). In
 * development it acts for the signed-in account's own examax-dev student
 * (lib/dashboard/data/account.server.ts, E4); signed out, it sends the
 * visitor to /login.
 *
 * While the platform is in public preview the dashboard is not part of the
 * public build (PRODUCT.md): without the switch (lib/dashboard/enabled.ts)
 * every route under it is a 404 in production, as /components is. Development
 * always serves it, and the dev panel's corner button links here. ShellErrorBoundary keeps a failing shell on the panel's
 * own error screen.
 */
export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  if (!DASHBOARD_ENABLED) notFound();
  // Everything below sits inside the switch's branch (B0): it is inlined at build time, so a build without the dashboard
  // drops these dynamic imports and the modules behind them (notFound() alone isn't enough for the bundler).
  if (DASHBOARD_ENABLED) {
    // E4: the signed-in account, checked with Main's server (getUser, as /welcome did), or the dev tool student.
    const { mainSession, signedInAccount, wantsDevStudent } = await import("@/lib/dashboard/data/account.server");
    let unreachable = false;
    if (!(await wantsDevStudent())) {
      const session = await mainSession();
      unreachable = session === "unreachable";
      // Signed out: the site's own 404, as for an address that never existed (E4, the user): nothing of the dashboard is
      // shown or hinted at. A session whose account was deleted elsewhere is told so (and its cookies cleared).
      if (session === "gone" || session === "none") {
        if (session === "gone") {
          // Deleted elsewhere (another device, /welcome): its examax-dev copy and photo go too, keyed on the token's own id.
          const gone = await signedInAccount();
          if (gone && process.env.NODE_ENV === "development") await (await import("@/lib/dashboard/data/forget.server")).forgetDevCopy(gone.id).catch(() => false);
          redirect("/auth/deleted");
        }
        // Settings' "Usuń konto" is a server action that ends the session, and Next re-renders the page in its answer: that
        // render must not be the site's 404 (it flashed before "/"). Only for the action that signed this request out
        // (it still carries Main's cookie); the tab then leaves for "/" by itself. A request with no session at all: 404.
        const { headers, cookies } = await import("next/headers");
        const action = (await headers()).has("next-action");
        const hadSession = (await cookies()).getAll().some((cookie) => /^sb-.*-auth-token/.test(cookie.name));
        // Nothing is rendered for it (a forged header and cookie get an empty answer, never the dashboard's chrome).
        if (!(action && hadSession)) notFound();
        return null;
      }
    }
    // A pending account is drawn in the onboarding's focus layout from the first byte, never the sidebar (E4).
    // F0: for a real account the server's state is the one the shell follows ("failed": its student couldn't be loaded).
    const { accountAppearance, accountEntry, accountEmail } = await import("@/lib/dashboard/data/account.server");
    // An account Main couldn't confirm: nothing of its student's is read or drawn (the pages that read some check it too).
    const [entry, email, appearance] = unreachable ? (["failed", null, null] as const) : await Promise.all([accountEntry(), accountEmail(), accountAppearance()]);
    const pending = entry === "pending";
    // The theme the arrival screen is drawn in on the server (E4): the account's own setting, or this browser's last one
    // (a cookie the shell writes) when the account's isn't known. Display only.
    const { cookies } = await import("next/headers");
    const stored = appearance ?? (await cookies()).get("examax-theme")?.value;
    const arrivalTheme = stored === "dark" || stored === "system" ? stored : "light";
    // The entry route's loop breaker (F0) asks for the failure screen with a short-lived cookie.
    // Payments switched off (STRIPE_CHECKOUT_ENABLED): the plans say so instead of failing on the press.
    const { checkoutEnabled } = await import("@/lib/stripe/request");
    const looped = (await cookies()).get("examax-entry-failed")?.value === "1";
    return (
      <ShellErrorBoundary>
        {/* The signed-in address from the first paint (F2): never a demo value. */}
        <AccountEmailProvider email={email}>
          <DashboardShell pendingOnboarding={pending} arrivalTheme={arrivalTheme} serverEntry={looped ? "failed" : entry} purchasesPaused={!checkoutEnabled()}>{unreachable ? null : children}</DashboardShell>
        </AccountEmailProvider>
      </ShellErrorBoundary>
    );
  }
  return null;
}
