/*
 * "Tryb testowy AI" (AI-core item 4): the written replies a message gets when it has no hashtag, picked by what was
 * asked. They are written by hand, not by a model: they show how a reply looks (formulas, tables, lists, a long
 * explanation), never how well the AI teaches. The maths in them is checked; examples are our own, labelled "Przykład".
 */

export type Sample = "maths" | "roots" | "quadratic" | "graph" | "table" | "polish" | "english" | "more";

/** Three backticks, which a template can't hold as they are. */
const FENCE = "```";

const MATHS = String.raw`## Ułamki i pierwiastki

**Co to jest.** Ułamek $\frac{a}{b}$ mówi, że całość podzielono na $b$ równych części i wzięto $a$ z nich. Pierwiastek $\sqrt{a}$ to liczba nieujemna, która podniesiona do kwadratu daje $a$.

**Dlaczego to działa.** Dodawać można tylko części tej samej wielkości, dlatego ułamki sprowadza się do wspólnego mianownika:

$$\frac{a}{b} + \frac{c}{d} = \frac{a \cdot d + b \cdot c}{b \cdot d}$$

Pierwiastek odwraca potęgowanie, więc iloczyn można rozdzielić: $\sqrt{a \cdot b} = \sqrt{a} \cdot \sqrt{b}$ dla $a, b \geq 0$.

**Przykład.** Obliczmy $\frac{1}{2} + \frac{\sqrt{12}}{3\sqrt{3}}$.

1. Rozkładamy liczbę pod pierwiastkiem: $\sqrt{12} = \sqrt{4 \cdot 3} = 2\sqrt{3}$.
2. Skracamy przez $\sqrt{3}$: $\frac{2\sqrt{3}}{3\sqrt{3}} = \frac{2}{3}$.
3. Sprowadzamy do wspólnego mianownika: $\frac{1}{2} + \frac{2}{3} = \frac{3}{6} + \frac{4}{6} = \frac{7}{6}$.

**Częsty błąd.** Pierwiastka z sumy nie wolno rozdzielać: $\sqrt{9 + 16} = \sqrt{25} = 5$, a $\sqrt{9} + \sqrt{16} = 7$.

Ile to $\sqrt{50} : \sqrt{2}$?`;

/** The whole topic on the E8 level: what the acceptance test's first reply looks like. */
const ROOTS = String.raw`## Pierwiastki

**Co to jest.** Pierwiastek kwadratowy $\sqrt{a}$ to liczba nieujemna, która podniesiona do kwadratu daje $a$. Pierwiastek sześcienny $\sqrt[3]{a}$ to liczba, która podniesiona do sześcianu daje $a$.

| Liczba | Pierwiastek | Bo |
|:--|:--|:--|
| $49$ | $\sqrt{49} = 7$ | $7^2 = 49$ |
| $125$ | $\sqrt[3]{125} = 5$ | $5^3 = 125$ |

**Szacowanie.** Nie każdy pierwiastek jest liczbą całkowitą. $\sqrt{2}$ leży między $1$ a $2$, bo $1 < 2 < 4$:

${FENCE}wykres
{"os":[0,3],"punkty":[[1.414,"√2"]]}
${FENCE}

**Działania.** Iloczyn i iloraz można rozdzielić, gdy $a \geq 0$ i $b > 0$:

$$\sqrt{a \cdot b} = \sqrt{a} \cdot \sqrt{b} \qquad \sqrt{\frac{a}{b}} = \frac{\sqrt{a}}{\sqrt{b}}$$

**Przykład.** Wyłączmy czynnik przed pierwiastek w liczbie $\sqrt{72}$.

1. Szukamy największego kwadratu, który dzieli $72$: to $36$.
2. Rozkładamy: $\sqrt{72} = \sqrt{36 \cdot 2} = \sqrt{36} \cdot \sqrt{2}$.
3. Wynik: $\sqrt{72} = 6\sqrt{2}$.

**Typowy błąd.** Pierwiastka z sumy nie wolno rozdzielać: $\sqrt{9 + 16} = \sqrt{25} = 5$, a $\sqrt{9} + \sqrt{16} = 7$.`;

