import { ContactForm } from "@/components/contact/ContactForm";
import { glue } from "@/components/enterprise/pieces";
import { cn } from "@/lib/cn";

/** The page's close: the sales form (the one /contact/sales has, without the name) on the dark band. */
export function ContactBand() {
  return (
    <section id="kontakt" aria-labelledby="contact-heading" className="relative scroll-mt-14 overflow-clip bg-charcoal px-4">
      <div
        aria-hidden
        className="absolute inset-x-4 inset-y-0 mx-auto max-w-[var(--page-max-width)] border-x border-white/10 [mask-image:linear-gradient(to_bottom,#000_40%,transparent_85%)]"
        style={{
          backgroundImage: "linear-gradient(to right, rgb(255 255 255 / 0.045) 1px, transparent 1px), linear-gradient(to bottom, rgb(255 255 255 / 0.045) 1px, transparent 1px)",
          backgroundSize: "60px 60px",
        }}
      />
      <Dip />
      <div className="relative mx-auto max-w-[672px] pb-16 pt-14 sm:pb-28 sm:pt-24">
        <div className="sm:px-6">
          <h2 id="contact-heading" className={"font-satoshi text-3xl font-medium text-white sm:text-4xl sm:leading-10"}>
            Sprawdź Examax w szkole
          </h2>
          <p className="mt-2 max-w-[440px] text-pretty text-body-lg text-[#a3a3a3] sm:text-body-xl">
            {glue("Napisz, ilu uczniów przygotowujesz i do jakiego egzaminu. Odpowiemy z propozycją.")}
          </p>
        </div>
        <div className="mt-10 rounded-xl border border-white/[0.14] sm:p-4">
          <ContactForm kind="sales" dark />
        </div>
      </div>
    </section>
  );
}

/** The page above reaches down into the band: one centred dip with sides that slope in a slow wave. */
function Dip() {
  const side = "h-8 w-14 shrink-0 fill-white sm:h-16 sm:w-28";
  return (
    <div aria-hidden className="relative mx-auto flex w-[74%] max-w-[720px]">
      <svg viewBox="0 0 112 64" className={side}>
        <path d="M0 0C52 0 60 64 112 64V0Z" />
      </svg>
      <div className="-mx-px flex-1 bg-white" />
      <svg viewBox="0 0 112 64" className={cn(side, "-scale-x-100")}>
        <path d="M0 0C52 0 60 64 112 64V0Z" />
      </svg>
    </div>
  );
}
