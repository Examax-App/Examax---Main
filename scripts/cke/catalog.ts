/*
 * Every CKE paper in scope, one entry per paper. Links and metadata only: the
 * documents stay on cke.gov.pl, and the local copies live in .cke-cache/
 * (scripts/cke/paths.ts), which is never committed.
 *
 * Scope: Egzamin ósmoklasisty (2019–2026) and Matura formuła 2023 (PP, PR);
 * matematyka, język polski, język angielski; CKE material with an official key
 * or zasady only. source_kind says what each entry is:
 *   exam           the real sessions (maj; E8 2020 in June)
 *   probny         próbne egzaminy (E8 2020, 2021, 2026; Matura marzec 2026)
 *   diagnostyczny  Matura arkusze diagnostyczne (IX 2022, XII 2022–2024) and E8 XII 2024
 *   pokazowy       arkusze pokazowe (E8 2017, 2018; Matura III 2022)
 *   informator     the current informatory (E8 2025, Matura EM2024)
 *   zbior          CKE's maths zbiory for formuła 2023 and the E8 "Zestawy zadań powtórkowych" (2020)
 * The standard arkusz only (symbol "-100-", wersja A / X). Adapted versions
 * (-200-, -400-, -660-, -700-…), version B / Y, papers for Ukrainian citizens,
 * formuła 2015, the oral matura and the bilingual level are left out.
 *
 * Source: the year pages under cke.gov.pl/egzamin-osmoklasisty/arkusze/ and
 * cke.gov.pl/egzamin-maturalny/egzamin-maturalny-w-formule-2023/arkusze/, the
 * "Sprawozdanie z egzaminu …" pages, and the informatory page (wzory).
 * held_on, minutes and cke_code are as printed on each arkusz cover, except
 * E8 2020: its covers print April, but CKE moved that session to 16–18 June
 * 2020 ("Informacja o egzaminie ósmoklasisty przeprowadzanym od 16 do 18
 * czerwca 2020 r. (w terminie głównym)"), so held_on and the slug use June.
 * Checked on 2026-11-14. Neither CKE nor the OKE sites publish termin
 * dodatkowy (czerwiec) or poprawkowy (sierpień) papers: the OKE arkusze pages
 * link back to CKE's year pages, and those list the main session only.
 * Slugs: exam papers `matura-<yyyy>-<mm>-<sub>-<pp|pr>` / `e8-<yyyy>-<mm>-<sub>`;
 * dated material `<matura|e8>-<kind>-<yyyy>-<mm>-<sub>[-<lvl>]`; informatory
 * and zbiory `<matura|e8>-<kind>-<yyyy>-<sub>[-<lvl>]` (the edition year).
 * Diagnostic, próbne and pokazowe papers have no sprawozdanie with per-task
 * łatwość, so their facility stays null. The Matura English informator covers
 * both levels; it is listed twice (PP, PR) and each entry imports its own level.
 * The E8 zestawy mix subjects per day; each subject's entry imports its own part.
 *
 * Notes on shapes:
 * - Matura język polski PP has two arkusze (P1 testy, P2 wypracowanie), each
 *   with its own zasady; cke_code lists both symbols.
 * - E8 matematyka from XII 2024 prints the open tasks (15–20) only on the
 *   "Karta rozwiązań zadań (otwartych)", listed as the second arkusz; one
 *   zasady covers both.
 * - One zasady file often covers several variants (e.g. "OPOP-100-400-500-…").
 * - The E8 English sprawozdanie covers every foreign language in one file; the
 *   Matura sprawozdania cover both levels of a subject.
 * - E8 English audio: the standard recording is in `audio`; the one with longer
 *   pauses ("-WP-") is in `audio_never_import`, never fetched or imported.
 *   CKE published no audio for E8 English 2019 and 2020.
 *
 *   pnpm cke:check     checks every link below
 */

export type Exam = "e8" | "mp" | "mr";
export type Subject = "math" | "polish" | "english";
export type Session = "main" | "additional" | "resit";
/** What kind of CKE material a paper is. Only "exam" papers can be a simulation. */
export type SourceKind = "exam" | "probny" | "diagnostyczny" | "pokazowy" | "informator" | "zbior";

export type PaperDocuments = {
  /** The task booklet(s), in order: one file, or Arkusz 1 and Arkusz 2 for Matura polski PP. */
  arkusz: string[];
  /** Zasady oceniania, one per arkusz. Empty for informatory and the maths zbiory, which print their answers and criteria in the same document. */
  zasady: string[];
  sprawozdanie: string | null;
  /** Wybrane wzory matematyczne (Matura maths only). */
  wzory: string | null;
  /** Transkrypcja nagrań (English only). */
  transkrypcja: string | null;
  /** Listening recordings for the standard arkusz (English only): what students hear. */
  audio: string[];
  /** CKE's other recordings for the same arkusz (longer pauses, "-WP-"): listed for completeness, never fetched or imported. */
  audio_never_import: string[];
};

export type CatalogPaper = {
  slug: string;
  exam: Exam;
  subject: Subject;
  year: number;
  session: Session;
  source_kind: SourceKind;
  /** The sitting date as printed; null when the material was never sat (pokazowy, informator, zbior) or the cover prints none. */
  held_on: string | null;
  cke_code: string | null;
  /** As printed; null for informatory and zbiory. */
  minutes: number | null;
  calculator: boolean;
  formula_sheet: boolean;
  documents: PaperDocuments;
};

/** Practice and showcase material CKE also publishes. Never imported as exam papers; listed for a later decision. */
export type Candidate = {
  kind: "probny" | "pokazowy" | "informator";
  exam: Exam;
  subject: Subject;
  title: string;
  page: string;
  documents: Partial<PaperDocuments>;
};

const WZORY_EM2023 = "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informatory/wybrane_wzory_matematyczne_EM2023.pdf";

