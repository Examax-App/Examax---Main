/*
 * Matura ustna prompts (OralDrill): the task cards a drill draws from and the
 * self-check criteria, Polish and English. PLACEHOLDER content written for the
 * preview, served through the data source (`getOralPrompts`) so the backend can
 * replace it with its own table (docs/backend/DATA-CONTRACT.md).
 */

export type OralSubject = "polish" | "english";

export const ORAL_TASKS: Record<OralSubject, string[]> = {
  polish: [
    "Czy marzenia pomagają człowiekowi w życiu? Omów zagadnienie na podstawie „Lalki” Bolesława Prusa i innego tekstu kultury.",
    "Jaką rolę w życiu człowieka odgrywa poczucie winy? Odwołaj się do „Zbrodni i kary” i wybranego kontekstu.",
    "Czy warto poświęcić się dla ojczyzny? Omów na podstawie „Pana Tadeusza” i innego utworu.",
  ],
  english: [
    "Describe a place in your town you would show to a visitor and explain why.",
    "Some people say social media brings people closer. Do you agree? Give two reasons.",
    "Talk about a book or film that changed your opinion about something.",
  ],
};

export const ORAL_CRITERIA: Record<OralSubject, string[]> = {
  polish: ["Realizacja tematu i odwołanie do lektury", "Kompozycja wypowiedzi: wstęp, rozwinięcie, zakończenie", "Poprawność i bogactwo języka", "Gotowość do rozmowy z zespołem"],
  english: ["Realizacja zadania: odpowiedź na każdy punkt", "Zakres środków językowych", "Poprawność gramatyczna i leksykalna", "Wymowa i płynność"],
};

/** The exam's clocks: 15 minutes to prepare, 10 to speak. */
export const ORAL_PREP_SECONDS = 15 * 60;
export const ORAL_SPEAK_SECONDS = 10 * 60;
