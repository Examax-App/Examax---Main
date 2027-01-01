import { GUIDE_PATHS } from "@/components/guides/paths";
import { day, dayNumber, E8, MATURA, plain } from "@/lib/exams2027";

/*
 * The guides at /poradniki: what the list, each page's metadata and the links between them say. The texts are in each
 * page's own file. `published` is the day a guide goes live, for search engines and the sitemap.
 */
export type Guide = { path: string; heading: string; /** The search title, when it says more than the heading. */ title: string; description: string; /** Its line in the list. */ line: string; published: string };

export { GUIDES_PATH } from "@/components/guides/paths";
/** The day the exam pages and the guides go live. */
export const PUBLISHED = "2027-01-01";

export const GUIDES = {
  learnWithExamax: {
    path: GUIDE_PATHS.learnWithExamax,
    heading: "Jak uczyć się z Examax",
    title: "Jak uczyć się z Examax krok po kroku",
    description: "Zacznij od symulacji, sprawdź, czego brakuje, i ćwicz zadania CKE z tych tematów. Sześć kroków nauki do matury i egzaminu ósmoklasisty.",
    line: "Symulacja, wynik i\u00a0treningi z\u00a0tego, co poszło źle.",
    published: PUBLISHED,
  },
  buildTraining: {
    path: GUIDE_PATHS.buildTraining,
    heading: "Jak ułożyć dobry trening",
    title: "Jak ułożyć dobry trening z zadań CKE",
    description: "Jak wybrać tematy, poziom, liczbę zadań i tryb treningu w Examax, a potem wrócić do błędów. Sześć kroków do matury i egzaminu ósmoklasisty.",
    line: "Tematy, poziom, liczba zadań i\u00a0tryb.",
    published: PUBLISHED,
  },
  prepareMatura: {
    path: GUIDE_PATHS.prepareMatura,
    heading: "Jak przygotować się do matury",
    title: `Jak przygotować się do matury ${MATURA.year}: plan nauki`,
    description: "Plan nauki do matury od stycznia do maja: od czego zacząć, ile powtarzać i kiedy pisać całe arkusze. Matematyka, polski i angielski.",
    line: `Plan od stycznia do pierwszego egzaminu, ${plain(day(MATURA.first))}.`,
    published: PUBLISHED,
  },
  beforeMatura: {
    path: GUIDE_PATHS.beforeMatura,
    heading: "Co robić przed maturą",
    title: "Co robić przed maturą: 3 miesiące, miesiąc, tydzień",
    description: "Co robić trzy miesiące, miesiąc, tydzień i dzień przed maturą, a co lepiej odpuścić. Lista na każdy etap i rzeczy, które trzeba zabrać.",
    line: "Trzy miesiące, miesiąc, tydzień i dzień przed egzaminem.",
    published: PUBLISHED,
  },
  improveMatura: {
    path: GUIDE_PATHS.improveMatura,
    heading: "Jak poprawić wynik matury",
    title: "Jak poprawić wynik matury: błędy, arkusze i czas",
    description: "Jak znaleźć tematy, które kosztują Cię najwięcej punktów, korzystać z zasad oceniania CKE i lepiej rozłożyć czas na maturze.",
    line: "Jak znaleźć słabe tematy i nie tracić punktów.",
    published: PUBLISHED,
  },
  prepareE8: {
    path: GUIDE_PATHS.prepareE8,
    heading: "Jak przygotować się do egzaminu ósmoklasisty",
    title: "Jak przygotować się do egzaminu ósmoklasisty",
    description: `Plan nauki do egzaminu ósmoklasisty ${E8.year}: co powtórzyć z matematyki, polskiego i angielskiego, kiedy pisać arkusze i jak spędzić ostatni tydzień.`,
    line: `Plan dla ósmej klasy na egzamin od ${dayNumber(E8.first)} do ${plain(day(E8.last))}.`,
    published: PUBLISHED,
  },
} satisfies Record<string, Guide>;