export const CATALOG: readonly CatalogPaper[] = [
  // ── Egzamin ósmoklasisty 2026 ───────────────────────────────────
  {
    slug: "e8-2026-05-mat", exam: "e8", subject: "math", year: 2026, session: "main", source_kind: "exam", held_on: "2026-05-12",
    cke_code: "OMAP-100-2605", minutes: 125, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2026/matematyka/OMAP-100-X-2605-zeszyt-zadan.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2026/matematyka/Karta-rozwiazan-zadan-otwartych-2605.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2026/matematyka/OMAP-100-2605-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2026/egzamin_osmoklasisty_matematyka_sprawozdanie_2026.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-2026-05-pol", exam: "e8", subject: "polish", year: 2026, session: "main", source_kind: "exam", held_on: "2026-05-11",
    cke_code: "OPOP-100-2605", minutes: 150, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2026/jezyk_polski/OPOP-100-X-2605-zeszyt-zadan.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2026/jezyk_polski/OPOP-100-400-500-660-2605-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2026/egzamin_osmoklasisty_jezyk_polski_sprawozdanie_2026.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-2026-05-ang", exam: "e8", subject: "english", year: 2026, session: "main", source_kind: "exam", held_on: "2026-05-13",
    cke_code: "OJAP-100-2605", minutes: 110, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2026/jezyk_angielski/OJAP-100-X-2605-zeszyt-zadan.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2026/jezyk_angielski/OJAP-100-200-400-500-K00-2605-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2026/egzamin_osmoklasisty_jezyki_obce_sprawozdanie_2026.pdf",
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2026/jezyk_angielski/OJAP-100-200-400-500-660-K00-2605-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2026/jezyk_angielski/OJAP-100-2605.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2026/jezyk_angielski/OJAP-100-WP-2605.mp3",
      ],
    },
  },

  // ── Egzamin ósmoklasisty 2025 ───────────────────────────────────
  {
    slug: "e8-2025-05-mat", exam: "e8", subject: "math", year: 2025, session: "main", source_kind: "exam", held_on: "2025-05-14",
    cke_code: "OMAP-100-2505", minutes: 125, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2025/matematyka/OMAP-100-X-2505-zeszyt-zadan.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2025/matematyka/Karta-rozwiazan-zadan-matematyka-2505.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2025/matematyka/OMAP-100-2505-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2025/sprawozdanie/egzamin_osmoklasisty_matematyka_sprawozdanie_2025.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-2025-05-pol", exam: "e8", subject: "polish", year: 2025, session: "main", source_kind: "exam", held_on: "2025-05-13",
    cke_code: "OPOP-100-2505", minutes: 150, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2025/jezyk_polski/OPOP-100-X-2505-zeszyt-zadan.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2025/jezyk_polski/OPOP-100-400-500-660-2505-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2025/sprawozdanie/egzamin_osmoklasisty_jezyk_polski_sprawozdanie_2025.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-2025-05-ang", exam: "e8", subject: "english", year: 2025, session: "main", source_kind: "exam", held_on: "2025-05-15",
    cke_code: "OJAP-100-2505", minutes: 110, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2025/jezyk_angielski/OJAP-100-X-2505-zeszyt-zadan.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2025/jezyk_angielski/OJAP-100-200-400-500-660-K00-2505-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2025/sprawozdanie/egzamin_osmoklasisty_jezyki_obce_sprawozdanie_2025.pdf",
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2025/jezyk_angielski/OJAP-100-200-400-500-660-K00-2505_OJAU-100-2505-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2025/jezyk_angielski/OJAP-100-2505_OJAU-100-2505.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2025/jezyk_angielski/OJAP-100-WP-2505_OJAU-100-WP-2505.mp3",
      ],
    },
  },

  // ── Egzamin ósmoklasisty 2024 ───────────────────────────────────
  {
    slug: "e8-2024-05-mat", exam: "e8", subject: "math", year: 2024, session: "main", source_kind: "exam", held_on: "2024-05-15",
    cke_code: "OMAP-100-2405", minutes: 100, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2024/matematyka/OMAP-100-X-2405-zeszyt-zadan.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2024/matematyka/OMAP-100-2405-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2024/sprawozdanie/egzamin_osmoklasisty_matematyka_sprawozdanie_2024.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-2024-05-pol", exam: "e8", subject: "polish", year: 2024, session: "main", source_kind: "exam", held_on: "2024-05-14",
    cke_code: "OPOP-100-2405", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2024/jezyk_polski/OPOP-100-X-2405-zeszyt-zadan.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2024/jezyk_polski/OPOP-100-400-500-660-2405-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2024/sprawozdanie/egzamin_osmoklasisty_jezyk_polski_sprawozdanie_2024.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-2024-05-ang", exam: "e8", subject: "english", year: 2024, session: "main", source_kind: "exam", held_on: "2024-05-16",
    cke_code: "OJAP-100-2405", minutes: 90, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2024/jezyk_angielski/OJAP-100-X-2405-zeszyt-zadan.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2024/jezyk_angielski/OJAP-100-200-400-500-660-K00-2405-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2024/sprawozdanie/egzamin_osmoklasisty_jezyki_obce_sprawozdanie_2024.pdf",
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2024/jezyk_angielski/OJAP-100-200-400-500-660-K00-2405-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2024/jezyk_angielski/OJAP-100-2405.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2024/jezyk_angielski/OJAP-100-WP-2405.mp3",
      ],
    },
  },

  // ── Egzamin ósmoklasisty 2023 ───────────────────────────────────
  {
    slug: "e8-2023-05-mat", exam: "e8", subject: "math", year: 2023, session: "main", source_kind: "exam", held_on: "2023-05-24",
    cke_code: "OMAP-100-2305", minutes: 100, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2023/matematyka/OMAP-100-2305.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2023/matematyka/OMAP-100-2305-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2023/sprawozdanie/EO_matematyka_sprawozdanie_2023.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-2023-05-pol", exam: "e8", subject: "polish", year: 2023, session: "main", source_kind: "exam", held_on: "2023-05-23",
    cke_code: "OPOP-100-2305", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2023/jezyk_polski/OPOP-100-2305.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2023/jezyk_polski/OPOP-100-400-500-2305-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2023/sprawozdanie/EO_jezyk%20polski_sprawozdanie_2023.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-2023-05-ang", exam: "e8", subject: "english", year: 2023, session: "main", source_kind: "exam", held_on: "2023-05-25",
    cke_code: "OJAP-100-2305", minutes: 90, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2023/jezyk_angielski/OJAP-100-2305.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2023/jezyk_angielski/OJAP-100-200-400-500-600-2305-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2023/sprawozdanie/egzamin_osmoklasisty_jezyki_obce_sprawozdanie_2023.pdf",
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2023/jezyk_angielski/OJAP-100-200-400-500-600-2305-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2023/jezyk_angielski/OJAP-100-2305.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2023/jezyk_angielski/OJAP-100-WP-2305.mp3",
      ],
    },
  },

  // ── Egzamin ósmoklasisty 2022 ───────────────────────────────────
  {
    slug: "e8-2022-05-mat", exam: "e8", subject: "math", year: 2022, session: "main", source_kind: "exam", held_on: "2022-05-25",
    cke_code: "OMAP-100-2205", minutes: 100, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2022/matematyka/OMAP-100-2205.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2022/zasady_oceniania/Matematyka/OMAP-100-2205-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2022/sprawozdanie/EO_matematyka_sprawozdanie_2022.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-2022-05-pol", exam: "e8", subject: "polish", year: 2022, session: "main", source_kind: "exam", held_on: "2022-05-24",
    cke_code: "OPOP-100-2205", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2022/jezyk_polski/OPOP-100-2205.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2022/zasady_oceniania/Jezyk_polski/OPOP-100-400-500-2205-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2022/sprawozdanie/EO_j%C4%99zyk%20polski_sprawozdanie_2022.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-2022-05-ang", exam: "e8", subject: "english", year: 2022, session: "main", source_kind: "exam", held_on: "2022-05-26",
    cke_code: "OJAP-100-2205", minutes: 90, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2022/jezyk_angielski/OJAP-100-2205.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2022/zasady_oceniania/Jezyk_angielski/OJAP-100-200-400-500-600-2205-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2022/sprawozdanie/egzamin_osmoklasisty_jezyki_obce_sprawozdanie_2022.pdf",
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2022/jezyk_angielski/OJAP-100-200-400-500-600-2205-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2022/jezyk_angielski/OJAP-100-2205.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2022/jezyk_angielski/OJAP-100-WP-2205.mp3",
      ],
    },
  },

  // ── Egzamin ósmoklasisty 2021 ───────────────────────────────────
  {
    slug: "e8-2021-05-mat", exam: "e8", subject: "math", year: 2021, session: "main", source_kind: "exam", held_on: "2021-05-26",
    cke_code: "OMAP-100-2105", minutes: 100, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2021/matematyka/OMAP-100-X-2105.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2021/zasady_oceniania/matematyka/OMAP-100-2105-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2021/sprawozdanie/EO_matematyka_sprawozdanie_2021.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-2021-05-pol", exam: "e8", subject: "polish", year: 2021, session: "main", source_kind: "exam", held_on: "2021-05-25",
    cke_code: "OPOP-100-2105", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2021/jezyk_polski/OPOP-100-X-2105.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2021/zasady_oceniania/polski/OPOP-100-400-500-2105-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2021/sprawozdanie/EO_j%C4%99zyk_polski_sprawozdanie_2021.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-2021-05-ang", exam: "e8", subject: "english", year: 2021, session: "main", source_kind: "exam", held_on: "2021-05-27",
    cke_code: "OJAP-100-2105", minutes: 90, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2021/jezyk_angielski/OJAP-100-2105.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2021/zasady_oceniania/angielski/OJAP-100-200-400-500-2105-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2021/sprawozdanie/egzamin_osmoklasisty_jezyki_obce_sprawozdanie_2021.pdf",
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2021/jezyk_angielski/OJAP-100-200-400-500-2105-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2021/jezyk_angielski/OJAP-100-2105.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2021/jezyk_angielski/OJAP-WP-2105.mp3",
      ],
    },
  },

  // ── Egzamin ósmoklasisty 2020 ───────────────────────────────────
  {
    slug: "e8-2020-06-mat", exam: "e8", subject: "math", year: 2020, session: "main", source_kind: "exam", held_on: "2020-06-17",
    cke_code: "OMAP-100-2004", minutes: 100, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2020/matematyka/OMAP-100-2004.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2020/zasady_oceniania/matematyka/OMAP-100-2004-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2020/sprawozdania/E8_Matematyka_sprawozdanie.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-2020-06-pol", exam: "e8", subject: "polish", year: 2020, session: "main", source_kind: "exam", held_on: "2020-06-16",
    cke_code: "OPOP-100-2004", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2020/jezyk_polski/OPOP-100-2004.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2020/zasady_oceniania/jezyk_polski/OPOP-100-2004-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2020/sprawozdania/E8_J%C4%99zyk%20polski_sprawozdanie.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-2020-06-ang", exam: "e8", subject: "english", year: 2020, session: "main", source_kind: "exam", held_on: "2020-06-18",
    cke_code: "OJAP-100-2004", minutes: 90, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2020/jezyki/OJAP-100-2004.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2020/zasady_oceniania/angielski/OJAP-100-2004-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2020/sprawozdania/E8_J%C4%99zyki_obce_sprawozdanie_.pdf",
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2020/jezyki/OJAP-100-2004-transkrypcja.pdf",
      audio: [],
      audio_never_import: [],
    },
  },

  // ── Egzamin ósmoklasisty 2019 ───────────────────────────────────
  {
    slug: "e8-2019-04-mat", exam: "e8", subject: "math", year: 2019, session: "main", source_kind: "exam", held_on: "2019-04-16",
    cke_code: "OMAP-100-1904", minutes: 100, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2019/matematyka/Arkusz_OMAP-100-1904.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2019/zasady_oceniania/matematyka/Zasady_oceniania_OMAP-100-1904.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2019/sprawozdania/egzamin%20osmoklasisty_matematyka_sprawozdanie%202019.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-2019-04-pol", exam: "e8", subject: "polish", year: 2019, session: "main", source_kind: "exam", held_on: "2019-04-15",
    cke_code: "OPOP-100-1904", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2019/jezyk_polski/Arkusz_OPOP-100-1904.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2019/zasady_oceniania/jezyk_polski/Zasady_oceniania_OPOP-100-1904.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2019/sprawozdania/egzamin%20osmoklasisty_j%C4%99zyk%20polski_sprawozdanie%202019.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-2019-04-ang", exam: "e8", subject: "english", year: 2019, session: "main", source_kind: "exam", held_on: "2019-04-17",
    cke_code: "OJAP-100-1904", minutes: 90, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2019/jezyki/OJAP-100-1904.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2019/zasady_oceniania/angielski/OJAP-100-1904-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informacje_o_wynikach/2019/sprawozdania/egzamin%20osmoklasisty_jezyki%20obce_sprawozdanie_2019.pdf",
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze-egzaminacyjne/2019/jezyki/OJAP-100-1904-transkrypcja.pdf",
      audio: [],
      audio_never_import: [],
    },
  },

  // ── Matura (formuła 2023) 2026 ──────────────────────────────────
  {
    slug: "matura-2026-05-mat-pp", exam: "mp", subject: "math", year: 2026, session: "main", source_kind: "exam", held_on: "2026-05-05",
    cke_code: "MMAP-P0-100-2605", minutes: 180, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Matematyka/poziom_podstawowy/MMAP-P0-100-A-2605-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Matematyka/poziom_podstawowy/MMAP-P0-100-2605-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2026/sprawozdanie_matura_2026_matematyka.pdf",
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2026-05-mat-pr", exam: "mr", subject: "math", year: 2026, session: "main", source_kind: "exam", held_on: "2026-05-11",
    cke_code: "MMAP-R0-100-2605", minutes: 180, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Matematyka/poziom_rozszerzony/MMAP-R0-100-A-2605-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Matematyka/poziom_rozszerzony/MMAP-R0-100-2605-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2026/sprawozdanie_matura_2026_matematyka.pdf",
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2026-05-pol-pp", exam: "mp", subject: "polish", year: 2026, session: "main", source_kind: "exam", held_on: "2026-05-04",
    cke_code: "MPOP-P1-100-2605, MPOP-P2-100-2605", minutes: 240, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Jezyk_polski/poziom_podstawowy/MPOP-P1-100-A-2605-arkusz.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Jezyk_polski/poziom_podstawowy/MPOP-P2-100-A-2605-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Jezyk_polski/poziom_podstawowy/MPOP-P1-100-2605-zasady.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Jezyk_polski/poziom_podstawowy/MPOP-P2-100-2605-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2026/sprawozdanie_matura_2026_polski.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2026-05-pol-pr", exam: "mr", subject: "polish", year: 2026, session: "main", source_kind: "exam", held_on: "2026-05-20",
    cke_code: "MPOP-R0-100-2605", minutes: 210, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Jezyk_polski/poziom_rozszerzony/MPOP-R0-100-A-2605-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Jezyk_polski/poziom_rozszerzony/MPOP-R0-100-2605-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2026/sprawozdanie_matura_2026_polski.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2026-05-ang-pp", exam: "mp", subject: "english", year: 2026, session: "main", source_kind: "exam", held_on: "2026-05-06",
    cke_code: "MJAP-P0-100-2605", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Jezyk_angielski/poziom_podstawowy/MJAP-P0-100-A-2605-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Jezyk_angielski/poziom_podstawowy/MJAP-P0-100-200-660-2605-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2026/sprawozdanie_matura_2026_angielski_F23.pdf",
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Jezyk_angielski/poziom_podstawowy/MJAP-P0-100-200-660-2605-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Jezyk_angielski/poziom_podstawowy/MJAP-P-100-2605.mp3",
      ],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2026-05-ang-pr", exam: "mr", subject: "english", year: 2026, session: "main", source_kind: "exam", held_on: "2026-05-07",
    cke_code: "MJAP-R0-100-2605", minutes: 150, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Jezyk_angielski/poziom_rozszerzony/MJAP-R0-100-A-2605-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Jezyk_angielski/poziom_rozszerzony/MJAP-R0-100-200-2605-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2026/sprawozdanie_matura_2026_angielski_F23.pdf",
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Jezyk_angielski/poziom_rozszerzony/MJAP-R0-100-200-660-2605-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Jezyk_angielski/poziom_rozszerzony/MJAP-R-100-2605.mp3",
      ],
      audio_never_import: [],
    },
  },

  // ── Matura (formuła 2023) 2025 ──────────────────────────────────
  {
    slug: "matura-2025-05-mat-pp", exam: "mp", subject: "math", year: 2025, session: "main", source_kind: "exam", held_on: "2025-05-06",
    cke_code: "MMAP-P0-100-2505", minutes: 180, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2025/Matematyka/poziom_podstawowy/MMAP-P0-100-A-2505-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2025/zasady_oceniania/MMAP-P0-100-2505-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2024/sprawozdanie/sprawozdanie_matura_2025_matematyka.pdf",
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2025-05-mat-pr", exam: "mr", subject: "math", year: 2025, session: "main", source_kind: "exam", held_on: "2025-05-12",
    cke_code: "MMAP-R0-100-2505", minutes: 180, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2025/Matematyka/poziom_rozszerzony/MMAP-R0-100-A-2505-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2025/zasady_oceniania/MMAP-R0-100-2505-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2024/sprawozdanie/sprawozdanie_matura_2025_matematyka.pdf",
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2025-05-pol-pp", exam: "mp", subject: "polish", year: 2025, session: "main", source_kind: "exam", held_on: "2025-05-05",
    cke_code: "MPOP-P1-100-2505, MPOP-P2-100-2505", minutes: 240, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2025/Jezyk_polski/poziom_podstawowy/MPOP-P1-100-A-2505-arkusz.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2025/Jezyk_polski/poziom_podstawowy/MPOP-P2-100-A-2505-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2025/zasady_oceniania/MPOP-P1-100-2505-zasady.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2025/zasady_oceniania/MPOP-P2-100-2505-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2024/sprawozdanie/sprawozdanie_matura_2025_polski.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2025-05-pol-pr", exam: "mr", subject: "polish", year: 2025, session: "main", source_kind: "exam", held_on: "2025-05-21",
    cke_code: "MPOP-R0-100-2505", minutes: 210, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2025/Jezyk_polski/poziom_rozszerzony/MPOP-R0-100-A-2505-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2025/zasady_oceniania/MPOP-R0-100-2505-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2024/sprawozdanie/sprawozdanie_matura_2025_polski.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2025-05-ang-pp", exam: "mp", subject: "english", year: 2025, session: "main", source_kind: "exam", held_on: "2025-05-07",
    cke_code: "MJAP-P0-100-2505", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2025/Jezyk_angielski/poziom_podstawowy/MJAP-P0-100-A-2505-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2025/zasady_oceniania/MJAP-P0-100-200-660-2505_MJAU-P0-100-2505-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2024/sprawozdanie/sprawozdanie_matura_2025_angielski_F23.pdf",
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2025/Jezyk_angielski/poziom_podstawowy/MJAP-P0-100-200-660-2505_MJAU-P0-100-2505-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2025/Jezyk_angielski/poziom_podstawowy/MJAP-P-100-2505_MJAU-P-100-2505.mp3",
      ],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2025-05-ang-pr", exam: "mr", subject: "english", year: 2025, session: "main", source_kind: "exam", held_on: "2025-05-08",
    cke_code: "MJAP-R0-100-2505", minutes: 150, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2025/Jezyk_angielski/poziom_rozszerzony/MJAP-R0-100-A-2505-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2025/zasady_oceniania/MJAP-R0-100-200-660-2505-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2024/sprawozdanie/sprawozdanie_matura_2025_angielski_F23.pdf",
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2025/Jezyk_angielski/poziom_rozszerzony/MJAP-R0-100-200-660-2505-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2025/Jezyk_angielski/poziom_rozszerzony/MJAP-R-100-2505_MJAU-R-100-2505.mp3",
      ],
      audio_never_import: [],
    },
  },

  // ── Matura (formuła 2023) 2024 ──────────────────────────────────
  {
    slug: "matura-2024-05-mat-pp", exam: "mp", subject: "math", year: 2024, session: "main", source_kind: "exam", held_on: "2024-05-08",
    cke_code: "MMAP-P0-100-2405", minutes: 180, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2024/Matematyka/poziom_podstawowy/MMAP-P0-100-A-2405-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2024/Matematyka/poziom_podstawowy/MMAP-P0-100-2405-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2024/sprawozdanie/sprawozdanie_matura_2024_matematyka_F23.pdf",
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2024-05-mat-pr", exam: "mr", subject: "math", year: 2024, session: "main", source_kind: "exam", held_on: "2024-05-15",
    cke_code: "MMAP-R0-100-2405", minutes: 180, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2024/Matematyka/poziom_rozszerzony/MMAP-R0-100-A-2405-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2024/Matematyka/poziom_rozszerzony/MMAP-R0-100-2405-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2024/sprawozdanie/sprawozdanie_matura_2024_matematyka_F23.pdf",
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2024-05-pol-pp", exam: "mp", subject: "polish", year: 2024, session: "main", source_kind: "exam", held_on: "2024-05-07",
    cke_code: "MPOP-P1-100-2405, MPOP-P2-100-2405", minutes: 240, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2024/Jezyk_polski/poziom_podstawowy/MPOP-P1-100-A-2405-arkusz.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2024/Jezyk_polski/poziom_podstawowy/MPOP-P2-100-A-2405-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2024/Jezyk_polski/poziom_podstawowy/MPOP-P1-100-2405-zasady.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2024/Jezyk_polski/poziom_podstawowy/MPOP-P2-100-2405-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2024/sprawozdanie/sprawozdanie_matura_2024_polski_F23.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2024-05-pol-pr", exam: "mr", subject: "polish", year: 2024, session: "main", source_kind: "exam", held_on: "2024-05-20",
    cke_code: "MPOP-R0-100-2405", minutes: 210, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2024/Jezyk_polski/poziom_rozszerzony/MPOP-R0-100-A-2405-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2024/Jezyk_polski/poziom_rozszerzony/MPOP-R0-100-2405-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2024/sprawozdanie/sprawozdanie_matura_2024_polski_F23.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2024-05-ang-pp", exam: "mp", subject: "english", year: 2024, session: "main", source_kind: "exam", held_on: "2024-05-09",
    cke_code: "MJAP-P0-100-2405", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2024/Jezyk_angielski/poziom_podstawowy/MJAP-P0-100-A-2405-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2024/Jezyk_angielski/poziom_podstawowy/MJAP-P0-100-200-660-K00-MJAU-100-2405-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2024/sprawozdanie/sprawozdanie_matura_2024_angielski_F23.pdf",
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2024/Jezyk_angielski/poziom_podstawowy/MJAP-P0-100-660-K00-2405-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2024/Jezyk_angielski/poziom_podstawowy/MJA-P-100-2405.mp3",
      ],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2024-05-ang-pr", exam: "mr", subject: "english", year: 2024, session: "main", source_kind: "exam", held_on: "2024-05-13",
    cke_code: "MJAP-R0-100-2405", minutes: 150, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2024/Jezyk_angielski/poziom_rozszerzony/MJAP-R0-100-A-2405-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2024/Jezyk_angielski/poziom_rozszerzony/MJAP-R0-100-200-660-K00-2405-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2024/sprawozdanie/sprawozdanie_matura_2024_angielski_F23.pdf",
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2024/Jezyk_angielski/poziom_rozszerzony/MJAP-R0-100-660-K00-2405-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2024/Jezyk_angielski/poziom_rozszerzony/MJA-R-100-2405.mp3",
      ],
      audio_never_import: [],
    },
  },

  // ── Matura (formuła 2023) 2023 ──────────────────────────────────
  {
    slug: "matura-2023-05-mat-pp", exam: "mp", subject: "math", year: 2023, session: "main", source_kind: "exam", held_on: "2023-05-08",
    cke_code: "MMAP-P0-100-2305", minutes: 180, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2023/Matematyka/poziom_podstawowy/MMAP-P0-100-2305.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2023/Matematyka/poziom_podstawowy/MMAP-P0-100-2305-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2023/sprawozdanie/MMAP_matematyka_sprawozdanie_2023.pdf",
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2023-05-mat-pr", exam: "mr", subject: "math", year: 2023, session: "main", source_kind: "exam", held_on: "2023-05-12",
    cke_code: "MMAP-R0-100-2305", minutes: 180, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2023/Matematyka/poziom_rozszerzony/MMAP-R0-100-2305.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2023/Matematyka/poziom_rozszerzony/MMAP-R0-100-2305-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2023/sprawozdanie/MMAP_matematyka_sprawozdanie_2023.pdf",
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2023-05-pol-pp", exam: "mp", subject: "polish", year: 2023, session: "main", source_kind: "exam", held_on: "2023-05-04",
    cke_code: "MPOP-P1-100-2305, MPOP-P2-100-2305", minutes: 240, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2023/Jezyk_polski/poziom_podstawowy/MPOP-P1-100-2305.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2023/Jezyk_polski/poziom_podstawowy/MPOP-P2-100-2305.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2023/Jezyk_polski/poziom_podstawowy/MPOP-P1-100-2305-zasady.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2023/Jezyk_polski/poziom_podstawowy/MPOP-P2-100-2305-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2023/sprawozdanie/MPOP_jezyk_polski_sprawozdanie_2023.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2023-05-pol-pr", exam: "mr", subject: "polish", year: 2023, session: "main", source_kind: "exam", held_on: "2023-05-17",
    cke_code: "MPOP-R0-100-2305", minutes: 210, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2023/Jezyk_polski/poziom_rozszerzony/MPOP-R0-100-2305.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2023/Jezyk_polski/poziom_rozszerzony/MPOP-R0-100-2305-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2023/sprawozdanie/MPOP_jezyk_polski_sprawozdanie_2023.pdf",
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2023-05-ang-pp", exam: "mp", subject: "english", year: 2023, session: "main", source_kind: "exam", held_on: "2023-05-05",
    cke_code: "MJAP-P0-100-2305", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2023/Jezyk_angielski/poziom_podstawowy/MJAP-P0-100-2305.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2023/Jezyk_angielski/poziom_podstawowy/MJAP-P0-100-2305-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2023/sprawozdanie/sprawozdanie_matura_2023_angielski_F23.pdf",
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2023/Jezyk_angielski/poziom_podstawowy/MJAP-P0-100-2305-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2023/Jezyk_angielski/poziom_podstawowy/MJAP-P0-100-2305.mp3",
      ],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-2023-05-ang-pr", exam: "mr", subject: "english", year: 2023, session: "main", source_kind: "exam", held_on: "2023-05-09",
    cke_code: "MJAP-R0-100-2305", minutes: 150, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2023/Jezyk_angielski/poziom_rozszerzony/MJAP-R0-100-2305.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2023/Jezyk_angielski/poziom_rozszerzony/MJAP-R0-100-2305-zasady.pdf",
      ],
      sprawozdanie: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informacje_o_wynikach/2023/sprawozdanie/sprawozdanie_matura_2023_angielski_F23.pdf",
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2023/Jezyk_angielski/poziom_rozszerzony/MJAP-R0-100-2305-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2023/Jezyk_angielski/poziom_rozszerzony/MJAP-R0-100-2305.mp3",
      ],
      audio_never_import: [],
    },
  },
  // ── Matura · Arkusze diagnostyczne ──────────────────────────────
  {
    slug: "matura-diagnostyczny-2024-12-pol-pp", exam: "mp", subject: "polish", year: 2024, session: "main", source_kind: "diagnostyczny", held_on: "2024-12-09",
    cke_code: "MPOP-P1-100-2412, MPOP-P2-100-2412", minutes: 240, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_polski/poziom_podstawowy/MPOP-P1-100-A-2412-arkusz.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_polski/poziom_podstawowy/MPOP-P2-100-A-2412-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_polski/poziom_podstawowy/MPOP-P1-100-300-400-660-Q00-K00-MPOU-2412-zasady.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_polski/poziom_podstawowy/MPOP-P2-100-200-300-400-660-700-Q00-K00-MPOU-2412-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-diagnostyczny-2024-12-pol-pr", exam: "mr", subject: "polish", year: 2024, session: "main", source_kind: "diagnostyczny", held_on: "2024-12-17",
    cke_code: "MPOP-R0-100-2412", minutes: 210, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_polski/poziom_rozszerzony/MPOP-R0-100-A-2412-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_polski/poziom_rozszerzony/MPOP-R0-100-200-300-400-660-700-Q00-2412-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-diagnostyczny-2024-12-mat-pp", exam: "mp", subject: "math", year: 2024, session: "main", source_kind: "diagnostyczny", held_on: "2024-12-06",
    cke_code: "MMAP-P0-100-2412", minutes: 180, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Matematyka/poziom_podstawowy/MMAP-P0-100-A-2412-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Matematyka/poziom_podstawowy/MMAP-P0-100-200-300-400-700-Q00-K00-MMAU-2412-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-diagnostyczny-2024-12-mat-pr", exam: "mr", subject: "math", year: 2024, session: "main", source_kind: "diagnostyczny", held_on: "2024-12-12",
    cke_code: "MMAP-R0-100-2412", minutes: 180, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Matematyka/poziom_rozszerzony/MMAP-R0-100-A-2412-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Matematyka/poziom_rozszerzony/MMAP-R0-100-200-300-400-700-Q00-K00-2412-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-diagnostyczny-2024-12-ang-pp", exam: "mp", subject: "english", year: 2024, session: "main", source_kind: "diagnostyczny", held_on: "2024-12-05",
    cke_code: "MJAP-P0-100-2412", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_angielski/poziom_podstawowy/MJAP-P0-100-A-2412-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_angielski/poziom_podstawowy/MJAP-P0-100-200-400-660-K00-Q00-MJAU-100-2412-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_angielski/poziom_podstawowy/MJAP-P0-100-200-400-660-K00-Q00-MJAU-100-2412-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_angielski/poziom_podstawowy/MJA-P-100-2412.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_angielski/poziom_podstawowy/MJA-P-200-400-2412.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_angielski/poziom_podstawowy/MJA-P-600-2412.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_angielski/poziom_podstawowy/MJA-P-WP-Q00-2412.mp3",
      ],
    },
  },
  {
    slug: "matura-diagnostyczny-2024-12-ang-pr", exam: "mr", subject: "english", year: 2024, session: "main", source_kind: "diagnostyczny", held_on: "2024-12-13",
    cke_code: "MJAP-R0-100-2412", minutes: 150, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_angielski/poziom_rozszerzony/MJAP-R0-100-A-2412-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_angielski/poziom_rozszerzony/MJAP-R0-100-200-400-660-K00-Q00-MJAU-100-2412-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_angielski/poziom_rozszerzony/MJAP-R0-100-200-400-660-K00-Q00-MJAU-100-2412-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_angielski/poziom_rozszerzony/MJA-R-100-2412.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_angielski/poziom_rozszerzony/MJA-R-200-400-2412.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_angielski/poziom_rozszerzony/MJA-R-600-2412.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2015/Probny/2024/Jezyk_angielski/poziom_rozszerzony/MJA-R-WP-Q00-2412.mp3",
      ],
    },
  },
  {
    slug: "matura-diagnostyczny-2023-12-pol-pp", exam: "mp", subject: "polish", year: 2023, session: "main", source_kind: "diagnostyczny", held_on: "2023-12-06",
    cke_code: "MPOP-P1-100-2312, MPOP-P2-100-2312", minutes: 240, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12_23/polski/MPOP-P1-100-A-2312-arkusz.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12_23/polski/MPOP-P2-100-A-2312-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12_23/polski/MPOP-P1-100-300-400-660-Q00-K00-MPOU-2312-zasady.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12_23/polski/MPOP-P2-100-300-400-660-Q00-K00-MPOU-2312-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-diagnostyczny-2023-12-mat-pp", exam: "mp", subject: "math", year: 2023, session: "main", source_kind: "diagnostyczny", held_on: "2023-12-07",
    cke_code: "MMAP-P0-100-2312", minutes: 180, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12_23/matematyka/MMAP-P0-100-A-2312-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12_23/matematyka/MMAP-P0-100-200-300-400-660-Q00-K00-MMAU-100-2312-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-diagnostyczny-2023-12-ang-pp", exam: "mp", subject: "english", year: 2023, session: "main", source_kind: "diagnostyczny", held_on: "2023-12-08",
    cke_code: "MJAP-P0-100-2312", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12_23/angielski/MJAP-P0-100-A-2312-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12_23/angielski/MJAP-P0-100-400-660-Q00-K00-MJAU-100-2312-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12_23/angielski/MJAP-P0-100-200-400-660-Q00-K00-MJAU-100-2312-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12_23/angielski/MJAP-P0-100-2312.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12_23/angielski/MJAP-P0-200-400-2312.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12_23/angielski/MJAP-P0-600-2312.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12_23/angielski/MJAP-P0-WP-Q00-2312.mp3",
      ],
    },
  },
  {
    slug: "matura-diagnostyczny-2022-12-pol-pp", exam: "mp", subject: "polish", year: 2022, session: "main", source_kind: "diagnostyczny", held_on: "2022-12-12",
    cke_code: "MPOP-P1-100-2212, MPOP-P2-100-2212", minutes: 240, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/polski/MPOP-P1-100-2212.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/polski/MPOP-P2-100-2212.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/polski/MPOP-P1-100-300-400-660-Q00-Z00-MPOU-2212-zasady.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/polski/MPOP-P2-100-200-300-400-660-700-Q00-Z00-MPOU-2212-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-diagnostyczny-2022-12-pol-pr", exam: "mr", subject: "polish", year: 2022, session: "main", source_kind: "diagnostyczny", held_on: "2022-12-15",
    cke_code: "MPOP-R0-100-2212", minutes: 210, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/polski/MPOP-R0-100-2212.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/polski/MPOP-R0-100-200-300-400-660-700-Q00-Z00-2212-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-diagnostyczny-2022-12-mat-pp", exam: "mp", subject: "math", year: 2022, session: "main", source_kind: "diagnostyczny", held_on: "2022-12-14",
    cke_code: "MMAP-P0-100-2212", minutes: 180, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/matematyka/MMAP-P0-100-2212.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/matematyka/MMAP-P0-100-200-300-400-700-Q00-Z00-MMAU-2212-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-diagnostyczny-2022-12-mat-pr", exam: "mr", subject: "math", year: 2022, session: "main", source_kind: "diagnostyczny", held_on: "2022-12-19",
    cke_code: "MMAP-R0-100-2212", minutes: 180, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/matematyka/MMAP-R0-100-2212.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/matematyka/MMAP-R0-100-200-300-400-700-Q00-Z00-2212-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-diagnostyczny-2022-12-ang-pp", exam: "mp", subject: "english", year: 2022, session: "main", source_kind: "diagnostyczny", held_on: "2022-12-13",
    cke_code: "MJAP-P0-100-2212", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/angielski/MJAP-P0-100-2212.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/angielski/MJAP-P0-100-200-400-660-Q00-Z00-MJAU-100-2212-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/angielski/MJAP-P0-100-200-400-660-Q00-Z00-MJAU-100-2212-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/angielski/MJAP-P0-100-Z00-2212.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/angielski/MJAP-P0-200-400-660-2212.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/angielski/MJAP-P0-WP-Q00-2212.mp3",
      ],
    },
  },
  {
    slug: "matura-diagnostyczny-2022-12-ang-pr", exam: "mr", subject: "english", year: 2022, session: "main", source_kind: "diagnostyczny", held_on: "2022-12-16",
    cke_code: "MJAP-R0-100-2212", minutes: 150, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/angielski/MJAP-R0-100-2212.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/angielski/MJAP-R0-100-200-400-660-Q00-Z00-2212-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/angielski/MJAP-R0-100-200-400-660-Q00-Z00-2212-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/angielski/MJAP-R0-100-Z00-2212.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/angielski/MJAP-R0-200-400-660-2212.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne_12/angielski/MJAP-R0-WP-Q00-2212.mp3",
      ],
    },
  },
  {
    slug: "matura-diagnostyczny-2022-09-pol-pp", exam: "mp", subject: "polish", year: 2022, session: "main", source_kind: "diagnostyczny", held_on: "2022-09-28",
    cke_code: "MPOP-P1-100-2209, MPOP-P2-100-2209", minutes: 240, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne/polski/MPOP-P1-100-2209.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne/polski/MPOP-P2-100-2209.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne/polski/MPOP-P1-100-300-400-660-700-Q00-Z00-2209-zasady.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne/polski/MPOP-P2-100-200-300-400-660-700-Q00-Z00-2209-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-diagnostyczny-2022-09-mat-pp", exam: "mp", subject: "math", year: 2022, session: "main", source_kind: "diagnostyczny", held_on: "2022-09-29",
    cke_code: "MMAP-P0-100-2209", minutes: 180, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne/matematyka/MMAP-P0-100-2209.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne/matematyka/MMAP-P0-100-200-300-400-660-700-Q00-2209-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-diagnostyczny-2022-09-ang-pp", exam: "mp", subject: "english", year: 2022, session: "main", source_kind: "diagnostyczny", held_on: "2022-09-30",
    cke_code: "MJAP-P0-100-2209", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne/angielski/MJAP-P0-100-2209.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne/angielski/MJAP-P0-100-200-400-660-Q00-2209-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne/angielski/MJAP-P0-100-200-400-660-Q00-2209-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne/angielski/MJAP-P0-100-2209.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne/angielski/MJAP-P0-200-400-660-2209.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/diagnostyczne/angielski/MJAP-P0-WP-Q00-2209.mp3",
      ],
    },
  },

  // ── Matura · Arkusze pokazowe ───────────────────────────────────
  {
    slug: "matura-pokazowy-2022-03-pol-pp", exam: "mp", subject: "polish", year: 2022, session: "main", source_kind: "pokazowy", held_on: null,
    cke_code: "MPOP-P1-100-2203, MPOP-P2-100-2203", minutes: 240, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/Polski_PP/MPOP-P1-100-2203.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/Polski_PP/MPOP-P2-100-2203.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/Polski_PP/MPOP-P1-100-200-300-400-660-700-Q00-2203-zasady.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/Polski_PP/MPOP-P2-100-300-400-660-Q00-2203-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-pokazowy-2022-03-pol-pr", exam: "mr", subject: "polish", year: 2022, session: "main", source_kind: "pokazowy", held_on: null,
    cke_code: "MPOP-R0-100-2203", minutes: 210, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/Polski_PR/MPOP_R0_100_2203.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/Polski_PR/MPOP-R0-100-200-300-400-660-700-Q00-2203-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-pokazowy-2022-03-mat-pp", exam: "mp", subject: "math", year: 2022, session: "main", source_kind: "pokazowy", held_on: null,
    cke_code: "MMAP-P0-100-2203", minutes: 180, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/Matematyka_PP/MMAP-P0-100-2203.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/Matematyka_PP/MMAP-P0-100-200-300-400-660-700-Q00-2203-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-pokazowy-2022-03-mat-pr", exam: "mr", subject: "math", year: 2022, session: "main", source_kind: "pokazowy", held_on: null,
    cke_code: "MMAP-R0-100-2203", minutes: 180, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/Matematyka_PR/MMAP-R0-100-2203.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/Matematyka_PR/MMAP-R0-100-200-300-400-660-700-Q00-2203-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-pokazowy-2022-03-ang-pp", exam: "mp", subject: "english", year: 2022, session: "main", source_kind: "pokazowy", held_on: null,
    cke_code: "MJAP-P0-100-2203", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/angielski/MJAP-P0-100-2203.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/angielski/MJAP-P0-100-200-400-660-Q00-2203-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/angielski/MJAP-P0-100-200-400-660-Q00-2203-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/angielski/MJAP-P0-100-2203.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/angielski/MJAP-P0-200-400-660-Q00-2203.mp3",
      ],
    },
  },
  {
    slug: "matura-pokazowy-2022-03-ang-pr", exam: "mr", subject: "english", year: 2022, session: "main", source_kind: "pokazowy", held_on: null,
    cke_code: "MJAP-R0-100-2203", minutes: 150, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/angielski/MJAP-R0-100-2203.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/angielski/MJAP-R0-100-200-400-660-Q00-2203-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/angielski/MJAP-R0-100-200-400-660-Q00-2203-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/angielski/MJAP-R0-100-2203.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/pokazowe/angielski/MJAP-R0-200-400-660-Q00-2203.mp3",
      ],
    },
  },

  // ── E8 · Arkusze diagnostyczne ──────────────────────────────────
  {
    slug: "e8-diagnostyczny-2024-12-pol", exam: "e8", subject: "polish", year: 2024, session: "main", source_kind: "diagnostyczny", held_on: "2024-12-02",
    cke_code: "OPOP-100-2412", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2024/jezyk_polski/OPOP-100-X-2412-zeszyt-zadan.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2024/jezyk_polski/OPOP-100-400-500-660-2412-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-diagnostyczny-2024-12-mat", exam: "e8", subject: "math", year: 2024, session: "main", source_kind: "diagnostyczny", held_on: "2024-12-03",
    cke_code: "OMAP-100-2412", minutes: 100, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2024/matematyka/OMAP-100-X-2412-zeszyt-zadan.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2024/matematyka/OMAP-2412-karta-rozwi%C4%85zan-zadan.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2024/matematyka/OMAP-100-2412-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-diagnostyczny-2024-12-ang", exam: "e8", subject: "english", year: 2024, session: "main", source_kind: "diagnostyczny", held_on: "2024-12-04",
    cke_code: "OJAP-100-2412", minutes: 90, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2024/jezyk_angielski/OJAP-100-X-2412-zeszyt-zadan.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2024/jezyk_angielski/OJAP-100-200-400-500-660-K00-2412-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2024/jezyk_angielski/OJAP-100-200-400-500-660-K00-OJAU-100-2412-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2024/jezyk_angielski/OJAP-100-2412.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2024/jezyk_angielski/OJAP-200-400-500-2412.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2024/jezyk_angielski/OJAP-600-2412.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2024/jezyk_angielski/OJAP-800-2412.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2024/jezyk_angielski/OJAP-Q00-900-2412.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2024/jezyk_angielski/OJAP-100-WP-2412.mp3",
      ],
    },
  },

  // ── E8 · Próbne ─────────────────────────────────────────────────
  {
    slug: "e8-probny-2021-03-pol", exam: "e8", subject: "polish", year: 2021, session: "main", source_kind: "probny", held_on: null,
    cke_code: "OPOP-100-2103", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2021/OPOP-100-2103.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2021/OPOP-100-2103-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-probny-2021-03-mat", exam: "e8", subject: "math", year: 2021, session: "main", source_kind: "probny", held_on: null,
    cke_code: "OMAP-100-2103", minutes: 100, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2021/OMAP-100-2103.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2021/OMAP-100-2103-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-probny-2021-03-ang", exam: "e8", subject: "english", year: 2021, session: "main", source_kind: "probny", held_on: null,
    cke_code: "OJAP-100-2103", minutes: 90, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2021/OJAP-100-2103.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2021/OJAP-100-200-400-500-600-660-2103-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2021/OJAP-100-200-400-500-600-660-2103-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2021/OJAP-100-2103.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2021/OJAP-200-400-500-600-2103.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2021/OJAP-800-2103.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2021/OJAP-Q00-900-2103.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2021/OJAP-WP-2103.mp3",
      ],
    },
  },

  // ── E8 · Arkusze pokazowe ───────────────────────────────────────
  {
    slug: "e8-pokazowy-2018-12-pol", exam: "e8", subject: "polish", year: 2018, session: "main", source_kind: "pokazowy", held_on: null,
    cke_code: "OPOP-100-1812", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/OPOP-100-1812.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/OPOP-100-1812-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-pokazowy-2018-12-mat", exam: "e8", subject: "math", year: 2018, session: "main", source_kind: "pokazowy", held_on: null,
    cke_code: "OMAP-100-1812", minutes: 100, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/OMAP-100-1812.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/OMAP-100-1812-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-pokazowy-2018-12-ang", exam: "e8", subject: "english", year: 2018, session: "main", source_kind: "pokazowy", held_on: null,
    cke_code: "OJAP-100-1812", minutes: 90, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/OJAP-100-1812.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/OJAP-100-1812-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/OJAP-100-1812-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/OJAP-100-1812.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/OJAP-200-400-500-600-1812.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/OJAP-800-1812.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/OJAP-Q00-1812.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/OJAP-100-1812-WP.mp3",
      ],
    },
  },

  // ── E8 · Próbne ─────────────────────────────────────────────────
  {
    slug: "e8-probny-2026-01-ang", exam: "e8", subject: "english", year: 2026, session: "main", source_kind: "probny", held_on: "2026-01-14",
    cke_code: "OJAP-100-2602", minutes: 110, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2026/jezyk_angielski/OJAP-100-X-2602-zeszyt-zadan.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2026/jezyk_angielski/OJAP-100-2602-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2026/jezyk_angielski/OJAP-100-2602-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2026/jezyk_angielski/OJAP-100-2602.mp3",
      ],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-probny-2026-01-mat", exam: "e8", subject: "math", year: 2026, session: "main", source_kind: "probny", held_on: "2026-01-13",
    cke_code: "OMAP-100-2602", minutes: 125, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2026/matematyka/OMAP-100-X-2602-zeszyt-zadan.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2026/matematyka/OMAP-2602-karta-rozwiazan-zadan.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2026/matematyka/OMAP-100-2602-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-probny-2026-01-pol", exam: "e8", subject: "polish", year: 2026, session: "main", source_kind: "probny", held_on: "2026-01-12",
    cke_code: "OPOP-100-2602", minutes: 150, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2026/jezyk_polski/OPOP-100-X-2602-zeszyt-zadan.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2026/jezyk_polski/OPOP-100-2602-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-probny-2020-04-ang", exam: "e8", subject: "english", year: 2020, session: "main", source_kind: "probny", held_on: null,
    cke_code: "OJAP-100-2004", minutes: 90, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2020/OJAP-100-2004p.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2020/OJAP-100-2004p-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2020/OJAP-100-2004p-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2020/OJAP-100-2004p.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2020/OJAP-800-2004p.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2020/OJAP-100-2004p-WP.mp3",
      ],
    },
  },

  // ── Matura · Próbne ─────────────────────────────────────────────
  {
    slug: "matura-probny-2026-03-pol-pp", exam: "mp", subject: "polish", year: 2026, session: "main", source_kind: "probny", held_on: "2026-03-04",
    cke_code: "MPOP-P1-100-2601, MPOP-P2-100-2601", minutes: 240, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/probny_egzamin/2026_marzec/Jezyk_polski/MPOP-P1-100-A-2601-arkusz.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/probny_egzamin/2026_marzec/Jezyk_polski/MPOP-P2-100-A-2601-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/probny_egzamin/2026_marzec/Jezyk_polski/MPOP-P1-100-2601-zasady.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/probny_egzamin/2026_marzec/Jezyk_polski/MPOP-P2-100-2601-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-probny-2026-03-mat-pp", exam: "mp", subject: "math", year: 2026, session: "main", source_kind: "probny", held_on: "2026-03-05",
    cke_code: "MMAP-P0-100-2601", minutes: 180, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/probny_egzamin/2026_marzec/Matematyka/MMAP-P0-100-A-2601-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/probny_egzamin/2026_marzec/Matematyka/MMAP-P0-100-2601-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-probny-2026-03-ang-pp", exam: "mp", subject: "english", year: 2026, session: "main", source_kind: "probny", held_on: "2026-03-06",
    cke_code: "MJAP-P0-100-2601", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/probny_egzamin/2026_marzec/Jezyk_angielski/MJAP-P0-100-A-2601-arkusz.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/probny_egzamin/2026_marzec/Jezyk_angielski/MJAP-P0-100-2601-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/probny_egzamin/2026_marzec/Jezyk_angielski/MJAP-P0-100-2601-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/probny_egzamin/2026_marzec/Jezyk_angielski/MJAP-P-100-2601.mp3",
      ],
      audio_never_import: [],
    },
  },

  // ── E8 · Próbne ─────────────────────────────────────────────────
  {
    slug: "e8-probny-2020-04-pol", exam: "e8", subject: "polish", year: 2020, session: "main", source_kind: "probny", held_on: null,
    cke_code: "OPOP-100", minutes: 120, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2020/OPOP-100.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2020/OPOP-100-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-probny-2020-04-mat", exam: "e8", subject: "math", year: 2020, session: "main", source_kind: "probny", held_on: null,
    cke_code: "OMAP-100", minutes: 100, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2020/OMAP-100.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_probne/2020/OMAP-100-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },

  // ── E8 · Arkusze pokazowe ───────────────────────────────────────
  {
    slug: "e8-pokazowy-2017-12-pol", exam: "e8", subject: "polish", year: 2017, session: "main", source_kind: "pokazowy", held_on: null,
    cke_code: "EO_1", minutes: null, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_pokaz/Pokaz_arkusz_EO_1_polski.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_pokaz/Pokaz_zasady_oceniania_EO_1_polski.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-pokazowy-2017-12-mat", exam: "e8", subject: "math", year: 2017, session: "main", source_kind: "pokazowy", held_on: null,
    cke_code: "EO_1", minutes: null, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_pokaz/Pokaz_arkusz_EO_1_matematyka.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_pokaz/Pokaz_zasady_oceniania_EO_1_matematyka.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-pokazowy-2017-12-ang", exam: "e8", subject: "english", year: 2017, session: "main", source_kind: "pokazowy", held_on: null,
    cke_code: "EO_1", minutes: null, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_pokaz/EO-1-angielski.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_pokaz/EO-1-angielski-zasady.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_pokaz/EO-1-angielski-transkrypcja.pdf",
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_pokaz/EO-1-angielski.mp3",
      ],
      audio_never_import: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Arkusze_pokaz/EO-1-angielski-WP.mp3",
      ],
    },
  },

  // ── E8 · Informatory ────────────────────────────────────────────
  {
    slug: "e8-informator-2025-mat", exam: "e8", subject: "math", year: 2025, session: "main", source_kind: "informator", held_on: null,
    cke_code: null, minutes: null, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informatory/2025/standard/Informator_E8_matematyka_2025_P1.pdf",
      ],
      zasady: [],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-informator-2025-pol", exam: "e8", subject: "polish", year: 2025, session: "main", source_kind: "informator", held_on: null,
    cke_code: null, minutes: null, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informatory/2025/standard/Informator_E8_polski_2025_P1.pdf",
      ],
      zasady: [],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-informator-2025-ang", exam: "e8", subject: "english", year: 2025, session: "main", source_kind: "informator", held_on: null,
    cke_code: null, minutes: null, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Informatory/2025/standard/Informator_P1_2025_angielski.pdf",
      ],
      zasady: [],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },

  // ── Matura · Informatory ────────────────────────────────────────
  {
    slug: "matura-informator-2024-mat-pp", exam: "mp", subject: "math", year: 2024, session: "main", source_kind: "informator", held_on: null,
    cke_code: null, minutes: null, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informatory/2024/Informator_EM2024_matematyka_pp.pdf",
      ],
      zasady: [],
      sprawozdanie: null,
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-informator-2024-mat-pr", exam: "mr", subject: "math", year: 2024, session: "main", source_kind: "informator", held_on: null,
    cke_code: null, minutes: null, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informatory/2024/Informator_EM2024_matematyka_pr.pdf",
      ],
      zasady: [],
      sprawozdanie: null,
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-informator-2024-pol-pp", exam: "mp", subject: "polish", year: 2024, session: "main", source_kind: "informator", held_on: null,
    cke_code: null, minutes: null, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informatory/2024/Informator_EM2024_jezyk_polski_pp.pdf",
      ],
      zasady: [],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-informator-2024-pol-pr", exam: "mr", subject: "polish", year: 2024, session: "main", source_kind: "informator", held_on: null,
    cke_code: null, minutes: null, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informatory/2024/Informator_EM2024_jezyk_polski_pr.pdf",
      ],
      zasady: [],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-informator-2024-ang-pp", exam: "mp", subject: "english", year: 2024, session: "main", source_kind: "informator", held_on: null,
    cke_code: null, minutes: null, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informatory/2024/Informator_EM_2024_angielski.pdf",
      ],
      zasady: [],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-informator-2024-ang-pr", exam: "mr", subject: "english", year: 2024, session: "main", source_kind: "informator", held_on: null,
    cke_code: null, minutes: null, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informatory/2024/Informator_EM_2024_angielski.pdf",
      ],
      zasady: [],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },

  // ── Matura · Zbiory zadań ───────────────────────────────────────
  {
    slug: "matura-zbior-2022-mat-pp", exam: "mp", subject: "math", year: 2022, session: "main", source_kind: "zbior", held_on: null,
    cke_code: null, minutes: null, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/matematyka/Matematyka%20%E2%80%93%20zbior%20zadan%20na%20poziomie%20podstawowym.pdf",
      ],
      zasady: [],
      sprawozdanie: null,
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "matura-zbior-2022-mat-pr", exam: "mr", subject: "math", year: 2022, session: "main", source_kind: "zbior", held_on: null,
    cke_code: null, minutes: null, calculator: true, formula_sheet: true,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/materialy_dodatkowe/matematyka/Matematyka%20-%20zbior%20zadan%20na%20poziomie%20rozszerzonym.pdf",
      ],
      zasady: [],
      sprawozdanie: null,
      wzory: WZORY_EM2023,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },

  // ── E8 · Zbiory zadań ───────────────────────────────────────────
  {
    slug: "e8-zbior-2020-mat", exam: "e8", subject: "math", year: 2020, session: "main", source_kind: "zbior", held_on: null,
    cke_code: null, minutes: null, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200316%20SP_Dzien%201.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200317%20SP_Dzien%202.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200318%20SP_Dzien%203.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200319%20SP_Dzien%204.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200320%20SP_Dzien%205.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200323%20SP_Dzien%206.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200324%20SP_Dzien%207.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200325%20SP_Dzien%208.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200316%20SP_Dzien%201_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200317%20SP_Dzien%202_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200318%20SP_Dzien%203_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200319%20SP_Dzien%204_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200320%20SP_Dzien%205_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200323%20SP_Dzien%206_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200324%20SP_Dzien%207_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200325%20SP_Dzien%208_ODP.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-zbior-2020-pol", exam: "e8", subject: "polish", year: 2020, session: "main", source_kind: "zbior", held_on: null,
    cke_code: null, minutes: null, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200316%20SP_Dzien%201.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200317%20SP_Dzien%202.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200318%20SP_Dzien%203.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200319%20SP_Dzien%204.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200320%20SP_Dzien%205.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200323%20SP_Dzien%206.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200324%20SP_Dzien%207.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200325%20SP_Dzien%208.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200316%20SP_Dzien%201_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200317%20SP_Dzien%202_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200318%20SP_Dzien%203_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200319%20SP_Dzien%204_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200320%20SP_Dzien%205_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200323%20SP_Dzien%206_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200324%20SP_Dzien%207_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200325%20SP_Dzien%208_ODP.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [],
      audio_never_import: [],
    },
  },
  {
    slug: "e8-zbior-2020-ang", exam: "e8", subject: "english", year: 2020, session: "main", source_kind: "zbior", held_on: null,
    cke_code: null, minutes: null, calculator: false, formula_sheet: false,
    documents: {
      arkusz: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200316%20SP_Dzien%201.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200317%20SP_Dzien%202.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200318%20SP_Dzien%203.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200319%20SP_Dzien%204.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200320%20SP_Dzien%205.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200323%20SP_Dzien%206.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200324%20SP_Dzien%207.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200325%20SP_Dzien%208.pdf",
      ],
      zasady: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200316%20SP_Dzien%201_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200317%20SP_Dzien%202_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200318%20SP_Dzien%203_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200319%20SP_Dzien%204_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200320%20SP_Dzien%205_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200323%20SP_Dzien%206_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200324%20SP_Dzien%207_ODP.pdf",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/20200325%20SP_Dzien%208_ODP.pdf",
      ],
      sprawozdanie: null,
      wzory: null,
      transkrypcja: null,
      audio: [
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/D1_At2.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/D3_Ang_T1.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/D5_Ang_T1.mp3",
        "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/Powtorka/D7_Ang_T1.mp3",
      ],
      audio_never_import: [],
    },
  },
];