const QUADRATIC = String.raw`## Funkcja kwadratowa

**Co to jest.** To funkcja $f(x) = ax^2 + bx + c$, gdzie $a \neq 0$. Jej wykresem jest parabola.

**Dlaczego liczymy deltę.** Miejsca zerowe to rozwiązania równania $ax^2 + bx + c = 0$. O ich liczbie decyduje $\Delta = b^2 - 4ac$:

| Delta | Miejsca zerowe |
|:--|:--|
| $\Delta > 0$ | dwa |
| $\Delta = 0$ | jedno |
| $\Delta < 0$ | brak |

$$x_{1,2} = \frac{-b \pm \sqrt{\Delta}}{2a}$$

**Przykład.** $f(x) = x^2 - 5x + 6$

1. $\Delta = (-5)^2 - 4 \cdot 1 \cdot 6 = 25 - 24 = 1$
2. $x_1 = \frac{5 - 1}{2} = 2$, $x_2 = \frac{5 + 1}{2} = 3$

**Częsty błąd.** Zgubiony minus: gdy $b = -5$, to $-b = 5$ i $b^2 = 25$.

Ile miejsc zerowych ma $f(x) = x^2 + 4$?`;

const GRAPH = String.raw`## Wykres funkcji $f(x) = x^2 - 4x + 3$

Parabola ma ramiona skierowane w górę, bo $a = 1 > 0$.

${FENCE}wykres
{"x":[-1,5],"y":[-2,6],"f":["x^2-4x+3"],"punkty":[[1,0],[3,0],[2,-1,"W"]]}
${FENCE}

Najważniejsze punkty:

| $x$ | 0 | 1 | 2 | 3 | 4 |
|:--|--:|--:|--:|--:|--:|
| $f(x)$ | 3 | 0 | $-1$ | 0 | 3 |

- wierzchołek: $W = (2, -1)$, bo $p = -\frac{b}{2a} = \frac{4}{2} = 2$
- miejsca zerowe: $x_1 = 1$, $x_2 = 3$
- oś symetrii: prosta $x = 2$

Dla jakich $x$ wykres leży pod osią?`;

const TABLE = String.raw`## Wzory na pola figur

| Figura | Pole | Oznaczenia |
|:--|:--|:--|
| Trójkąt | $P = \frac{a \cdot h}{2}$ | $a$: podstawa, $h$: wysokość |
| Trapez | $P = \frac{(a + b) \cdot h}{2}$ | $a, b$: podstawy |
| Romb | $P = \frac{e \cdot f}{2}$ | $e, f$: przekątne |
| Koło | $P = \pi r^2$ | $r$: promień |

Wysokość zawsze jest prostopadła do podstawy. Ile wynosi pole trójkąta o podstawie 8 i wysokości 5?`;

const POLISH = `## Środki stylistyczne

**Co to jest.** Środek stylistyczny to sposób użycia słów, który wzmacnia znaczenie albo nastrój. Na egzaminie nazwa to początek: trzeba jeszcze napisać, **po co** autor go użył.

| Środek | Na czym polega | Przykład (własny) |
|:--|:--|:--|
| Epitet | określenie rzeczownika | *srebrny świt* |
| Porównanie | zestawienie ze słowem „jak” | *cichy jak śnieg* |
| Metafora | nowe znaczenie połączonych słów | *morze świateł* |
| Uosobienie | cechy ludzkie rzeczy | *wiatr szepcze* |

**Jak o tym pisać:**

1. Nazwij środek.
2. Wskaż go w tekście.
3. Napisz, jaki daje efekt i jak łączy się z tematem.

**Częsty błąd.** Porównanie to nie metafora: poznasz je po słowach „jak”, „jakby”, „niczym”.

Jaki środek widzisz w zdaniu: *Noc otuliła miasto*?`;

const ENGLISH = `## Past simple czy present perfect?

**Różnica.** *Past simple* mówi, **kiedy** coś się stało. *Present perfect* łączy przeszłość z teraz: liczy się skutek, a nie data.

| Czas | Budowa | Przykład |
|:--|:--|:--|
| Past simple | verb + **-ed** / II forma | *I **lost** my keys yesterday.* |
| Present perfect | **have / has** + III forma | *I **have lost** my keys.* |

Słowa, które podpowiadają czas:

- past simple: *yesterday, last week, in 2020, ago*
- present perfect: *already, yet, ever, never, since, for*

**Częsty błąd.** ~~I have seen him yesterday~~: przy *yesterday* zawsze jest past simple, więc *I **saw** him yesterday*.

Uzupełnij: *She ___ (live) here since 2019.*`;

