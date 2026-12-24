import { MATH } from "@/components/subjects/data/math";
import { POLISH } from "@/components/subjects/data/polish";
import { ENGLISH } from "@/components/subjects/data/english";
import type { Subject } from "@/components/subjects/types";
import type { IconComponent } from "@/lib/icon";
import type { ExamProfile, ExamTag, SubjectId, TopicPrefs } from "@/lib/dashboard/types";

/*
 * The default roadmaps (fullPlatform.md §33–34): Exam → Subject → Chapter →
 * Topic → Concept. They are built from the subject pages' own material
 * (components/subjects/data), so the dashboard's roadmap and /math, /polish,
 * /english list the same chapters and topics, in the same order, with the
 * same exam tags. They are educational structures, not something the AI
 * makes up.
 *
 * Concepts — the hierarchy's last step — are listed for the topics the
 * question bank covers (lib/dashboard/bank); every question names the
 * concept it practises, so a topic's concepts and its questions agree.
 */

export const SUBJECT_DATA: Record<SubjectId, Subject> = { math: MATH, polish: POLISH, english: ENGLISH };

export const SUBJECT_IDS: SubjectId[] = ["math", "polish", "english"];

/** "Matematyka", "Polski", "Angielski" — for tabs and chips. */
export const SUBJECT_SHORT: Record<SubjectId, string> = { math: "Matematyka", polish: "Polski", english: "Angielski" };

export type CurriculumTopic = {
  id: string;
  subject: SubjectId;
  chapterId: string;
  chapterName: string;
  name: string;
  description: string;
  icon: IconComponent;
  exams: ExamTag[];
  concepts: string[];
  /** Position in the curriculum, across the whole subject. */
  order: number;
};

export type CurriculumChapter = {
  id: string;
  subject: SubjectId;
  name: string;
  icon: IconComponent;
  topics: CurriculumTopic[];
};

const DIACRITICS: Record<string, string> = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };

