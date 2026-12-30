import Link from "@/components/ui/Link";
import { Logo } from "@/components/ui/Logo";
import { ClientOnly } from "@/components/auth/ClientOnly";
import { Circles } from "@/components/tutors/login/Circles";
import { mainUrl } from "@/lib/tutorsUrl";
import { cn } from "@/lib/cn";
import styles from "@/components/tutors/login/login.module.css";

/*
 * The login page of teachers and tutors: what the product is and slanted rows of circles on the left (from 900px), the form on white on
 * the right, under a ruled sheet and a soft light that drifts along the top edge. The sheet and the light follow the
 * account pages' look (components/auth/AuthLayout.tsx), which is left as it is.
 */

const EDGES = "linear-gradient(to right, transparent, black 5% 95%, transparent), linear-gradient(to bottom, black, transparent 260px)";
/** 60px squares, drawn as two hairline gradients. */
const RULED = {
  backgroundImage: ["to right", "to bottom"].map((way) => `linear-gradient(${way}, color-mix(in srgb, currentColor 50%, transparent) 1px, transparent 1px)`).join(", "),
  backgroundSize: "60px 60px",
  backgroundPosition: "0 0, 0 -1px",
  /* Chrome before 120 knows only the prefixed names. */
  WebkitMaskImage: EDGES,
  WebkitMaskComposite: "source-in",
  maskImage: EDGES,
  maskComposite: "intersect",
} satisfies React.CSSProperties;

const LIGHT = "linear-gradient(90deg, transparent, #815ee0 8%, #d70b0b 24%, #dfb32a 38%, #74f691 52%, #4889e4 72%, #815ee0 92%, transparent)";

function Consent() {
  const link = "font-semibold text-steel transition-colors hover:text-graphite";
  return (
    <p className="px-20 py-8 text-center text-xs font-medium text-fog md:px-0">
      Kontynuując, akceptujesz{" "}
      <Link href={mainUrl("/legal/terms")} className={link}>
        Regulamin
      </Link>{" "}
      i{" "}
      <Link href={mainUrl("/legal/privacy")} className={link}>
        Politykę prywatności
      </Link>{" "}
      Examax
    </p>
  );
}

export function LoginFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative grid min-h-dvh bg-white min-[900px]:grid-cols-[440px_minmax(0,1fr)] lg:grid-cols-[595px_minmax(0,1fr)]">
      <Link
        href={mainUrl("/tutors")}
        aria-label="Examax dla nauczycieli"
        className="focus-ring absolute left-1/2 top-4 z-20 flex -translate-x-1/2 flex-col items-center gap-2 rounded-[4px] min-[900px]:left-4 min-[900px]:translate-x-0 lg:left-10 lg:top-10"
      >
        <Logo />
        <span className="text-body font-medium leading-5 text-slate">Dla nauczycieli</span>
      </Link>

      <aside className="sticky top-0 hidden h-dvh overflow-hidden border-r border-ash bg-canvas-muted min-[900px]:block">
        <p className="absolute left-4 top-[calc(50%-38px)] z-10 max-w-[460px] -translate-y-1/4 text-[28px] font-medium leading-9 tracking-[-0.02em] text-slate lg:left-10 lg:text-[32px] lg:leading-10">
          Lekcje, prace <br />
          i{"\u00a0"}postępy uczniów.
        </p>
        <Circles />
      </aside>

      <section className="relative">
        <div aria-hidden className="absolute inset-0 overflow-hidden">
          <div className="absolute inset-y-0 left-1/2 w-[1200px] -translate-x-1/2 text-ash" style={RULED} />
          <div className="absolute inset-x-0 top-0 h-28 opacity-30 [mask-image:linear-gradient(to_right,transparent,#000_16%_84%,transparent)]">
            {["", styles.back].map((way) => (
              <span key={way} className={cn("absolute left-1/2 top-[-69px] h-20 w-[140%]", styles.drift, way)}>
                <span className={cn("block size-full blur-[18px]", styles.breathe)} style={{ backgroundImage: LIGHT }} />
              </span>
            ))}
          </div>
        </div>
        {/* Centred, with never less than 96px above and below; the consent line has its own place at the foot, so the form's arrival moves nothing. */}
        <main className="relative flex min-h-dvh flex-col items-center justify-center py-24">
          {/* In the browser only: before the page is ready, a form of plain HTML would put what was typed into the address. */}
          <ClientOnly className="flex w-full flex-col items-center px-4">{children}</ClientOnly>
          <div className="absolute inset-x-0 bottom-0">
            <Consent />
          </div>
        </main>
      </section>
    </div>
  );
}