const MORE = String.raw`## Część druga

**Usuwanie niewymierności.** Gdy w mianowniku stoi pierwiastek, mnożymy licznik i mianownik przez tę samą liczbę:

$$\frac{6}{\sqrt{3}} = \frac{6 \cdot \sqrt{3}}{\sqrt{3} \cdot \sqrt{3}} = \frac{6\sqrt{3}}{3} = 2\sqrt{3}$$

Wartość się nie zmienia, bo $\frac{\sqrt{3}}{\sqrt{3}} = 1$.

**Przykład.** $\frac{10}{\sqrt{5}} = \frac{10\sqrt{5}}{5} = 2\sqrt{5}$

Jak zapiszesz bez pierwiastka w mianowniku $\frac{4}{\sqrt{2}}$?`;

export const SAMPLES: Record<Sample, string> = { maths: MATHS, roots: ROOTS, quadratic: QUADRATIC, graph: GRAPH, table: TABLE, polish: POLISH, english: ENGLISH, more: MORE };

/** Longer than any plan's reply ceiling, so #long always ends at it: cut on a whole sentence, with "Dalej". */
export const LONG = Array.from({ length: 3 }, () => [MATHS, QUADRATIC, TABLE, MORE].join("\n\n")).join("\n\n");

/** A step's explanation: the step the route's note names (lib/ai/asks.ts stepNote), with a worked example. */
export const stepReply = (asked: string) => {
  const title = /: „([^”]+)”\./.exec(asked)?.[1] ?? "Krok";
  return String.raw`## ${title}

W tym kroku pracujemy na jednej zasadzie: pierwiastek odwraca potęgowanie, więc $\sqrt{a^2} = a$ dla $a \geq 0$.

**Przykład.** $\sqrt{50} + \sqrt{8}$

1. $\sqrt{50} = \sqrt{25 \cdot 2} = 5\sqrt{2}$
2. $\sqrt{8} = \sqrt{4 \cdot 2} = 2\sqrt{2}$
3. $5\sqrt{2} + 2\sqrt{2} = 7\sqrt{2}$

**Typowy błąd.** Dodawać można tylko takie same pierwiastki: $\sqrt{2} + \sqrt{3}$ zostaje bez zmian.`;
};

/** The course the test model plans: for roots the real steps, for any other topic four general ones. */
export const courseSteps = (topic: string) =>
  /pierwiast/i.test(topic)
    ? [
        { title: "Co to jest pierwiastek i jak go szacować", about: "Pierwiastek kwadratowy i sześcienny, szacowanie między liczbami całkowitymi." },
        { title: "Mnożenie i dzielenie pierwiastków", about: "Pierwiastek z iloczynu i z ilorazu, kiedy wolno rozdzielać." },
        { title: "Czynnik przed pierwiastkiem i pod nim", about: "Wyłączanie czynnika przed pierwiastek, włączanie pod pierwiastek i porównywanie." },
      ]
    : [
        { title: "Podstawy", about: "Najważniejsze pojęcia i własny przykład." },
        { title: "Pierwsze zadania", about: "Jak czytać treść i od czego zacząć." },
        { title: "Typowe błędy", about: "Na co uważać na egzaminie." },
        { title: "Trudniejsze zadania", about: "Jak łączyć kilka kroków w jednym rozwiązaniu." },
      ];

/** Which written reply fits what was asked; null for a short guiding one. */
export function sampleFor(asked: string): Sample | null {
  const text = asked.toLowerCase();
  if (/^\s*(dalej|kontynuuj|następna część)[\s.!]*$/.test(text)) return "more";
  if (/wykres|narysuj|parabol/.test(text)) return "graph";
  if (/tabel|zestawi|wzory/.test(text)) return "table";
  if (/angielsk|present|past simple|perfect|tense|grammar|\b(the|explain|what|how|is|are)\b/.test(text)) return "english";
  if (/polski|styli|epitet|metafor|porównani|lektur|rozprawk|wiersz/.test(text)) return "polish";
  if (/kwadratow|delt[aęy]|miejsc\S* zerow/.test(text)) return "quadratic";
  if (/pierwiast/.test(text)) return "roots";
  if (/ułamk|potęg/.test(text)) return "maths";
  return null;
}
