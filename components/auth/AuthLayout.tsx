import Link from "@/components/ui/Link";
import { Logo } from "@/components/ui/Logo";
import { cn } from "@/lib/cn";
import { ClientOnly } from "@/components/auth/ClientOnly";
import { AuthPreview } from "@/components/auth/AuthPreview";

/*
 * The frame of the account pages (login, sign-up, verify, reset, welcome): a page of its own, not a layer over another.
 *
 * Left: the form on white, centred between the logo and the consent line, over a ruled sheet that fades out below the
 * logo. Right, from 900px: a still of the product, which stays in view while a short window scrolls the form.
 * Both halves carry the same soft spectrum light, behind the logo and at the panel's foot.
 */

const SPECTRUM = "conic-gradient(from 90deg, #ff0000 1.5%, #eab308 17.5%, #5cff80 32%, #1e00ff 47%, #855afc 61%, #3a8bfd 79.5%, #ff0000)";

/** 60px squares, drawn as two hairline gradients. */
const RULED = {
  backgroundImage: ["to right", "to bottom"].map((way) => `linear-gradient(${way}, color-mix(in srgb, currentColor 50%, transparent) 1px, transparent 1px)`).join(", "),
  backgroundSize: "60px 60px",
  backgroundPosition: "0 0, 0 -1px",
  maskImage: "linear-gradient(to right, transparent, black 5% 95%, transparent), linear-gradient(to bottom, black, transparent 320px)",
  maskComposite: "intersect",
} satisfies React.CSSProperties;

function Blur() {
  return <span className="absolute -inset-16 mix-blend-overlay blur-[50px] saturate-200" style={{ backgroundImage: SPECTRUM }} />;
}

/** The light: a strong pair that only tints what is under it, and a faint one that shows on plain white. */
function Spectrum({ className, strength }: { className: string; strength: string }) {
  const spot = cn("absolute left-1/2 size-20 -translate-x-1/2 scale-x-160", className);
  return (
    <div aria-hidden className="contents">
      <div className={cn(spot, "mix-blend-overlay")}>
        <Blur />
        <Blur />
      </div>
      <div className={cn(spot, strength)}>
        <Blur />
      </div>
    </div>
  );
}

function Consent() {
  const link = "font-semibold text-steel transition-colors hover:text-graphite";
  return (
    <p className="px-20 py-8 text-center text-xs font-medium text-fog md:px-0">
      Kontynuując, akceptujesz{" "}
      <Link href="/legal/terms" className={link}>
        Regulamin
      </Link>{" "}
      i{" "}
      <Link href="/legal/privacy" className={link}>
        Politykę prywatności
      </Link>{" "}
      Examax
    </p>
  );
}

/** `terms`: the consent line under the form — for screens where someone is about to sign in or sign up, not for an account they are already in. */
export function AuthLayout({ children, terms = true }: { children: React.ReactNode; terms?: boolean }) {
  return (
    <div className="grid min-h-dvh min-[900px]:grid-cols-[minmax(0,1fr)_440px] lg:grid-cols-[minmax(0,1fr)_595px]">
      <section className="relative">
        <div aria-hidden className="absolute inset-0 isolate overflow-hidden bg-white">
          <div className="absolute inset-y-0 left-1/2 w-[1200px] -translate-x-1/2 text-ash" style={RULED} />
          <Spectrum className="top-6 -translate-y-1/2" strength="opacity-10" />
        </div>

        <Link href="/" aria-label="Examax — strona główna" className="focus-ring absolute left-1/2 top-4 z-10 -translate-x-1/2 rounded-[4px] py-1">
          <Logo />
        </Link>

        {/* The space above and below the form shares the free height, never less than 96px above it, so it sits centred. */}
        <main className="relative flex min-h-dvh flex-col items-center before:min-h-24 before:grow before:basis-0">
          <ClientOnly className="relative flex w-full flex-col items-center justify-center px-4">{children}</ClientOnly>
          <div className={cn("flex grow basis-0 items-end", !terms && "min-h-24")}>{terms && <Consent />}</div>
        </main>
      </section>

      <aside className="sticky top-0 hidden h-dvh overflow-hidden border-l border-black/5 bg-canvas-muted min-[900px]:block">
        <Spectrum className="bottom-0 translate-y-1/2" strength="opacity-15" />
        <div className="relative h-full">
          <AuthPreview />
        </div>
      </aside>
    </div>
  );
}
