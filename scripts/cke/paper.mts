/*
 * The CKE pilot's one paper: Matura, maj 2025, matematyka, poziom podstawowy,
 * formuła 2023 (arkusz A, termin główny). The links are cke.gov.pl's own; the
 * database stores them, never copies (docs/database/SCHEMA.md §3).
 */
import { join } from "node:path";

export const PAPER_SLUG = "matura-2025-05-mat-pp";
export const CACHE = join(".cke-cache", PAPER_SLUG);
export const TRANSCRIPTION = join(CACHE, "transcription.json");
export const FIGURES = join(CACHE, "figures");

const CKE = "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023";
export const DOCUMENTS = {
  arkusz: `${CKE}/Arkusze_egzaminacyjne/2025/Matematyka/poziom_podstawowy/MMAP-P0-100-A-2505-arkusz.pdf`,
  zasady: `${CKE}/Arkusze_egzaminacyjne/2025/zasady_oceniania/MMAP-P0-100-2505-zasady.pdf`,
  sprawozdanie: `${CKE}/Informacje_o_wynikach/2024/sprawozdanie/sprawozdanie_matura_2025_matematyka.pdf`,
  wzory: `${CKE}/Informatory/wybrane_wzory_matematyczne_EM2023.pdf`,
} as const;

/** Page renders per document, in multiples of PDF points. The arkusz is rendered at 4× (288 dpi), so a figure crop is at least 3× the width it is shown at. */
export const SCALE = { arkusz: 4, zasady: 2, sprawozdanie: 2, wzory: 2 } as const;