export function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (letter) => DIACRITICS[letter] ?? letter)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Concepts per topic, keyed "subject:Topic name". */
const CONCEPTS: Record<string, string[]> = {
  "math:Ułamki zwykłe i dziesiętne": ["Dodawanie i odejmowanie ułamków", "Mnożenie i dzielenie ułamków", "Ułamki w zadaniach z treścią"],
  "math:Potęgi i pierwiastki": ["Działania na potęgach", "Wyłączanie czynnika przed pierwiastek", "Potęga o wykładniku wymiernym", "Pierwiastki"],
  "math:Procenty": ["Procent z liczby", "Podwyżki i obniżki", "Punkty procentowe"],
  "math:Wartość bezwzględna": ["Odległość na osi liczbowej", "Równania z wartością bezwzględną"],
  "math:Logarytmy": ["Definicja logarytmu", "Własności logarytmów"],
  "math:Wyrażenia algebraiczne": ["Upraszczanie wyrażeń", "Wartość wyrażenia"],
  "math:Wzory skróconego mnożenia": ["Kwadrat sumy i różnicy", "Różnica kwadratów"],
  "math:Równania liniowe": ["Rozwiązywanie równań", "Zadania tekstowe"],
  "math:Układy równań": ["Metoda podstawiania", "Metoda przeciwnych współczynników"],
  "math:Nierówności kwadratowe": ["Wyróżnik i pierwiastki", "Zbiór rozwiązań z wykresu"],
  "math:Pojęcie funkcji": ["Dziedzina i zbiór wartości", "Miejsca zerowe", "Odczytywanie z wykresu"],
  "math:Funkcja liniowa": ["Współczynnik kierunkowy", "Proste równoległe i prostopadłe"],
  "math:Funkcja kwadratowa": ["Wierzchołek paraboli", "Miejsca zerowe", "Wartość największa i najmniejsza"],
  "math:Przekształcenia wykresów": ["Przesunięcie o wektor", "Symetria względem osi"],
  "math:Ciąg arytmetyczny": ["Różnica ciągu", "Wzór na n-ty wyraz", "Suma początkowych wyrazów"],
  "math:Ciąg geometryczny": ["Iloraz ciągu", "Wzór na n-ty wyraz"],
  "math:Funkcje kąta ostrego": ["Sinus, cosinus i tangens", "Wartości dla 30°, 45° i 60°"],
  "math:Twierdzenie Pitagorasa": ["Przeciwprostokątna i przyprostokątne", "Przekątne i wysokości"],
  "math:Pola i obwody figur": ["Pole trójkąta", "Pole i obwód koła"],
  "math:Kąty w okręgu": ["Kąt środkowy i wpisany"],
  "math:Układ współrzędnych": ["Środek odcinka", "Długość odcinka"],
  "math:Graniastosłupy": ["Objętość", "Pole powierzchni"],
  "math:Statystyka opisowa": ["Średnia arytmetyczna", "Mediana", "Dominanta"],
  "math:Kombinatoryka": ["Reguła mnożenia"],
  "math:Prawdopodobieństwo": ["Prawdopodobieństwo klasyczne", "Zdarzenie przeciwne"],
  "math:Pochodna funkcji": ["Pochodna wielomianu", "Styczna do wykresu"],
  "polish:Środki stylistyczne": ["Epitet i porównanie", "Metafora", "Funkcja środka w tekście"],
  "polish:Rodzaje i gatunki literackie": ["Rodzaje literackie", "Gatunki"],
  "polish:Części mowy": ["Części mowy odmienne", "Części mowy nieodmienne"],
  "polish:Składnia": ["Części zdania", "Zdania złożone"],
  "polish:Frazeologia": ["Znaczenie związków frazeologicznych"],
  "polish:Pisownia ó–u, rz–ż, ch–h": ["Pisownia ó i u", "Pisownia rz i ż"],
  "polish:Pisownia „nie”": ["„Nie” z czasownikami", "„Nie” z przymiotnikami"],
  "polish:Interpunkcja": ["Przecinek w zdaniu złożonym", "Przecinek przy wtrąceniach"],
  "polish:Narrator i narracja": ["Typy narracji"],
  "polish:Budowa wiersza": ["Wers, strofa i rym"],
  "polish:Renesans": ["Humanizm", "Treny Kochanowskiego"],
  "polish:Romantyzm": ["Bohater romantyczny"],
  "polish:Pozytywizm": ["Praca organiczna i u podstaw"],
  "polish:Tekst nieliteracki": ["Teza i argumenty"],
  "english:Present Simple i Continuous": ["Czynności stałe", "Czynności teraz"],
  "english:Past Simple i Continuous": ["Zdarzenia po kolei", "Tło akcji"],
  "english:Present Perfect": ["Doświadczenia", "Present Perfect a Past Simple"],
  "english:Wyrażanie przyszłości": ["Will i going to"],
  "english:Okresy warunkowe": ["First conditional", "Second conditional"],
  "english:Strona bierna": ["Budowa strony biernej"],
  "english:Mowa zależna": ["Następstwo czasów"],
  "english:Czasowniki modalne": ["Obowiązek i zakaz", "Przypuszczenie"],
  "english:Zdania względne": ["Who, which, whose"],
  "english:Gerund i bezokolicznik": ["Czasowniki z -ing", "Czasowniki z to"],
  "english:Funkcje językowe": ["Reakcje w sytuacjach"],
  "english:Środki językowe": ["Transformacje zdań", "Słowotwórstwo"],
  "english:Człowiek": ["Cechy charakteru"],
  "english:Podróżowanie i turystyka": ["Środki transportu i nocleg"],
};

/*
 * Exams the platform adds to the subject pages' tags (director, 2026-11-26): CKE's Matura PR English requirements
 * contain all of the PP ones, the thematic areas and the grammar included. Kept here, not in components/subjects/data,
 * which also prints the public /english page's exam chips (a public-site change is the user's). The database seed
 * (scripts/db/seed-curriculum.mts) reads the same topics, so topic_exams follows.
 */
