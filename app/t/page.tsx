import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { buttonClass } from "@/components/dashboard/buttonClass";
import { DASHBOARD_ENABLED } from "@/lib/dashboard/enabled";
import { ErrorPage } from "@/components/ui/ErrorPage";

export const metadata: Metadata = { title: "Trening", robots: { index: false, follow: false } };

/** Where /t/<code> sends a code that opens nothing: unknown, run out or mistyped. Development only until BE2. */
export default async function UnknownSharePage() {
  if (!DASHBOARD_ENABLED) notFound();
  const { who } = await import("@/lib/dashboard/data/account.server");
  const signedIn = Boolean(await who());
  return (
    <main id="main" className="min-h-dvh bg-white">
      <ErrorPage
        title="Ten link nie działa"
        line="Poproś o nowy link do treningu."
        className="min-h-dvh"
        actions={
          <a href={signedIn ? "/dashboard" : "/"} className={buttonClass("primary", "md")}>
            {signedIn ? "Przejdź do panelu" : "Wróć na stronę główną"}
          </a>
        }
      />
    </main>
  );
}
