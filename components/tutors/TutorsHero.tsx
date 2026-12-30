import { CalendarDays, ClipboardList, FolderOpen, PenLine, Presentation, TrendingUp, Users } from "lucide-react";
import { glue } from "@/components/enterprise/pieces";
import { Ribbon } from "@/components/tutors/Ribbon";
import { Button } from "@/components/ui/Button";
import { TUTORS_LOGIN } from "@/lib/tutorsUrl";

/** The product in six words; each goes to where the page shows it. */
const PARTS = [
  { label: "Uczniowie", href: "#uczniowie", icon: Users },
  { label: "Kalendarz", href: "#kalendarz", icon: CalendarDays },
  { label: "Tablica", href: "#tablica", icon: PenLine },
  { label: "Zadania domowe", href: "#zadania", icon: ClipboardList },
  { label: "Materiały", href: "#materialy", icon: FolderOpen },
  { label: "Postępy", href: "#postepy", icon: TrendingUp },
];

/** The top of /tutors: what it is, that it isn't here yet, and the ribbon. */
export function TutorsHero() {
  return (
    <section aria-labelledby="tutors-heading" className="relative overflow-clip border-b border-ash bg-white">
      <div className="relative overflow-clip px-4">
        {/* The page's two side lines, under the ribbon. */}
        <div aria-hidden className="absolute inset-x-4 inset-y-0 mx-auto max-w-[var(--page-max-width)] border-x border-ash" />
        <Ribbon className="absolute right-[-120px] top-[-24px] h-[270px] w-[320px] opacity-60 max-lg:[mask-image:linear-gradient(to_bottom,#000_calc(100%-90px),transparent)] sm:right-[-345px] md:right-[-300px] sm:top-0 sm:h-[507px] sm:w-[600px] lg:left-[calc(50%-94px)] lg:right-auto lg:h-[878px] lg:w-[1040px] lg:opacity-100" />
        <div className="relative mx-auto flex max-w-[var(--page-max-width)] flex-col items-start border-x border-transparent px-5 pb-16 pt-[232px] sm:px-8 sm:pb-24 sm:pt-32 lg:min-h-[640px] lg:justify-center lg:py-20">
          <p className="flex items-center gap-2 rounded-full border border-ash bg-white px-3 py-1 text-xs font-medium text-slate">
            <Presentation className="size-3.5" strokeWidth={2} aria-hidden />
            Examax Korepetycje
            <span className="border-l border-ash pl-2 text-electric-blue">Wkrótce</span>
          </p>
          <h1 id="tutors-heading" className="mt-6 font-satoshi text-[36px] font-medium leading-[1.12] text-charcoal md:text-[44px] lg:text-5xl lg:leading-[1.12]">
            Twoja platforma <br />
            <span className="text-fog">do{"\u00a0"}prowadzenia korepetycji.</span>
          </h1>
          <p className="mt-5 max-w-[440px] text-pretty text-body-xl text-steel">{glue("Planujesz lekcje, uczysz na wspólnej tablicy i zadajesz prace domowe.")}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button href="#mozliwosci" className="min-h-10">Zobacz, jak to działa</Button>
            <Button href={TUTORS_LOGIN} variant="outline" className="min-h-10">
              Zaloguj się
            </Button>
          </div>
          <p className="mt-5 max-w-[340px] text-pretty text-body text-steel sm:max-w-none">{glue("Pracujemy nad tym. Obrazy na stronie pokazują, co powstaje.")}</p>
        </div>
      </div>
      <div className="relative border-t border-ash bg-white px-4">
        <nav aria-label="Części Examax Korepetycje" className="mx-auto grid max-w-[var(--page-max-width)] grid-cols-2 border-x border-ash sm:grid-cols-3 lg:grid-cols-6">
          {PARTS.map(({ label, href, icon: Icon }, index) => (
            <a
              key={label}
              href={href}
              className={`focus-ring flex h-16 items-center justify-center gap-2 border-ash px-2 text-body font-medium text-slate transition-colors duration-150 hover:bg-canvas-muted hover:text-charcoal lg:h-20 lg:border-l lg:border-t-0 lg:first:border-l-0 ${index % 2 ? "max-sm:border-l" : ""} ${index % 3 ? "sm:max-lg:border-l" : ""} ${index > 1 ? "max-sm:border-t" : ""} ${index > 2 ? "sm:max-lg:border-t" : ""}`}
            >
              <Icon className="size-4 text-fog" strokeWidth={1.75} aria-hidden />
              {label}
            </a>
          ))}
        </nav>
      </div>
    </section>
  );
}
