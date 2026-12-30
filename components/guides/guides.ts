import { day, dayNumber, E8, MATURA, plain } from "@/lib/exams2027";

/*
 * The guides at /poradniki: what the list, each page's metadata and the links between them say. The texts are in each
 * page's own file. `published` is the day a guide goes live, for search engines and the sitemap.
 */
export type Guide = { path: string; heading: string; /** The search title, when it says more than the heading. */ title: string; description: string; /** Its line in the list. */ line: string; published: string };

export const GUIDES_PATH = "/poradniki";
/** The day the exam pages and the guides go live. */
export const PUBLISHED = "2026-12-30";

export const GUIDES = {
  prepareMatura: {
    path: "/poradniki/jak-przygotowac-sie-do-matury",
    heading: "Jak przygotować się do matury",
    title: `Jak przygotować się do matury ${MATURA.year}: plan nauki`,
    description: "Plan nauki do matury od stycznia do maja: od czego zacząć, ile powtarzać i kiedy pisać całe arkusze. Matematyka, polski i angielski.",
    line: `Plan od stycznia do pierwszego egzaminu, ${plain(day(MATURA.first))}.`,
    published: PUBLISHED,
  },
  beforeMatura: {
    path: "/poradniki/co-robic-przed-matura",
    heading: "Co robić przed maturą",
    title: "Co robić przed maturą: 3 miesiące, miesiąc, tydzień",
    description: "Co robić trzy miesiące, miesiąc, tydzień i dzień przed maturą, a co lepiej odpuścić. Lista na każdy etap i rzeczy, które trzeba zabrać.",
    line: "Trzy miesiące, miesiąc, tydzień i dzień przed egzaminem.",
    published: PUBLISHED,
  },
  improveMatura: {
    path: "/poradniki/jak-poprawic-wynik-matury",
    heading: "Jak poprawić wynik matury",
    title: "Jak poprawić wynik matury: błędy, arkusze i czas",
    description: "Jak znaleźć tematy, które kosztują Cię najwięcej punktów, korzystać z zasad oceniania CKE i lepiej rozłożyć czas na maturze.",
    line: "Jak znaleźć słabe tematy i nie tracić punktów.",
    published: PUBLISHED,
  },
  prepareE8: {
    path: "/poradniki/jak-przygotowac-sie-do-egzaminu-osmoklasisty",
    heading: "Jak przygotować się do egzaminu ósmoklasisty",
    title: "Jak przygotować się do egzaminu ósmoklasisty",
    description: `Plan nauki do egzaminu ósmoklasisty ${E8.year}: co powtórzyć z matematyki, polskiego i angielskiego, kiedy pisać arkusze i jak spędzić ostatni tydzień.`,
    line: `Plan dla ósmej klasy na egzamin od ${dayNumber(E8.first)} do ${plain(day(E8.last))}.`,
    published: PUBLISHED,
  },
} satisfies Record<string, Guide>;
