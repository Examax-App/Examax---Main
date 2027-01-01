import { School } from "lucide-react";
import { glue } from "@/components/enterprise/pieces";
import { SchoolsStage } from "@/components/enterprise/SchoolsStage";
import { Button } from "@/components/ui/Button";

/**
 * The top of /enterprise: who it is for, the two ways on, and what a teacher
 * would do in Examax, in the hero film's own window. Schools don't have these
 * screens yet, so the line under the buttons says that theirs is prepared
 * after a talk; it stays as long as that is true.
 */
export function SchoolsHero() {
  return (
    <section aria-labelledby="schools-heading" className="relative overflow-clip border-b border-ash bg-white px-4">
      <div className="relative mx-auto max-w-[var(--page-max-width)] border-x border-ash">
        <Wash />
        <div className="relative flex flex-col items-center px-5 pb-12 pt-14 text-center sm:pb-20 sm:pt-16">
          <p className="flex items-center gap-2 rounded-full border border-ash bg-white px-3 py-1 text-xs font-medium text-slate">
            <School className="size-3.5" strokeWidth={2} aria-hidden />
            Examax dla szkół
          </p>
          <h1 id="schools-heading" className="mt-5 font-satoshi text-3xl font-medium text-charcoal sm:text-5xl sm:leading-[1.15]">
            Przygotuj uczniów <br />
            do{"\u00a0"}egzaminu CKE
          </h1>
          <p className="mt-4 max-w-[540px] text-balance text-body-xl text-steel sm:text-subheading">
            {glue("Oficjalne zadania CKE, pełne arkusze egzaminacyjne i indywidualna roadmapa nauki dla każdego ucznia.")}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button href="#kontakt">Napisz do nas</Button>
            <Button href="/pricing#enterprise" variant="outline">
              Zobacz cennik
            </Button>
          </div>
          <p className="mt-4 text-balance text-body text-fog">{glue("Wersję dla szkoły przygotowujemy po\u00a0rozmowie.")}</p>
        </div>
        <SchoolsStage />
      </div>
    </section>
  );
}

/** Two soft lights from the column's sides, lavender and warm yellow, gone before its top and foot. */
function Wash() {
  return (
    <div
      aria-hidden
      className="absolute inset-0 [mask-image:linear-gradient(to_bottom,transparent_4%,#000_42%,transparent_78%)]"
      style={{
        backgroundImage: [
          "radial-gradient(52% 40% at 0% 45%, rgb(167 139 250 / 0.2), transparent)",
          "radial-gradient(52% 40% at 100% 45%, rgb(250 204 21 / 0.13), transparent)",
        ].join(", "),
      }}
    />
  );
}
