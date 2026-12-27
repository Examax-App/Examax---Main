import { CardFeed } from "@/components/enterprise/CardFeed";
import { PolandGlobe } from "@/components/enterprise/PolandGlobe";
import { glue } from "@/components/enterprise/pieces";
import { Button } from "@/components/ui/Button";
import { Reveal } from "@/components/ui/Reveal";

const FACTS = [
  { label: "Egzamin ósmoklasisty", value: "2019–2026" },
  { label: "Matura", value: "2023–2026" },
  { label: "Przedmioty", value: "3" },
];

/** One exam for the whole country: the live globe on a light grey band, with papers arriving over its lower right. */
export function PolandSection() {
  return (
    <section aria-labelledby="poland-heading" className="relative overflow-clip border-b border-ash bg-canvas-muted px-4">
      <div className="relative mx-auto grid max-w-[var(--page-max-width)] border-x border-ash lg:min-h-[878px] lg:grid-cols-[370px_1fr] lg:items-center">
        <Reveal className="px-5 pt-12 sm:px-8 lg:py-16 lg:pl-[76px] lg:pr-0">
          <h2 id="poland-heading" className="font-satoshi text-3xl font-medium leading-[1.12] text-charcoal sm:text-4xl sm:leading-10">
            Te same zasady <br />w{"\u00a0"}całej Polsce
          </h2>
          <p className="mt-2 max-w-[420px] text-pretty text-body-lg text-steel sm:text-body-xl">
            {glue("Wszystkie szkoły rozwiązują te same arkusze i korzystają z tych samych zasad oceniania CKE.")}
          </p>
          <Button href="/simulation" variant="outline" className="mt-5">
            Zobacz symulację
          </Button>
          <dl className="mt-9 flex flex-wrap gap-x-10 gap-y-6 lg:mt-16 lg:flex-col lg:gap-y-8">
            {FACTS.map((fact) => (
              <div key={fact.label}>
                <dt className="text-body text-steel">{fact.label}</dt>
                <dd className="mt-1 text-2xl font-medium tabular-nums text-charcoal">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </Reveal>
        <div className="relative self-center pb-10 pt-2 lg:py-0">
          <PolandGlobe className="mx-auto w-full max-w-[360px] sm:max-w-[560px] lg:-ml-2 lg:w-[720px] lg:max-w-none" />
          <div aria-hidden className="pointer-events-none absolute bottom-6 right-5 w-[240px] lg:hidden">
            <CardFeed of="papers" show={1} />
          </div>
        </div>
        {/* Over the globe's lower right, well under Poland. */}
        <div aria-hidden className="pointer-events-none absolute bottom-[90px] right-[30px] hidden w-[240px] [mask-image:linear-gradient(to_bottom,#000_72%,transparent)] lg:block">
          <CardFeed of="papers" show={4} />
        </div>
      </div>
    </section>
  );
}