const PLATFORM_EXAMS: Record<string, ExamTag[]> = Object.fromEntries(
  [
    "english.czasy.present-simple-i-continuous",
    "english.czasy.past-simple-i-continuous",
    "english.czasy.wyrazanie-przyszlosci",
    "english.konstrukcje.czasowniki-modalne",
    "english.konstrukcje.zdania-wzgledne",
    ...["czlowiek", "miejsce-zamieszkania", "edukacja", "praca", "zywienie", "podrozowanie-i-turystyka", "nauka-i-technika", "swiat-przyrody"].map((theme) => `english.slownictwo.${theme}`),
    // Maths in the extended syllabus that every PR paper tests (director, 28 Nov 2026).
    "math.statystyka.prawdopodobienstwo",
    "math.stereometria.graniastoslupy",
    "math.stereometria.ostroslupy",
  ].map((key): [string, ExamTag[]] => [key, ["mr"]]),
);

function build(): { chapters: CurriculumChapter[]; topics: Record<string, CurriculumTopic> } {
  const chapters: CurriculumChapter[] = [];
  const topics: Record<string, CurriculumTopic> = {};
  for (const subject of SUBJECT_IDS) {
    let order = 0;
    for (const category of SUBJECT_DATA[subject].categories) {
      const chapterId = `${subject}.${category.id}`;
      const chapter: CurriculumChapter = { id: chapterId, subject, name: category.name, icon: category.icon, topics: [] };
      for (const topic of category.topics) {
        const id = `${chapterId}.${slugify(topic.name)}`;
        const entry: CurriculumTopic = {
          id,
          subject,
          chapterId,
          chapterName: category.name,
          name: topic.name,
          description: topic.description,
          icon: topic.icon,
          exams: [...new Set([...topic.exams, ...(PLATFORM_EXAMS[id] ?? [])])],
          concepts: CONCEPTS[`${subject}:${topic.name}`] ?? [],
          order: order++,
        };
        chapter.topics.push(entry);
        topics[id] = entry;
      }
      chapters.push(chapter);
    }
  }
  return { chapters, topics };
}

const BUILT = build();

export const CHAPTERS = BUILT.chapters;
export const TOPICS = BUILT.topics;

export const CHAPTER_BY_ID: Record<string, CurriculumChapter> = Object.fromEntries(CHAPTERS.map((chapter) => [chapter.id, chapter]));

/** The chapter a topic id falls under: a topic's own chapter, or the chapter itself when a bank task is tagged only with a chapter key (concept → topic → chapter). */
export function chapterFor(id: string): CurriculumChapter | null {
  for (let at = id; at.includes("."); at = at.slice(0, at.lastIndexOf("."))) {
    const topic = TOPICS[at];
    if (topic) return CHAPTER_BY_ID[topic.chapterId] ?? null;
    if (CHAPTER_BY_ID[at]) return CHAPTER_BY_ID[at];
  }
  return null;
}

/** The label for a part of a paper whose topic key resolves to nothing in the curriculum; always sorted last. */
export const OTHER_CHAPTER = "Inne";

/** The topic's id from its subject and name — how the question bank names its topics. */
export function topicIdFor(subject: SubjectId, name: string): string {
  const topic = Object.values(TOPICS).find((candidate) => candidate.subject === subject && candidate.name === name);
  if (!topic) throw new Error(`Unknown topic: ${subject} · ${name}`);
  return topic.id;
}

/**
 * The level a subject is studied at: extended only on a Matura profile at the extended level, and only for its extended
 * subject (D2); every other subject, and every other profile, is basic.
 */
export function subjectLevel(profile: Pick<ExamProfile, "exam" | "level" | "extendedSubject">, subject: SubjectId): ExamProfile["level"] {
  return profile.exam === "matura" && profile.level === "extended" && profile.extendedSubject === subject ? "extended" : "basic";
}

