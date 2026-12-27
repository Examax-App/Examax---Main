import type { Metadata } from "next";
import { Info } from "lucide-react";
import { AssetCard } from "@/components/brand/AssetCard";
import { BrandHero } from "@/components/brand/BrandHero";
import { BrandNav, type BrandSectionId } from "@/components/brand/BrandNav";
import { ColorCards } from "@/components/brand/ColorCards";
import { Slider } from "@/components/brand/Slider";
import { Footer } from "@/components/layout/Footer";
import { JsonLd } from "@/components/layout/JsonLd";
import { Navbar } from "@/components/layout/Navbar";
import { CtaBand } from "@/components/sections/CtaBand";
import Link from "@/components/ui/Link";
import { BRAND_LOGOS, BRAND_MOCKUPS, BRAND_SCREENS } from "@/lib/brand";
import { breadcrumbStructuredData, pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Marka",
  description: "Logo Examax w plikach SVG i PNG, kolory, zrzuty ekranu i zasady pisania nazwy. Materiały dla mediów, szkół i twórców.",
  path: "/brand",
  social: { title: "Marka Examax" },
});

/**
 * The brand page (27 Dec 2026): the name, the logo, the colours and pictures to download. Its layout follows
 * dub.co/brand, section for section; the drawings, pictures and words are our own.
 */

const SECTIONS: Array<{ id: BrandSectionId; title: string }> = [
  { id: "nazwa", title: "Nazwa" },
  { id: "logotyp", title: "Logotyp" },
  { id: "znak", title: "Znak" },
  { id: "kolory", title: "Kolory" },
  { id: "zrzuty-ekranu", title: "Zrzuty ekranu" },
  { id: "mockupy", title: "Mockupy" },
];

function Section({ id, badge, text, children }: { id: BrandSectionId; badge?: string; text: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-14 border-ash p-8 not-first:border-t sm:p-12">
      <div className="flex items-center gap-2">
        <h2 id={`${id}-heading`} className="font-satoshi text-2xl font-medium text-charcoal">
          {SECTIONS.find((section) => section.id === id)?.title}
        </h2>
        {badge ? <span className="rounded-full border border-silver px-2 py-px text-xs font-medium text-fog">{badge}</span> : null}
      </div>
      <p className="mt-3 text-pretty text-base text-fog">{text}</p>
      {children}
    </section>
  );
}

const STRONG = "font-medium text-charcoal";

export default function BrandPage() {
  return (
    <>
      <JsonLd data={breadcrumbStructuredData([{ name: "Marka", path: "/brand" }])} />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-buttons focus:bg-midnight-ink focus:px-4 focus:py-2 focus:text-white"
      >
        Przejdź do treści
      </a>
      <Navbar overDark />
      <main id="main" className="flex-1 bg-white">
        <BrandHero />

        <div className="px-4">
          <div className="mx-auto grid max-w-[var(--page-max-width)] border-x border-ash lg:grid-cols-[270px_minmax(0,1fr)]">
            <div className="border-r border-ash max-lg:hidden">
              <BrandNav items={SECTIONS} />
            </div>
            <div className="min-w-0">
              <Section
                id="nazwa"
                text={
                  <>
                    Nazwę Examax piszemy jednym słowem i&nbsp;wielką literą „E”. Nie „examax”, „EXAMAX” ani „Exa&nbsp;Max”. Nazwy części platformy też zaczynamy wielką
                    literą, na przykład Korepetytor&nbsp;AI.
                  </>
                }
              >
                <div className="mt-5 flex gap-3 rounded-cards border border-[#bfdbfe] bg-[#eff6ff] p-4 text-[15px] leading-6 text-steel">
                  <Info className="mt-0.5 size-5 shrink-0 text-electric-blue" strokeWidth={1.75} aria-hidden />
                  <p>
                    Nazwy <strong className={STRONG}>Examax</strong> nie odmieniamy. Piszemy „uczę się w&nbsp;Examax”, a&nbsp;nie „w&nbsp;Examaxie”.
                  </p>
                </div>
              </Section>

              <Section
                id="logotyp"
                badge="Zalecany"
                text={
                  <>
                    Logotyp to znak i&nbsp;nazwa Examax w&nbsp;jednym układzie. Używaj go na stronach, w&nbsp;prezentacjach i&nbsp;w&nbsp;druku. Nie zmieniaj proporcji, kroju
                    pisma ani odstępu między znakiem a&nbsp;nazwą. <strong className={STRONG}>Jeśli nie wiesz, której wersji użyć, wybierz logotyp.</strong>
                  </>
                }
              >
                <div className="mt-12 grid gap-6 sm:grid-cols-2">
                  <AssetCard art="wordmark" href={BRAND_LOGOS.wordmark.black} label="Pobierz czarny logotyp, SVG" />
                  <AssetCard art="wordmark" dark href={BRAND_LOGOS.wordmark.white} label="Pobierz biały logotyp, SVG" />
                </div>
              </Section>

              <Section
                id="znak"
                text={
                  <>
                    Znak to trzy ukośne pasy. Sprawdza się tam, gdzie brakuje miejsca na nazwę: w&nbsp;ikonie aplikacji, zdjęciu profilowym albo na małym nadruku. Nie
                    obracaj go, nie rozciągaj i&nbsp;nie dodawaj efektów.
                  </>
                }
              >
                <div className="mt-12 grid gap-6 sm:grid-cols-2">
                  <AssetCard art="mark" href={BRAND_LOGOS.mark.black} label="Pobierz czarny znak, SVG" />
                  <AssetCard art="mark" dark href={BRAND_LOGOS.mark.white} label="Pobierz biały znak, SVG" />
                </div>
              </Section>

              <Section
                id="kolory"
                text={
                  <>
                    Marka Examax jest czarno-biała. Tych dwóch kolorów używaj w&nbsp;materiałach o&nbsp;Examax. Pozostałe kolory, które widać na platformie, oznaczają
                    przedmioty i&nbsp;funkcje, więc nie stosuj ich w&nbsp;logo.
                  </>
                }
              >
                <ColorCards />
              </Section>

              <Section
                id="zrzuty-ekranu"
                text={
                  <>
                    Możesz użyć tych zrzutów w&nbsp;artykule, prezentacji lub wpisie o&nbsp;Examax. Nie zmieniaj ich treści i&nbsp;nie sugeruj współpracy, której nie ma.
                    Przykładowe dane na zrzutach nie należą do prawdziwych uczniów.
                  </>
                }
              >
                {BRAND_SCREENS.length ? <Slider label="Zrzuty ekranu" slides={BRAND_SCREENS} /> : null}
              </Section>

              <Section
                id="mockupy"
                text={
                  <>
                    Mockupy pokazują, jak zbudowane są logotyp i&nbsp;znak Examax. Możesz ich użyć w&nbsp;materiałach o&nbsp;Examax, bez zmiany logo i&nbsp;kolorów.
                  </>
                }
              >
                <Slider label="Mockupy" slides={BRAND_MOCKUPS} dark />
              </Section>
            </div>
          </div>
        </div>

        <div className="border-t border-ash px-4">
          <p className="mx-auto max-w-[var(--page-max-width)] border-x border-ash px-8 py-10 text-center text-base text-fog">
            Potrzebujesz innych materiałów lub masz pytanie o&nbsp;markę?{" "}
            <Link href="/contact/support" className="focus-ring rounded-[4px] text-charcoal underline underline-offset-4 transition-colors hover:text-fog">
              Napisz do nas
            </Link>
          </p>
        </div>

        <CtaBand />
      </main>
      <Footer />
    </>
  );
}
