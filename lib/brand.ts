/*
 * What /brand offers for download. The files are in public/brand-kit, made by scripts/brand/kit.mjs, which also packs
 * them into the zip.
 */

const KIT = "/brand-kit";

export const BRAND_KIT_ZIP = `${KIT}/examax-marka.zip`;

export const BRAND_LOGOS = {
  wordmark: { black: `${KIT}/examax-logotyp-czarny.svg`, white: `${KIT}/examax-logotyp-bialy.svg` },
  mark: { black: `${KIT}/examax-znak-czarny.svg`, white: `${KIT}/examax-znak-bialy.svg` },
};

/**
 * The black mark for /brand's Znak section and its files only: stripes 57.2 of 202 thick instead of 54, same outer size and
 * slant, because white on black looks thicker than black on white. At the card's 60px a stripe is 17px and a gap 4.5px.
 * The site's own mark is BRAND_MARK_PATHS.
 */
export const BLACK_MARK_PATHS = ["M55.1 0H224L168.9 57.2H0z", "M55.1 72.4H224l-55.1 57.2H0z", "M55.1 144.8H224L168.9 202H0z"];

/** A slide: the full-size file and what it shows. A `blueprint` is drawn on the page itself; its file is only the download. */
export type BrandSlide = { file: string; alt: string; blueprint?: "wordmark" | "mark" };

/** 2400 × 1260. */
export const BRAND_SCREENS: BrandSlide[] = [
  ["start", "Start: plan na dziś i odpowiedzi z ostatnich 30 dni"],
  ["nowy-trening", "Nowy trening: przedmiot, tematy, poziom i liczba zadań"],
  ["roadmapa", "Roadmapa z matematyki"],
  ["postepy", "Postępy: odpowiedzi, poprawność i tematy"],
  ["symulacje", "Symulacje: arkusze egzaminacyjne"],
  ["arkusz", "Arkusz maturalny z matematyki w trakcie symulacji"],
  ["korepetytor-ai", "Rozmowa z Korepetytorem AI"],
  ["matematyka", "Strona przedmiotu: matematyka"],
].map(([name, alt]) => ({ file: `${KIT}/examax-ekran-${name}.jpg`, alt }));

/** 3600 × 1890. A new mockup is its file in public/brand-kit and one line here. */
export const BRAND_MOCKUPS: BrandSlide[] = [
  { file: `${KIT}/examax-mockup-logotyp.jpg`, alt: "Logotyp Examax jako rysunek techniczny", blueprint: "wordmark" },
  { file: `${KIT}/examax-mockup-znak.jpg`, alt: "Znak Examax jako rysunek techniczny", blueprint: "mark" },
];

export const BRAND_COLORS = [
  { name: "Examax jasny", rgb: "255, 255, 255", hex: "#FFFFFF" },
  { name: "Examax ciemny", rgb: "0, 0, 0", hex: "#000000" },
];