/** Which exam tags a profile studies in a subject: the eighth-grade exam, the matura at that subject's level, or both while exploring. */
export function examTags(profile: Pick<ExamProfile, "exam" | "level" | "extendedSubject">, subject: SubjectId): ExamTag[] {
  if (profile.exam === "e8") return ["e8"];
  if (profile.exam === "exploring") return ["e8", "mp"];
  return subjectLevel(profile, subject) === "extended" ? ["mp", "mr", "mu"] : ["mp", "mu"];
}

/** Whether a topic belongs to the profile's exam before any of the student's own changes. */
export function inScope(topic: CurriculumTopic, profile: Pick<ExamProfile, "exam" | "level" | "extendedSubject" | "subjects">) {
  const tags = examTags(profile, topic.subject);
  return profile.subjects.includes(topic.subject) && topic.exams.some((tag) => tags.includes(tag));
}

/**
 * The profile's roadmap: the exam's topics, plus any the student added, minus
 * any removed, in priority order (the student's reordering first, then the
 * curriculum's own).
 */
export function roadmapTopics(profile: ExamProfile, prefs: Record<string, TopicPrefs> = {}, subject?: SubjectId): CurriculumTopic[] {
  return Object.values(TOPICS)
    .filter((topic) => (subject ? topic.subject === subject : true))
    .filter((topic) => {
      const pref = prefs[topic.id];
      if (pref?.removed) return false;
      return inScope(topic, profile) || (pref?.added && profile.subjects.includes(topic.subject));
    })
    .sort((a, b) => {
      const pa = prefs[a.id]?.priority;
      const pb = prefs[b.id]?.priority;
      if (a.subject !== b.subject) return SUBJECT_IDS.indexOf(a.subject) - SUBJECT_IDS.indexOf(b.subject);
      if (pa !== undefined && pb !== undefined) return pa - pb;
      if (pa !== undefined) return -1;
      if (pb !== undefined) return 1;
      return a.order - b.order;
    });
}

/** Topics the student took off the plan, for the "Usunięte" list where they can be put back. */
export function removedTopics(profile: ExamProfile, prefs: Record<string, TopicPrefs> = {}): CurriculumTopic[] {
  return Object.values(TOPICS).filter((topic) => prefs[topic.id]?.removed && profile.subjects.includes(topic.subject));
}

/** Topics of the profile's subjects outside its exam, which "Dodaj temat" offers. */
export function addableTopics(profile: ExamProfile, prefs: Record<string, TopicPrefs> = {}): CurriculumTopic[] {
  return Object.values(TOPICS).filter((topic) => profile.subjects.includes(topic.subject) && !inScope(topic, profile) && !prefs[topic.id]?.added && !topic.exams.every((tag) => tag === "mu"));
}

/** The exam's display name: "Egzamin ósmoklasisty", "Matura · podstawowa", "Matura · rozszerzona · matematyka" (D2: with its extended subject; none chosen reads as basic). */
export function examName(profile: Pick<ExamProfile, "exam" | "level"> & Partial<Pick<ExamProfile, "extendedSubject">>) {
  if (profile.exam === "e8") return "Egzamin ósmoklasisty";
  if (profile.exam === "exploring") return "Jeszcze wybieram";
  if (profile.level !== "extended") return "Matura · podstawowa";
  if (profile.extendedSubject === undefined) return "Matura · rozszerzona";
  return profile.extendedSubject ? `Matura · rozszerzona · ${SUBJECT_DATA[profile.extendedSubject].name.toLowerCase()}` : "Matura · podstawowa";
}

/** The profile's name in the switcher: the exam, and its subjects when it is not all three. */
export function profileName(profile: ExamProfile) {
  const base = profile.exam === "e8" ? "Egzamin ósmoklasisty" : profile.exam === "exploring" ? "Profil ogólny" : "Matura";
  if (profile.subjects.length === SUBJECT_IDS.length) return base;
  return `${base} · ${profile.subjects.map((subject) => SUBJECT_SHORT[subject]).join(", ")}`;
}