const MP = "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023";

/** CKE material without an official answer key or zasady: listed, never imported. */
export const CANDIDATES: readonly Candidate[] = [
  // Arkusz pokazowy, język polski PR (od 2024/2025): CKE publishes the arkusz and a karta odpowiedzi, but no zasady.
  { kind: "pokazowy", exam: "mr", subject: "polish", title: "Arkusz pokazowy – język polski PR od 2024/2025 (MPOP-R0-100-2410)", page: "https://cke.gov.pl/egzamin-maturalny/egzamin-maturalny-w-formule-2023/materialy-dodatkowe/arkusz-pokazowy-jezyk-polski-na-poziomie-rozszerzonym-od-roku-szkolnego-2024-2025/", documents: { arkusz: [`${MP}/materialy_dodatkowe/diagnostyczne/polski/MPOP-R0-100-A-2410-arkusz.pdf`] } },
];

/** The catalog entry for a slug, or null. */
export function findPaper(slug: string): CatalogPaper | null {
  return CATALOG.find((paper) => paper.slug === slug) ?? null;
}

/** The catalog entry for a command-line slug; exits with the list of known slugs when it is missing or unknown. */
export function paperFromArgv(command: string): CatalogPaper {
  const slug = process.argv[2];
  const paper = slug ? findPaper(slug) : null;
  if (!paper) {
    console.error(`${slug ? `Unknown paper "${slug}".` : "No paper given."} Usage: pnpm ${command} <slug>\nKnown slugs:\n  ${CATALOG.map((p) => p.slug).join("\n  ")}`);
    process.exit(1);
  }
  return paper;
}
