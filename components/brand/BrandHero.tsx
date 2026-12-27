import { HeroArt } from "@/components/brand/HeroArt";
import { BRAND_KIT_ZIP } from "@/lib/brand";

/**
 * The brand page's opening, laid out as dub.co/brand's: black, the wordmark as a blueprint with coloured light circling behind it,
 * then the heading, a line and the download, which never wait for the light. It runs up under the navbar, which stays dark for as long as this is under it.
 */
export function BrandHero() {
  return (
    <section data-dark-hero aria-labelledby="brand-heading" className="relative -mt-14 overflow-hidden bg-black px-3 text-center">
      <HeroArt />

      <div className="relative flex flex-col items-center pb-[88px] pt-[308px] sm:pt-[420px] lg:pt-[675px]">
        <h1 id="brand-heading" className="font-satoshi text-4xl font-medium text-white sm:text-6xl sm:leading-[60px]">
          Marka Examax
        </h1>
        <p className="mt-6 max-w-[448px] text-balance text-base text-[#a3a3a3] sm:text-xl sm:leading-7">
          Wszystko, czego potrzebujesz, by&nbsp;dobrze pokazać Examax
        </p>
        <a
          href={BRAND_KIT_ZIP}
          download
          className="focus-ring mt-[17px] inline-flex h-[39px] items-center rounded-buttons border border-white bg-white px-5 text-body font-medium text-charcoal transition-all hover:ring-4 hover:ring-white/20"
        >
          Pobierz materiały
        </a>
      </div>
    </section>
  );
}
