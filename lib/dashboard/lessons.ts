/*
 * Topic lessons (PRODUCT.md: "a roadmap node is a full learning module"):
 * a short introduction, the rules that matter, one worked example, a way to
 * remember it and a summary. The preview ships nine sample lessons, three a
 * subject, each marked "Lekcja przykładowa"; every other topic says its
 * lesson is being prepared and offers practice instead.
 */

export type Lesson = {
  topicId: string;
  intro: string;
  /** "Najważniejsze": two to four rules, formulas written as the sheet writes them. */
  rules: string[];
  /** "Przykład krok po kroku": a task and its solution in steps. */
  example: { task: string; steps: string[] };
  /** "Jak zapamiętać": one memory tip. */
  tip: string;
  /** "Podsumowanie": what to take away, in a sentence or two. */
  summary: string;
};

const LIST: Lesson[] = [
  {
    topicId: "math.liczby.procenty",
    intro: "Procent to setna część całości. Na maturze wraca w zadaniach o cenach, podwyżkach, obniżkach i lokatach.",
    rules: ["p% liczby a = p/100 · a", "Podwyżka o p%: a · (1 + p/100)", "Obniżka o p%: a · (1 − p/100)", "Dwie zmiany po sobie mnożysz, nie dodajesz: +10% i −10% to a · 1,1 · 0,9 = 0,99a."],
    example: { task: "Cena 240 zł wzrosła o 15%, a potem spadła o 15%. Ile wynosi końcowa cena?", steps: ["Po podwyżce: 240 · 1,15 = 276 zł.", "Po obniżce: 276 · 0,85 = 234,60 zł.", "Cena jest niższa niż na początku, bo 15% liczysz drugi raz od większej kwoty."] },
    tip: "Zamieniaj procent na mnożnik: +p% to · (1 + p/100), −p% to · (1 − p/100). Mnożniki łatwo łączyć.",
    summary: "Procent zawsze liczysz od konkretnej wielkości. Kolejne zmiany procentowe to kolejne mnożenia.",
  },
  {
    topicId: "math.liczby.potegi-i-pierwiastki",
    intro: "Potęgi i pierwiastki to język, w którym zapisuje się wiele zadań maturalnych — od działań na liczbach po funkcje wykładnicze.",
    rules: ["aʳ · aˢ = aʳ⁺ˢ", "aʳ : aˢ = aʳ⁻ˢ", "(aʳ)ˢ = aʳ˙ˢ", "√(a²) = |a|"],
    example: { task: "Oblicz 5⁴ · 5⁷ : 5⁸.", steps: ["Przy mnożeniu potęg o tej samej podstawie dodajesz wykładniki: 5⁴ · 5⁷ = 5¹¹.", "Przy dzieleniu odejmujesz: 5¹¹ : 5⁸ = 5³.", "5³ = 125."] },
    tip: "Ta sama podstawa: mnożenie to dodawanie wykładników, dzielenie to odejmowanie. Potęga potęgi — mnożenie.",
    summary: "Zanim policzysz, sprowadź wszystko do jednej podstawy i działaj na wykładnikach.",
  },
  {
    topicId: "math.wyrazenia.wzory-skroconego-mnozenia",
    intro: "Wzory skróconego mnożenia przyspieszają przekształcanie wyrażeń i rozkładanie ich na czynniki.",
    rules: ["(a + b)² = a² + 2ab + b²", "(a − b)² = a² − 2ab + b²", "a² − b² = (a − b)(a + b)"],
    example: { task: "Rozłóż na czynniki x² − 49.", steps: ["Rozpoznaj różnicę kwadratów: x² − 7².", "Zastosuj a² − b² = (a − b)(a + b).", "x² − 49 = (x − 7)(x + 7)."] },
    tip: "Środkowy wyraz to podwojony iloczyn: w (a + b)² nie zapominaj o 2ab — to najczęstszy błąd.",
    summary: "Kwadrat sumy i różnicy ma trzy wyrazy, różnica kwadratów rozkłada się na dwa nawiasy.",
  },
  {
    topicId: "polish.jezyk.czesci-mowy",
    intro: "Części mowy dzielimy na odmienne i nieodmienne. Rozpoznanie ich to podstawa zadań z gramatyki na egzaminie.",
    rules: ["Odmienne: rzeczownik, czasownik, przymiotnik, liczebnik, zaimek.", "Nieodmienne: przysłówek, przyimek, spójnik, partykuła, wykrzyknik.", "O części mowy decyduje pytanie, na które wyraz odpowiada, i to, czy się odmienia."],
    example: { task: "Jaką częścią mowy jest wyraz „szybko” w zdaniu „Biegł szybko”?", steps: ["Zadaj pytanie: biegł jak? — szybko.", "Wyraz odpowiada na pytanie „jak?” i określa czasownik.", "To przysłówek."] },
    tip: "Przymiotnik określa rzeczownik (jaki?), przysłówek — czasownik (jak?).",
    summary: "Najpierw sprawdź, czy wyraz się odmienia, potem zadaj mu pytanie.",
  },
  {
    topicId: "polish.pisownia.pisownia-nie",
    intro: "„Nie” piszemy łącznie albo rozdzielnie zależnie od części mowy, z którą się łączy.",
    rules: ["Z czasownikami rozdzielnie: nie wiem, nie mam.", "Z przymiotnikami i przysłówkami w stopniu równym łącznie: niedobry, niechętnie.", "W stopniu wyższym i najwyższym rozdzielnie: nie lepszy, nie najgorzej.", "Z rzeczownikami łącznie: niedbałość, nieprawda."],
    example: { task: "Wybierz poprawny zapis: (nie)ładny, (nie)ładniejszy.", steps: ["„Ładny” to przymiotnik w stopniu równym — piszemy łącznie: nieładny.", "„Ładniejszy” to stopień wyższy — piszemy rozdzielnie: nie ładniejszy."] },
    tip: "Czasownik i stopniowanie — osobno. Reszta zwykle razem.",
    summary: "Najpierw rozpoznaj część mowy i stopień, dopiero potem zdecyduj o zapisie.",
  },
  {
    topicId: "polish.jezyk.frazeologia",
    intro: "Frazeologizm to utrwalone połączenie wyrazów o znaczeniu przenośnym. Na egzaminie sprawdza się ich sens i poprawne użycie.",
    rules: ["Znaczenie frazeologizmu nie wynika wprost ze znaczeń słów.", "Frazeologizmu nie zmieniamy: „wziąć nogi za pas”, nie „wziąć ręce za pas”.", "Wiele frazeologizmów pochodzi z Biblii i mitologii."],
    example: { task: "Co znaczy „syzyfowa praca”?", steps: ["Syzyf z mitologii wtaczał głaz pod górę, a ten zawsze spadał.", "Praca bez końca i bez efektu.", "„Syzyfowa praca” to wysiłek daremny."] },
    tip: "Szukaj źródła: mitologia, Biblia, codzienność — z historii łatwiej zapamiętać sens.",
    summary: "Frazeologizm rozumiesz w całości i używasz w niezmienionej formie.",
  },
  {
    topicId: "english.czasy.present-perfect",
    intro: "Present Perfect łączy przeszłość z teraźniejszością: mówi o doświadczeniach i skutkach widocznych teraz.",
    rules: ["Budowa: have/has + III forma (past participle).", "Doświadczenia bez podanego czasu: I have visited London.", "Z ever, never, already, yet, just, for, since.", "Z określonym czasem w przeszłości (yesterday, in 2020) — Past Simple, nie Present Perfect."],
    example: { task: "Uzupełnij: She ___ (live) here since 2019.", steps: ["„Since 2019” mówi o czynności trwającej do teraz.", "To Present Perfect: has + lived.", "She has lived here since 2019."] },
    tip: "Pytanie kontrolne: czy podano, kiedy dokładnie? Jeśli tak — Past Simple.",
    summary: "Present Perfect: doświadczenie lub skutek teraz, bez konkretnej daty w przeszłości.",
  },
  {
    topicId: "english.konstrukcje.okresy-warunkowe",
    intro: "Okresy warunkowe opisują sytuacje zależne od warunku — realne, mało prawdopodobne i nierealne w przeszłości.",
    rules: ["First: If + Present Simple, will + bezokolicznik (realne).", "Second: If + Past Simple, would + bezokolicznik (mało prawdopodobne).", "Third: If + Past Perfect, would have + III forma (nierealne w przeszłości)."],
    example: { task: "Uzupełnij: If I ___ (know) the answer, I would tell you.", steps: ["Druga część ma „would tell” — to drugi okres warunkowy.", "W części z „if” stoi Past Simple.", "If I knew the answer, I would tell you."] },
    tip: "Patrz na drugą połowę zdania: will → 1, would → 2, would have → 3.",
    summary: "Czas po „if” zawsze jest o krok wcześniej niż w drugiej części zdania.",
  },
  {
    topicId: "english.konstrukcje.strona-bierna",
    intro: "Strona bierna stawia w centrum to, co się dzieje, a nie kto to robi.",
    rules: ["Budowa: to be (w odpowiednim czasie) + III forma.", "Present Simple: is/are made; Past Simple: was/were made.", "Wykonawcę dodajesz przez „by”, tylko gdy jest ważny."],
    example: { task: "Zamień na stronę bierną: They built the bridge in 1990.", steps: ["Czas: Past Simple → was/were.", "Podmiot: the bridge (liczba pojedyncza) → was.", "The bridge was built in 1990."] },
    tip: "Czas zdania zostaje ten sam — zmienia się tylko forma „to be”.",
    summary: "Strona bierna = to be w czasie zdania + III forma czasownika.",
  },
];

export const LESSONS: Record<string, Lesson> = Object.fromEntries(LIST.map((lesson) => [lesson.topicId, lesson]));
