import { choices, coef, frac, num, signed, sub, sup, type GraphSpec, type QuestionTemplate } from "@/lib/dashboard/bank/types";

/*
 * Maths — sample questions for the dashboard preview (see bank/types.ts).
 * Each template draws its own numbers, so every one can make a fresh
 * example of itself. The topics and concepts are the curriculum's
 * (lib/dashboard/curriculum.ts).
 */

function gcd(a: number, b: number): number {
  return b === 0 ? Math.abs(a) : gcd(b, a % b);
}

/** "3x − 2", "−x", "5" — a linear expression in x. */
function lin(m: number, n: number) {
  if (m === 0) return num(n);
  const head = `${coef(m)}x`;
  return n === 0 ? head : `${head} ${signed(n)}`;
}

/** "x² − 4x + 3" — a quadratic with leading coefficient a. */
function quad(a: number, b: number, c: number) {
  let out = `${coef(a)}x²`;
  if (b !== 0) out += ` ${b < 0 ? "−" : "+"} ${Math.abs(b) === 1 ? "" : num(Math.abs(b))}x`;
  if (c !== 0) out += ` ${signed(c)}`;
  return out;
}

/** A graph frame around a function: its domain, and a range padded to what it reaches there. */
function frame(fn: (x: number) => number, domain: [number, number], label: string, points: GraphSpec["points"] = []): GraphSpec {
  let low = Infinity;
  let high = -Infinity;
  for (let step = 0; step <= 60; step++) {
    const y = fn(domain[0] + ((domain[1] - domain[0]) * step) / 60);
    low = Math.min(low, y);
    high = Math.max(high, y);
  }
  return { fn, label, domain, range: [Math.floor(Math.min(low, 0) - 1), Math.ceil(Math.max(high, 0) + 1)], points };
}

export const MATH_TEMPLATES: QuestionTemplate[] = [
  /* ── Liczby i działania ─────────────────────────────────────────────── */
  {
    id: "m-frac-add",
    subject: "math",
    topic: "Ułamki zwykłe i dziesiętne",
    concept: "Dodawanie i odejmowanie ułamków",
    difficulty: "easy",
    exams: ["e8"],
    points: 1,
    variable: true,
    make: (r) => {
      const b = r.pick([2, 3, 4, 5, 6]);
      const d = r.pick([3, 4, 5, 8].filter((value) => value !== b));
      const a = r.int(1, b - 1);
      const c = r.int(1, d - 1);
      const lcm = (b * d) / gcd(b, d);
      const left = (a * lcm) / b;
      const right = (c * lcm) / d;
      return {
        prompt: `Oblicz ${a}/${b} + ${c}/${d}. Wynik podaj w postaci ułamka nieskracalnego.`,
        kind: "numeric",
        answer: frac(left + right, lcm),
        hints: [
          "Ułamki o różnych mianownikach dodasz dopiero po sprowadzeniu ich do wspólnego mianownika.",
          `Najmniejszy wspólny mianownik liczb ${b} i ${d} to ${lcm}.`,
          `Rozszerz oba ułamki do mianownika ${lcm}, dodaj liczniki, a na końcu sprawdź, czy wynik da się skrócić.`,
        ],
        solution: [`Wspólny mianownik: ${lcm}.`, `${a}/${b} = ${left}/${lcm}, a ${c}/${d} = ${right}/${lcm}.`, `${left}/${lcm} + ${right}/${lcm} = ${left + right}/${lcm} = ${frac(left + right, lcm)}.`],
        mistakes: ["Dodawanie osobno liczników i mianowników, np. 1/2 + 1/3 = 2/5.", "Pominięcie skracania wyniku."],
        nextTime: "Przy dodawaniu ułamków najpierw znajdź wspólny mianownik, rozszerz oba ułamki, dodaj same liczniki, a na końcu skróć wynik.",
        ai: `Pomyśl o dwóch tabliczkach czekolady: jedną podzielono na ${b}, drugą na ${d} kostek. Kostki mają różną wielkość, więc nie da się ich policzyć razem. Gdy podzielisz obie na ${lcm} równych kostek, wszystkie są takie same — i dopiero wtedy liczniki można dodać.`,
      };
    },
  },
  {
    id: "m-frac-word",
    subject: "math",
    topic: "Ułamki zwykłe i dziesiętne",
    concept: "Ułamki w zadaniach z treścią",
    difficulty: "medium",
    exams: ["e8"],
    points: 2,
    variable: true,
    make: (r) => {
      const [name, verb, them] = r.pick([
        ["Kasia", "przeczytała", "jej"],
        ["Bartek", "przeczytał", "mu"],
        ["Ola", "przeczytała", "jej"],
        ["Kuba", "przeczytał", "mu"],
      ] as const);
      const parts = r.pick([3, 4, 5, 6, 8]);
      const k = r.int(1, parts - 1);
      const pages = parts * r.pick([20, 30, 40, 45, 50]);
      const read = (pages * k) / parts;
      return {
        prompt: `${name} ${verb} ${k}/${parts} książki, która ma ${pages} stron. Ile stron zostało ${them} do przeczytania?`,
        kind: "numeric",
        answer: num(pages - read),
        unit: "stron",
        hints: ["Najpierw policz, ile stron to jest przeczytana część książki.", `1/${parts} książki to ${pages} : ${parts} = ${pages / parts} stron.`, `Przeczytane: ${k} · ${pages / parts} stron. Odejmij to od wszystkich ${pages} stron.`],
        solution: [`1/${parts} z ${pages} = ${pages / parts}.`, `${k}/${parts} z ${pages} = ${read} stron przeczytanych.`, `${pages} − ${read} = ${pages - read} stron zostało.`],
        mistakes: ["Podanie liczby przeczytanych stron zamiast tych, które zostały.", "Dzielenie przez licznik zamiast przez mianownik."],
        nextTime: "Zapisz, o co pyta zadanie: część, która została, to 1 minus ułamek przeczytany. Policz ją od razu z całości.",
        ai: `Ułamek ${k}/${parts} mówi: podziel całość na ${parts} równych części i weź ${k} z nich. Zostaje ${parts - k}/${parts} książki — możesz więc od razu policzyć ${parts - k}/${parts} z ${pages}, bez odejmowania.`,
      };
    },
  },
  {
    id: "m-powers",
    subject: "math",
    topic: "Potęgi i pierwiastki",
    concept: "Działania na potęgach",
    difficulty: "easy",
    exams: ["e8", "mp"],
    points: 1,
    formulas: ["powers"],
    variable: true,
    make: (r) => {
      const base = r.pick([2, 3, 5]);
      const a = r.int(3, 7);
      const b = r.int(3, 7);
      const c = r.int(2, a + b - 2);
      const e = a + b - c;
      const layout = choices(r, `${base}${sup(e)}`, [`${base}${sup(a * b - c)}`, `${base}${sup(a + b + c)}`, `${base * base}${sup(e)}`, `${base}${sup(e + 1)}`]);
      return {
        prompt: `Liczba ${base}${sup(a)} · ${base}${sup(b)} : ${base}${sup(c)} jest równa`,
        kind: "choice",
        ...layout,
        hints: ["Wszystkie potęgi mają tę samą podstawę — wystarczy działać na wykładnikach.", "Przy mnożeniu potęg o tej samej podstawie wykładniki się dodaje, przy dzieleniu odejmuje.", `Policz wykładnik: ${a} + ${b} − ${c}.`],
        solution: [`${base}${sup(a)} · ${base}${sup(b)} = ${base}${sup(a + b)}.`, `${base}${sup(a + b)} : ${base}${sup(c)} = ${base}${sup(e)}.`],
        mistakes: ["Mnożenie wykładników zamiast ich dodawania.", "Mnożenie podstaw: 2³ · 2⁴ ≠ 4⁷."],
        nextTime: "Przy tej samej podstawie działaj tylko na wykładnikach: mnożenie to dodawanie, dzielenie to odejmowanie. Podstawa się nie zmienia.",
        ai: `${base}${sup(a)} to ${a} czynników ${base} pomnożonych przez siebie, a ${base}${sup(b)} — ${b} kolejnych. Razem masz ich ${a + b}. Dzielenie przez ${base}${sup(c)} skreśla ${c} z nich, więc zostaje ${e}.`,
      };
    },
  },
  {
    id: "m-roots",
    subject: "math",
    topic: "Potęgi i pierwiastki",
    concept: "Wyłączanie czynnika przed pierwiastek",
    difficulty: "medium",
    exams: ["e8", "mp"],
    points: 1,
    variable: true,
    make: (r) => {
      const k = r.pick([2, 3, 4, 5]);
      const m = r.pick([2, 3, 5, 6, 7].filter((value) => value !== k));
      const n = k * k * m;
      const layout = choices(r, `${k}√${m}`, [`${m}√${k}`, `${k * k}√${m}`, `${k + 1}√${m}`, `${k}√${m + 1}`]);
      return {
        prompt: `Liczba √${n} jest równa`,
        kind: "choice",
        ...layout,
        hints: ["Rozłóż liczbę pod pierwiastkiem na iloczyn, w którym jeden czynnik jest kwadratem liczby naturalnej.", `${n} = ${k * k} · ${m}, a ${k * k} to kwadrat liczby ${k}.`, `√(${k * k} · ${m}) = √${k * k} · √${m}.`],
        solution: [`${n} = ${k * k} · ${m}.`, `√${n} = √${k * k} · √${m} = ${k}√${m}.`],
        mistakes: [`Wyłączenie przed pierwiastek samego kwadratu (${k * k}) zamiast jego pierwiastka (${k}).`, "Rozkład na czynniki, z których żaden nie jest kwadratem."],
        nextTime: "Rozłóż liczbę pod pierwiastkiem na największy kwadrat razy resztę, np. 72 = 36 · 2, i wyłącz pierwiastek z kwadratu: √72 = 6√2.",
        ai: `Szukasz w liczbie ${n} „ukrytego kwadratu”. Największy kwadrat, przez który ${n} się dzieli, to ${k * k}. Pierwiastek z niego wychodzi na zewnątrz jako ${k}, a reszta, ${m}, zostaje pod pierwiastkiem.`,
      };
    },
  },
  {
    id: "m-percent-of",
    subject: "math",
    topic: "Procenty",
    concept: "Procent z liczby",
    difficulty: "easy",
    exams: ["e8", "mp"],
    points: 1,
    formulas: ["percent"],
    variable: true,
    make: (r) => {
      const p = r.pick([5, 10, 15, 20, 25, 30, 40, 60, 75]);
      const n = 20 * r.int(2, 30);
      return {
        prompt: `Oblicz ${p}% liczby ${n}.`,
        kind: "numeric",
        answer: num((p * n) / 100),
        hints: ["Procent to setna część — p% liczby to p/100 tej liczby.", `1% liczby ${n} to ${num(n / 100)}.`, `Pomnóż ${num(n / 100)} przez ${p}.`],
        solution: [`${p}% = ${p}/100.`, `${p}/100 · ${n} = ${num((p * n) / 100)}.`],
        mistakes: ["Dzielenie liczby przez procent zamiast mnożenia przez p/100.", "Przesunięcie przecinka o złą liczbę miejsc."],
        nextTime: "p% z liczby to liczba · p/100. Zamień procent na ułamek dziesiętny i pomnóż, np. 15% z 80 = 0,15 · 80.",
        ai: `Najprościej zacząć od 1% albo 10%. 10% liczby ${n} to ${num(n / 10)} — z tego łatwo złożyć ${p}%.`,
      };
    },
  },
  {
    id: "m-percent-change",
    subject: "math",
    topic: "Procenty",
    concept: "Podwyżki i obniżki",
    difficulty: "medium",
    exams: ["e8", "mp"],
    points: 2,
    formulas: ["percent"],
    variable: true,
    make: (r) => {
      const price = r.pick([120, 200, 250, 300, 400, 500, 800]);
      const a = r.pick([10, 20, 25, 50]);
      const up = (price * (100 + a)) / 100;
      const result = (up * (100 - a)) / 100;
      return {
        prompt: `Cenę kurtki, która kosztowała ${price} zł, podniesiono o ${a}%, a po miesiącu nową cenę obniżono o ${a}%. Ile kosztuje teraz kurtka?`,
        kind: "numeric",
        answer: num(result),
        unit: "zł",
        hints: ["Obniżka liczy się od ceny po podwyżce, nie od ceny początkowej.", `Po podwyżce kurtka kosztuje ${num(up)} zł.`, `Obniż ${num(up)} zł o ${a}%: pomnóż przez ${num((100 - a) / 100)}.`],
        solution: [`Po podwyżce: ${price} · ${num((100 + a) / 100)} = ${num(up)} zł.`, `Po obniżce: ${num(up)} · ${num((100 - a) / 100)} = ${num(result)} zł.`],
        mistakes: [`Przekonanie, że cena wraca do ${price} zł — obniżka liczy się od wyższej kwoty.`],
        nextTime: "Każdą zmianę procentową licz od kwoty, która jest w danej chwili: najpierw podwyżka, potem obniżka już od nowej ceny.",
        ai: `Podwyżka i obniżka o ten sam procent nie znoszą się, bo liczysz je od różnych kwot. Obniżka ${a}% od ${num(up)} zł jest większa niż podwyżka ${a}% od ${price} zł, więc cena końcowa wychodzi niższa niż na początku.`,
      };
    },
  },
  {
    id: "m-percent-points",
    subject: "math",
    topic: "Procenty",
    concept: "Punkty procentowe",
    difficulty: "medium",
    exams: ["mp"],
    points: 1,
    variable: true,
    make: (r) => {
      const [from, to] = r.pick([
        [4, 5],
        [5, 6],
        [2, 3],
        [8, 10],
        [10, 12],
      ] as const);
      const percent = ((to - from) / from) * 100;
      const layout = choices(r, `${num(percent)}%`, [`${to - from}%`, `${num(Math.round(((to - from) / to) * 1000) / 10)}%`, `${to}%`, `${num(percent * 2)}%`]);
      return {
        prompt: `Oprocentowanie lokaty wzrosło z ${from}% do ${to}%. O ile procent wzrosło oprocentowanie?`,
        kind: "choice",
        ...layout,
        hints: ["Różnica dwóch wielkości podanych w procentach to punkty procentowe — a pytanie dotyczy procentów.", `Wzrost o ${to - from} punkt(y) procentowe — jaką częścią ${from}% jest ta zmiana?`, `Policz (${to} − ${from}) / ${from} · 100%.`],
        solution: [`Zmiana: ${to}% − ${from}% = ${to - from} p.p.`, `Względnie: ${to - from} / ${from} = ${num((to - from) / from)}, czyli ${num(percent)}%.`],
        mistakes: [`Odpowiedź „o ${to - from}%” — to zmiana w punktach procentowych, nie w procentach.`],
        nextTime: "Gdy porównujesz dwa procenty, różnica wyrażona w procentach to punkty procentowe. Zmianę „o ile procent” licz względem wartości początkowej.",
        ai: `Punkty procentowe mówią, o ile przesunęła się wskazówka (z ${from} na ${to}). Procenty mówią, o ile to dużo w porównaniu z tym, co było: ${to - from} w stosunku do ${from} to ${num(percent)}%.`,
      };
    },
  },
  {
    id: "m-abs",
    subject: "math",
    topic: "Wartość bezwzględna",
    concept: "Równania z wartością bezwzględną",
    difficulty: "easy",
    exams: ["mp", "mr"],
    points: 1,
    variable: true,
    make: (r) => {
      const a = r.pick([-4, -3, -2, -1, 1, 2, 3, 4, 5, 6]);
      const b = r.int(2, 8);
      return {
        prompt: `Rozwiąż równanie |x ${signed(-a)}| = ${b}.`,
        kind: "numeric",
        answer: `${a - b};${a + b}`,
        hints: ["|x − a| to odległość liczby x od liczby a na osi liczbowej.", `Szukasz liczb, które leżą w odległości ${b} od ${num(a)}.`, `Jedna jest o ${b} większa od ${num(a)}, druga o ${b} mniejsza.`],
        solution: [`x ${signed(-a)} = ${b} lub x ${signed(-a)} = −${b}.`, `x = ${num(a + b)} lub x = ${num(a - b)}.`],
        mistakes: ["Podanie tylko jednego rozwiązania.", "Pomylenie znaku przy przenoszeniu liczby a."],
        nextTime: "Równanie |x − a| = b ma dwa przypadki: x − a = b i x − a = −b. Zapisz oba, zanim zaczniesz liczyć.",
        ai: `Zaznacz na osi punkt ${num(a)} i odmierz od niego ${b} w lewo i ${b} w prawo. Trafiasz w ${num(a - b)} i ${num(a + b)} — to dwa rozwiązania, bo odległość ${b} można przejść w obie strony.`,
      };
    },
  },
  {
    id: "m-log-def",
    subject: "math",
    topic: "Logarytmy",
    concept: "Definicja logarytmu",
    difficulty: "easy",
    exams: ["mp", "mr"],
    points: 1,
    formulas: ["log"],
    variable: true,
    make: (r) => {
      const base = r.pick([2, 3, 5]);
      const k = base === 5 ? r.int(2, 3) : r.int(2, 5);
      const value = base ** k;
      return {
        prompt: `Oblicz log${sub(base)} ${value}.`,
        kind: "numeric",
        answer: String(k),
        hints: [`log${sub(base)} ${value} to wykładnik, do którego trzeba podnieść ${base}, żeby dostać ${value}.`, `Zapisz ${value} jako potęgę liczby ${base}.`, `${base}${sup(k - 1)} = ${base ** (k - 1)}. Spróbuj o jeden więcej.`],
        solution: [`${value} = ${base}${sup(k)}.`, `log${sub(base)} ${value} = ${k}.`],
        mistakes: ["Dzielenie liczby przez podstawę zamiast szukania wykładnika."],
        nextTime: "Zamień logarytm na pytanie o wykładnik: logₐ b = c znaczy aᶜ = b. Szukaj potęgi podstawy, która daje liczbę.",
        ai: `Logarytm odpowiada na pytanie: „ile razy trzeba pomnożyć ${base} przez siebie, żeby dostać ${value}?”. Licz: ${Array.from({ length: k }, () => base).join(" · ")} = ${value} — to ${k} razy.`,
      };
    },
  },
  {
    id: "m-log-sum",
    subject: "math",
    topic: "Logarytmy",
    concept: "Własności logarytmów",
    difficulty: "medium",
    exams: ["mp", "mr"],
    points: 1,
    formulas: ["log"],
    variable: true,
    make: (r) => {
      const [base, m, n, k] = r.pick([
        [6, 4, 9, 2],
        [10, 20, 5, 2],
        [10, 4, 25, 2],
        [12, 16, 9, 2],
        [3, 9, 27, 5],
        [2, 8, 4, 5],
      ] as const);
      return {
        prompt: `Oblicz log${sub(base)} ${m} + log${sub(base)} ${n}.`,
        kind: "numeric",
        answer: String(k),
        hints: ["Suma logarytmów o tej samej podstawie to logarytm iloczynu.", `log${sub(base)} ${m} + log${sub(base)} ${n} = log${sub(base)} (${m} · ${n}).`, `${m} · ${n} = ${m * n}. Którą potęgą liczby ${base} jest ${m * n}?`],
        solution: [`log${sub(base)} ${m} + log${sub(base)} ${n} = log${sub(base)} ${m * n}.`, `${m * n} = ${base}${sup(k)}, więc wynik to ${k}.`],
        mistakes: ["Liczenie każdego logarytmu osobno, gdy nie wychodzi liczba całkowita.", "Dodawanie liczb pod logarytmami zamiast ich mnożenia."],
        nextTime: "Sumę logarytmów o tej samej podstawie zamień na logarytm iloczynu: logₐ x + logₐ y = logₐ(x · y). Dopiero potem licz.",
        ai: `Logarytmy zamieniają mnożenie w dodawanie. Ta własność działa też w drugą stronę: dwie „brzydkie” wartości logarytmów mogą razem dać ładną liczbę, jeśli iloczyn ${m} · ${n} jest potęgą podstawy.`,
      };
    },
  },

  /* ── Wyrażenia algebraiczne ─────────────────────────────────────────── */
  {
    id: "m-expr-value",
    subject: "math",
    topic: "Wyrażenia algebraiczne",
    concept: "Wartość wyrażenia",
    difficulty: "easy",
    exams: ["e8", "mp"],
    points: 1,
    variable: true,
    make: (r) => {
      const a = r.int(2, 4);
      const b = r.pick([-5, -4, -3, -2, 2, 3, 4, 5]);
      const x = r.pick([-3, -2, -1, 2, 3]);
      const value = a * x * x + b * x;
      return {
        prompt: `Oblicz wartość wyrażenia ${quad(a, b, 0)} dla x = ${num(x)}.`,
        kind: "numeric",
        answer: num(value),
        hints: ["Wstaw liczbę w miejsce każdego x — ujemną weź w nawias.", `x² = (${num(x)})² = ${x * x}.`, `Policz ${a} · ${x * x} i ${num(b)} · (${num(x)}), potem dodaj.`],
        solution: [`${a} · (${num(x)})² = ${a} · ${x * x} = ${a * x * x}.`, `${num(b)} · (${num(x)}) = ${num(b * x)}.`, `${a * x * x} ${signed(b * x)} = ${num(value)}.`],
        mistakes: [`(${num(x)})² = ${num(-x * x)} — kwadrat liczby ujemnej jest dodatni.`],
        nextTime: "Wstawiaj liczbę ujemną zawsze w nawiasie: (−3)² = 9, a −3² = −9. Kolejność: potęgi, mnożenie, dodawanie.",
        ai: "Bez nawiasu kalkulator — i ręka — liczą najpierw potęgę, a dopiero potem minus. Dlatego ujemną liczbę wstawiamy zawsze w nawias: wtedy do kwadratu idzie cała liczba razem ze znakiem.",
      };
    },
  },
  {
    id: "m-proof-consecutive",
    subject: "math",
    topic: "Wyrażenia algebraiczne",
    concept: "Upraszczanie wyrażeń",
    difficulty: "medium",
    exams: ["e8", "mp", "mr"],
    points: 3,
    make: () => ({
      prompt: "Uzasadnij, że suma trzech kolejnych liczb całkowitych jest podzielna przez 3.",
      kind: "open",
      answer: "Kolejne liczby to n, n + 1, n + 2. Ich suma: n + (n + 1) + (n + 2) = 3n + 3 = 3(n + 1), a to wielokrotność 3, więc suma jest podzielna przez 3.",
      keywords: [
        ["n+1", "n + 1", "n+2", "n + 2", "k+1", "k + 1", "x+1", "x + 1"],
        ["3n+3", "3n + 3", "3(n+1)", "3(n + 1)", "3k+3", "3k + 3", "3(k+1)", "3(k + 1)", "3x+3", "3x + 3", "3(x+1)", "3(x + 1)"],
        ["podziel", "dzieli si", "wielokrotn"],
      ],
      criteria: [
        { name: "Zapisanie kolejnych liczb", points: 1, miss: "nie ma zapisu n, n + 1, n + 2" },
        { name: "Przekształcenie sumy", points: 1, miss: "brakuje sumy w postaci 3(n + 1)" },
        { name: "Wniosek", points: 1, miss: "brakuje zdania, że suma dzieli się przez 3" },
      ],
      hints: ["Oznacz najmniejszą z liczb literą, np. n. Jak zapiszesz dwie następne?", "Dodaj n, n + 1 i n + 2 i uprość.", "Wyłącz 3 przed nawias i napisz, co z tego wynika."],
      solution: ["Kolejne liczby całkowite: n, n + 1, n + 2.", "n + (n + 1) + (n + 2) = 3n + 3 = 3(n + 1).", "3(n + 1) to iloczyn 3 i liczby całkowitej, więc suma dzieli się przez 3."],
      mistakes: ["Sprawdzenie na kilku przykładach zamiast dowodu dla dowolnego n.", "Policzenie 3n + 3 bez wniosku, że to wielokrotność 3."],
      nextTime: "W dowodzie oznacz kolejne liczby jako n, n + 1, n + 2, uprość wyrażenie i pokaż czynnik, który dowodzi tezy, np. 3(n + 1).",
      example: {
        prompt: "Uzasadnij, że suma dwóch kolejnych liczb nieparzystych jest podzielna przez 4.",
        steps: ["Kolejne liczby nieparzyste: 2n + 1 i 2n + 3.", "(2n + 1) + (2n + 3) = 4n + 4 = 4(n + 1).", "4(n + 1) to iloczyn 4 i liczby całkowitej, więc suma dzieli się przez 4."],
      },
      ai: "Przykłady (1 + 2 + 3 = 6, 4 + 5 + 6 = 15) pokazują, że to działa, ale nie dowodzą, że zawsze. Dowód robi to samo dla każdej liczby naraz: zamiast konkretnej liczby piszesz n — i widzisz, że suma zawsze ma postać 3 · coś.",
    }),
  },
  {
    id: "m-expr-simplify",
    subject: "math",
    topic: "Wyrażenia algebraiczne",
    concept: "Upraszczanie wyrażeń",
    difficulty: "medium",
    exams: ["e8", "mp"],
    points: 1,
    variable: true,
    make: (r) => {
      const a = r.int(1, 6);
      const b = r.pick([1, 2, 3, 4, 5, 6].filter((value) => value !== a));
      const layout = choices(r, lin(a - b, -a * b), [lin(a + b, -a * b), lin(a - b, a * b), `2x² ${a - b < 0 ? "−" : "+"} ${Math.abs(a - b) === 1 ? "" : Math.abs(a - b)}x ${signed(-a * b)}`, lin(b - a, -a * b)]);
      return {
        prompt: `Wyrażenie (x + ${a})(x − ${b}) − x² po uproszczeniu jest równe`,
        kind: "choice",
        ...layout,
        hints: ["Najpierw wymnóż nawiasy — każdy wyraz z pierwszego przez każdy z drugiego.", `(x + ${a})(x − ${b}) = x² − ${b}x + ${a}x − ${a * b}.`, "Odejmij x² i zredukuj wyrazy podobne."],
        solution: [`(x + ${a})(x − ${b}) = x² ${signed(a - b)}x ${signed(-a * b)}.`, `x² ${signed(a - b)}x ${signed(-a * b)} − x² = ${lin(a - b, -a * b)}.`],
        mistakes: ["Pominięcie iloczynu wyrazów wolnych.", "Błąd znaku przy mnożeniu przez −b."],
        nextTime: "Mnóż nawiasy wyraz po wyrazie i zapisz każdy iloczyn ze znakiem, a dopiero potem redukuj wyrazy podobne.",
        ai: "Mnożenie nawiasów to pole prostokąta o bokach (x + a) i (x − b): składa się z czterech kawałków. Po odjęciu x² zostają tylko trzy z nich — i właśnie one tworzą wynik.",
      };
    },
  },
  {
    id: "m-short-mult",
    subject: "math",
    topic: "Wzory skróconego mnożenia",
    concept: "Kwadrat sumy i różnicy",
    difficulty: "easy",
    exams: ["mp", "mr"],
    points: 1,
    formulas: ["short_mult"],
    variable: true,
    make: (r) => {
      const a = r.int(2, 9);
      const layout = choices(r, `x² − ${2 * a}x + ${a * a}`, [`x² − ${a * a}`, `x² + ${a * a}`, `x² − ${a}x + ${a * a}`, `x² + ${2 * a}x + ${a * a}`]);
      return {
        prompt: `Wyrażenie (x − ${a})² jest równe`,
        kind: "choice",
        ...layout,
        hints: ["Kwadrat różnicy ma trzy wyrazy, nie dwa.", "(a − b)² = a² − 2ab + b².", `Środkowy wyraz to −2 · x · ${a}.`],
        solution: [`(x − ${a})² = x² − 2 · x · ${a} + ${a}².`, `= x² − ${2 * a}x + ${a * a}.`],
        mistakes: [`(x − ${a})² = x² − ${a * a} — brakuje podwojonego iloczynu.`],
        nextTime: "Kwadrat sumy lub różnicy ma trzy wyrazy: (a − b)² = a² − 2ab + b². Sprawdź, czy masz podwojony iloczyn.",
        ai: `Zapisz (x − ${a})² jako (x − ${a})(x − ${a}) i wymnóż: dostaniesz x², dwa razy −${a}x i ${a * a}. Wzór to tylko skrót tego mnożenia.`,
      };
    },
  },
  {
    id: "m-diff-squares",
    subject: "math",
    topic: "Wzory skróconego mnożenia",
    concept: "Różnica kwadratów",
    difficulty: "medium",
    exams: ["mp", "mr"],
    points: 1,
    formulas: ["short_mult"],
    variable: true,
    make: (r) => {
      const n = r.pick([30, 40, 50, 60, 70, 100]);
      const d = r.int(1, 4);
      return {
        prompt: `Oblicz ${n + d}² − ${n - d}² bez kalkulatora.`,
        kind: "numeric",
        answer: num(4 * n * d),
        hints: ["Nie podnoś liczb do kwadratu — skorzystaj ze wzoru na różnicę kwadratów.", "a² − b² = (a − b)(a + b).", `(${n + d} − ${n - d})(${n + d} + ${n - d}) = ${2 * d} · ${2 * n}.`],
        solution: [`${n + d}² − ${n - d}² = (${n + d} − ${n - d})(${n + d} + ${n - d}).`, `= ${2 * d} · ${2 * n} = ${4 * n * d}.`],
        mistakes: ["Liczenie każdego kwadratu osobno — da się, ale łatwo o pomyłkę.", "Odejmowanie samych liczb przed podniesieniem do kwadratu."],
        nextTime: "Gdy widzisz a² − b², zapisz od razu (a − b)(a + b) i licz iloczyn. To szybsze niż dwa kwadraty.",
        ai: `Różnica kwadratów zamienia dwa duże mnożenia w jedno małe: zamiast ${n + d}² i ${n - d}² liczysz ${2 * d} · ${2 * n}.`,
      };
    },
  },

  /* ── Równania i nierówności ─────────────────────────────────────────── */
  {
    id: "m-linear-eq",
    subject: "math",
    topic: "Równania liniowe",
    concept: "Rozwiązywanie równań",
    difficulty: "easy",
    exams: ["e8", "mp"],
    points: 1,
    variable: true,
    make: (r) => {
      const x0 = r.int(-6, 9);
      const a = r.int(2, 7);
      const c = r.pick([-3, -2, -1, 0, 1].filter((value) => value !== a));
      const b = r.int(-9, 9);
      const d = (a - c) * x0 + b;
      return {
        prompt: `Rozwiąż równanie ${lin(a, b)} = ${lin(c, d)}.`,
        kind: "numeric",
        answer: num(x0),
        hints: ["Przenieś wyrazy z x na jedną stronę, a liczby na drugą.", "Przenosząc wyraz na drugą stronę, zmieniasz jego znak.", `Dostaniesz ${coef(a - c)}x = ${num(d - b)}. Podziel obie strony przez ${a - c}.`],
        solution: [c === 0 ? "Liczby przenosimy na prawą stronę." : "Wyrazy z x przenosimy na lewą stronę, liczby na prawą.", `${lin(a - c, 0)} = ${num(d - b)}.`, `x = ${num(d - b)} : ${num(a - c)} = ${num(x0)}.`],
        mistakes: ["Przeniesienie wyrazu bez zmiany znaku.", "Podzielenie tylko jednej strony równania."],
        nextTime: "Przenoś wyrazy z x na jedną stronę, liczby na drugą, zmieniając znak przy każdym przeniesieniu. Na końcu podziel obie strony przez współczynnik.",
        ai: "Równanie to waga w równowadze. Co zrobisz z jedną szalką — odejmiesz, dodasz, podzielisz — musisz zrobić z drugą. Cel: zostawić samo x po jednej stronie.",
      };
    },
  },
  {
    id: "m-linear-word",
    subject: "math",
    topic: "Równania liniowe",
    concept: "Zadania tekstowe",
    difficulty: "medium",
    exams: ["e8", "mp"],
    points: 2,
    variable: true,
    make: (r) => {
      const k = r.int(2, 8);
      const ania = r.int(5, 20);
      const sum = 2 * ania + k;
      return {
        prompt: `Tomek jest o ${k} lat starszy od Ani. Razem mają ${sum} lat. Ile lat ma Ania?`,
        kind: "numeric",
        answer: num(ania),
        unit: "lat",
        hints: ["Oznacz wiek Ani literą x. Jak wtedy zapiszesz wiek Tomka?", `Tomek ma x + ${k} lat, a razem: x + (x + ${k}) = ${sum}.`, `2x + ${k} = ${sum}. Rozwiąż to równanie.`],
        solution: [`x + (x + ${k}) = ${sum}.`, `2x = ${sum - k}.`, `x = ${ania}.`],
        mistakes: ["Podanie wieku Tomka zamiast Ani.", `Podzielenie ${sum} na pół bez uwzględnienia różnicy ${k} lat.`],
        nextTime: "Oznacz niewiadomą tym, o co pyta zadanie, zapisz drugą wielkość przez nią i ułóż jedno równanie z podanej sumy.",
        ai: `Odejmij od sumy różnicę: ${sum} − ${k} = ${sum - k}. Teraz oboje „mają tyle samo”, więc wystarczy podzielić przez 2. To ten sam rachunek co w równaniu, tylko bez liter.`,
      };
    },
  },
  {
    id: "m-system",
    subject: "math",
    topic: "Układy równań",
    concept: "Metoda przeciwnych współczynników",
    difficulty: "medium",
    exams: ["mp", "mr"],
    points: 2,
    variable: true,
    make: (r) => {
      const x0 = r.int(-4, 6);
      const y0 = r.int(-4, 6);
      const p = 2 * x0 + y0;
      const q = x0 - y0;
      return {
        prompt: `Rozwiązaniem układu równań 2x + y = ${num(p)} i x − y = ${num(q)} jest para liczb (x, y). Podaj wartość x.`,
        kind: "numeric",
        answer: num(x0),
        hints: ["Współczynniki przy y w obu równaniach są przeciwne.", "Dodaj równania stronami — y zniknie.", `3x = ${num(p)} ${signed(q)}.`],
        solution: [`(2x + y) + (x − y) = ${num(p)} ${signed(q)}.`, `3x = ${num(p + q)}, więc x = ${num(x0)}.`, `y = x − (${num(q)}) = ${num(y0)}.`],
        mistakes: ["Odjęcie równań zamiast dodania — y się wtedy nie redukuje.", "Błąd znaku przy wyrazie wolnym ujemnym."],
        nextTime: "Przy metodzie przeciwnych współczynników dobierz mnożniki tak, żeby przy jednej niewiadomej stały liczby przeciwne, i dodaj równania stronami.",
        ai: "Gdy przy jednej niewiadomej stoją liczby przeciwne (+1 i −1), dodanie równań usuwa ją jednym ruchem. Zostaje równanie z jedną niewiadomą, które już umiesz rozwiązać.",
      };
    },
  },
  {
    id: "m-quad-ineq",
    subject: "math",
    topic: "Nierówności kwadratowe",
    concept: "Zbiór rozwiązań z wykresu",
    difficulty: "hard",
    exams: ["mp", "mr"],
    points: 2,
    formulas: ["delta", "roots"],
    variable: true,
    make: (r) => {
      const r1 = r.int(-4, 1);
      const r2 = r1 + r.int(2, 6);
      const fn = (x: number) => (x - r1) * (x - r2);
      const layout = choices(r, `(${num(r1)}, ${num(r2)})`, [`(−∞, ${num(r1)}) ∪ (${num(r2)}, +∞)`, `⟨${num(r1)}, ${num(r2)}⟩`, `(${num(-r2)}, ${num(-r1)})`, `(${num(r1 - 1)}, ${num(r2 + 1)})`]);
      return {
        prompt: `Zbiorem wszystkich rozwiązań nierówności ${quad(1, -(r1 + r2), r1 * r2)} < 0 jest`,
        kind: "choice",
        ...layout,
        graph: frame(fn, [r1 - 2, r2 + 2], `f(x) = ${quad(1, -(r1 + r2), r1 * r2)}`, [
          { x: r1, y: 0, label: `x₁ = ${num(r1)}` },
          { x: r2, y: 0, label: `x₂ = ${num(r2)}` },
        ]),
        hints: ["Znajdź miejsca zerowe trójmianu — wykres przecina w nich oś x.", `Miejsca zerowe to ${num(r1)} i ${num(r2)}. Ramiona paraboli idą w górę.`, "Nierówność „< 0” pyta, gdzie wykres jest pod osią x — i bez końców, bo znak jest ostry."],
        solution: [`Δ = ${(r1 + r2) ** 2 - 4 * r1 * r2}, x₁ = ${num(r1)}, x₂ = ${num(r2)}.`, "Współczynnik przy x² jest dodatni, więc parabola jest pod osią między pierwiastkami.", `x ∈ (${num(r1)}, ${num(r2)}).`],
        mistakes: ["Wybór przedziału na zewnątrz pierwiastków — to rozwiązanie nierówności „> 0”.", "Domknięcie przedziału przy nierówności ostrej."],
        nextTime: "Narysuj parabolę przez miejsca zerowe: przy a > 0 wartości ujemne są między pierwiastkami. Przy nierówności ostrej przedział jest otwarty.",
        ai: "Najedź kursorem na wykres i zobacz, gdzie wartości funkcji są ujemne. Parabola z ramionami w górę „zanurza się” pod oś tylko między miejscami zerowymi — tam leży cały zbiór rozwiązań.",
      };
    },
  },
  {
    id: "m-discriminant",
    subject: "math",
    topic: "Nierówności kwadratowe",
    concept: "Wyróżnik i pierwiastki",
    difficulty: "medium",
    exams: ["mp", "mr"],
    points: 1,
    formulas: ["delta"],
    variable: true,
    make: (r) => {
      const kind = r.int(0, 2);
      let b: number;
      let c: number;
      if (kind === 0) {
        b = r.int(-4, 4);
        c = Math.floor((b * b) / 4) + r.int(1, 5);
      } else if (kind === 1) {
        const m = r.pick([-4, -3, -2, -1, 1, 2, 3, 4]);
        b = 2 * m;
        c = m * m;
      } else {
        const r1 = r.int(-5, 2);
        const r2 = r1 + r.int(1, 5);
        b = -(r1 + r2);
        c = r1 * r2;
      }
      const delta = b * b - 4 * c;
      const correct = delta > 0 ? "Dwa" : delta === 0 ? "Jedno" : "Zero";
      const layout = choices(r, correct, ["Dwa", "Jedno", "Zero", "Nieskończenie wiele"]);
      return {
        prompt: `Ile rozwiązań rzeczywistych ma równanie ${quad(1, b, c)} = 0?`,
        kind: "choice",
        ...layout,
        hints: ["O liczbie rozwiązań równania kwadratowego decyduje znak wyróżnika.", "Δ = b² − 4ac.", `Tu a = 1, b = ${num(b)}, c = ${num(c)}. Policz Δ i sprawdź jego znak.`],
        solution: [`Δ = (${num(b)})² − 4 · 1 · ${num(c)} = ${num(delta)}.`, delta > 0 ? "Δ > 0 — dwa rozwiązania." : delta === 0 ? "Δ = 0 — jedno rozwiązanie." : "Δ < 0 — brak rozwiązań rzeczywistych."],
        mistakes: ["Pominięcie minusa przy ujemnym b — (−4)² = 16.", "Mylenie Δ = 0 z brakiem rozwiązań."],
        nextTime: "Wypisz a, b i c ze znakami, zanim policzysz Δ = b² − 4ac. Δ > 0 to dwa pierwiastki, Δ = 0 jeden, Δ < 0 żadnego.",
        ai: "Wyróżnik mówi, jak parabola leży względem osi x: przecina ją dwa razy (Δ > 0), tylko jej dotyka (Δ = 0) albo w ogóle jej nie dosięga (Δ < 0). Każde przecięcie to jedno rozwiązanie.",
      };
    },
  },

  /* ── Funkcje ────────────────────────────────────────────────────────── */
  {
    id: "m-domain",
    subject: "math",
    topic: "Pojęcie funkcji",
    concept: "Dziedzina i zbiór wartości",
    difficulty: "easy",
    exams: ["mp", "mr"],
    points: 1,
    variable: true,
    make: (r) => {
      const a = r.int(1, 6);
      const b = r.pick([-5, -4, -3, -2, -1, 1, 2, 3, 4, 5].filter((value) => value !== -a));
      const layout = choices(r, `ℝ ∖ {${num(b)}}`, [`ℝ ∖ {${num(-b)}}`, `ℝ ∖ {${num(-a)}}`, "ℝ", `ℝ ∖ {${num(-a)}, ${num(b)}}`]);
      return {
        prompt: `Dziedziną funkcji f(x) = (x + ${a}) / (x ${signed(-b)}) jest zbiór`,
        kind: "choice",
        ...layout,
        hints: ["W dziedzinie są wszystkie x, dla których wzór ma sens.", "Nie wolno dzielić przez zero — sprawdź mianownik.", `x ${signed(-b)} = 0 dla x = ${num(b)}.`],
        solution: [`Mianownik: x ${signed(-b)} ≠ 0.`, `x ≠ ${num(b)}, więc D = ℝ ∖ {${num(b)}}.`],
        mistakes: ["Wykluczenie miejsca zerowego licznika zamiast mianownika.", "Pomylenie znaku liczby wykluczonej."],
        nextTime: "W ułamku wykluczasz liczby, które zerują mianownik. Przyrównaj mianownik do zera i rozwiąż.",
        ai: `Wstaw x = ${num(b)} do wzoru: w mianowniku wychodzi 0, a przez zero dzielić nie można. Każda inna liczba działa, więc z dziedziny wypada tylko ta jedna.`,
      };
    },
  },
  {
    id: "m-zero-linear",
    subject: "math",
    topic: "Pojęcie funkcji",
    concept: "Miejsca zerowe",
    difficulty: "easy",
    exams: ["mp", "mr"],
    points: 1,
    variable: true,
    make: (r) => {
      const m = r.pick([-3, -2, 2, 3, 4]);
      const x0 = r.int(-4, 4);
      const n = -m * x0;
      const fn = (x: number) => m * x + n;
      return {
        prompt: `Wyznacz miejsce zerowe funkcji f(x) = ${lin(m, n)}.`,
        kind: "numeric",
        answer: num(x0),
        graph: frame(fn, [x0 - 4, x0 + 4], `f(x) = ${lin(m, n)}`, [{ x: x0, y: 0, label: "miejsce zerowe" }]),
        hints: ["Miejsce zerowe to x, dla którego f(x) = 0.", `Rozwiąż równanie ${lin(m, n)} = 0.`, `${coef(m)}x = ${num(-n)}. Podziel przez ${m}.`],
        solution: [`${lin(m, n)} = 0.`, `${coef(m)}x = ${num(-n)}.`, `x = ${num(x0)}.`],
        mistakes: ["Podanie wartości f(0) — to punkt przecięcia z osią y, nie miejsce zerowe."],
        nextTime: "Miejsce zerowe to x, dla którego f(x) = 0. Przyrównaj wzór do zera i rozwiąż równanie.",
        ai: "Na wykresie miejsce zerowe to punkt, w którym prosta przecina oś x. Najedź na niego kursorem — wartość y jest tam równa zero.",
      };
    },
  },
  {
    id: "m-read-graph",
    subject: "math",
    topic: "Pojęcie funkcji",
    concept: "Odczytywanie z wykresu",
    difficulty: "medium",
    exams: ["mp", "mr"],
    points: 1,
    variable: true,
    make: (r) => {
      const p = r.int(-2, 3);
      const q = r.int(-4, 1);
      const fn = (x: number) => (x - p) ** 2 + q;
      return {
        prompt: `Na wykresie przedstawiono funkcję f. Odczytaj wartość f(${num(p + 2)}).`,
        kind: "numeric",
        answer: num(q + 4),
        graph: frame(fn, [p - 3, p + 3], "y = f(x)", [{ x: p, y: q, label: "wierzchołek" }]),
        hints: ["Wartość f(a) to współrzędna y punktu wykresu, który leży nad (lub pod) liczbą a na osi x.", `Znajdź na osi x liczbę ${num(p + 2)} i przesuń się pionowo do wykresu.`, "Najedź kursorem na wykres — pokaże dokładne współrzędne punktu."],
        solution: [`Nad x = ${num(p + 2)} wykres przechodzi przez punkt (${num(p + 2)}, ${num(q + 4)}).`, `f(${num(p + 2)}) = ${num(q + 4)}.`],
        mistakes: ["Odczytanie x zamiast y.", "Odczytanie wartości w sąsiednim punkcie kratki."],
        nextTime: "Znajdź na osi x podany argument, idź pionowo do wykresu i dopiero stamtąd poziomo do osi y.",
        ai: "f(a) czytasz zawsze w dwóch ruchach: najpierw w bok po osi x do liczby a, potem w górę lub w dół do wykresu. Liczba, na której się zatrzymasz na osi y, to wynik.",
      };
    },
  },
  {
    id: "m-slope",
    subject: "math",
    topic: "Funkcja liniowa",
    concept: "Współczynnik kierunkowy",
    difficulty: "easy",
    exams: ["mp", "mr"],
    points: 1,
    formulas: ["linear"],
    variable: true,
    make: (r) => {
      const x1 = r.int(-4, 2);
      const dx = r.int(1, 4);
      const m = r.pick([-3, -2, -1, 1, 2, 3]);
      const y1 = r.int(-3, 3);
      const x2 = x1 + dx;
      const y2 = y1 + m * dx;
      return {
        prompt: `Prosta przechodzi przez punkty A = (${num(x1)}, ${num(y1)}) i B = (${num(x2)}, ${num(y2)}). Oblicz jej współczynnik kierunkowy.`,
        kind: "numeric",
        answer: num(m),
        hints: ["Współczynnik kierunkowy mówi, o ile zmienia się y, gdy x rośnie o 1.", "a = (y₂ − y₁) / (x₂ − x₁).", `(${num(y2)} − (${num(y1)})) / (${num(x2)} − (${num(x1)})).`],
        solution: [`a = (${num(y2)} − (${num(y1)})) / (${num(x2)} − (${num(x1)})) = ${num(y2 - y1)} / ${dx}.`, `a = ${num(m)}.`],
        mistakes: ["Odwrócenie ilorazu: (x₂ − x₁) / (y₂ − y₁).", "Pomieszanie kolejności punktów w liczniku i mianowniku."],
        nextTime: "Współczynnik kierunkowy to a = (y₂ − y₁)/(x₂ − x₁). Bierz współrzędne w tej samej kolejności w liczniku i mianowniku.",
        ai: `Przejdź od A do B: w prawo o ${dx}, ${m > 0 ? "w górę" : "w dół"} o ${Math.abs(m * dx)}. Na każdy krok w prawo przypada ${Math.abs(m)} ${m > 0 ? "w górę" : "w dół"} — to właśnie współczynnik kierunkowy.`,
      };
    },
  },
  {
    id: "m-perpendicular",
    subject: "math",
    topic: "Funkcja liniowa",
    concept: "Proste równoległe i prostopadłe",
    difficulty: "medium",
    exams: ["mp", "mr"],
    points: 1,
    formulas: ["linear"],
    variable: true,
    make: (r) => {
      const a = r.pick([2, 3, 4, -2, -3, -5]);
      const b = r.int(-5, 5);
      const layout = choices(r, frac(-1, a), [frac(1, a), num(-a), num(a)]);
      return {
        prompt: `Prosta prostopadła do prostej y = ${lin(a, b)} ma współczynnik kierunkowy równy`,
        kind: "choice",
        ...layout,
        hints: ["Proste prostopadłe mają współczynniki, których iloczyn wynosi −1.", `${num(a)} · a = −1.`, `a = −1 / ${num(a)}.`],
        solution: [`a₁ · a₂ = −1, a₁ = ${num(a)}.`, `a₂ = −1/${num(a)} = ${frac(-1, a)}.`],
        mistakes: ["Zmiana tylko znaku — to nie daje prostej prostopadłej.", "Odwrócenie bez zmiany znaku."],
        nextTime: "Prosta prostopadła ma współczynnik a₂ = −1/a₁: odwróć ułamek i zmień znak. Równoległa ma ten sam współczynnik.",
        ai: "Obrót o 90° robi dwie rzeczy naraz: zamienia „bieg” z „wznoszeniem” (stąd odwrotność) i zmienia kierunek (stąd minus). Dlatego potrzebujesz obu: −1/a.",
      };
    },
  },
  {
    id: "m-vertex",
    subject: "math",
    topic: "Funkcja kwadratowa",
    concept: "Wierzchołek paraboli",
    difficulty: "medium",
    exams: ["mp", "mr"],
    points: 1,
    formulas: ["vertex", "canonical"],
    variable: true,
    make: (r) => {
      const p = r.int(-3, 4);
      const q = r.int(-5, 3);
      const b = -2 * p;
      const c = p * p + q;
      const fn = (x: number) => x * x + b * x + c;
      const layout = choices(r, `(${num(p)}, ${num(q)})`, [`(${num(-p)}, ${num(q)})`, `(${num(p)}, ${num(-q)})`, `(${num(q)}, ${num(p)})`, `(${num(p + 1)}, ${num(q)})`, `(${num(p)}, ${num(c)})`]);
      return {
        prompt: `Wierzchołek paraboli będącej wykresem funkcji f(x) = ${quad(1, b, c)} ma współrzędne`,
        kind: "choice",
        ...layout,
        graph: frame(fn, [p - 3, p + 3], `f(x) = ${quad(1, b, c)}`, [{ x: p, y: q, label: "W" }]),
        hints: ["Pierwsza współrzędna wierzchołka to p = −b / 2a.", `p = −(${num(b)}) / 2 = ${num(p)}.`, `Druga współrzędna to wartość funkcji w p: f(${num(p)}).`],
        solution: [`p = −b/2a = ${num(p)}.`, `q = f(${num(p)}) = ${num(q)}.`, `W = (${num(p)}, ${num(q)}).`],
        mistakes: ["Pominięcie minusa we wzorze p = −b/2a.", "Podanie wyrazu wolnego c jako drugiej współrzędnej."],
        nextTime: "Wierzchołek paraboli: p = −b/2a, q = f(p). Najpierw policz p, potem wstaw je do wzoru funkcji.",
        ai: `Wierzchołek leży na osi symetrii paraboli — dokładnie w połowie między punktami, w których wykres ma tę samą wysokość. Najedź na wykres: najniższy punkt to (${num(p)}, ${num(q)}).`,
      };
    },
  },
  {
    id: "m-quad-roots",
    subject: "math",
    topic: "Funkcja kwadratowa",
    concept: "Miejsca zerowe",
    difficulty: "medium",
    exams: ["mp", "mr"],
    points: 2,
    formulas: ["delta", "roots"],
    variable: true,
    make: (r) => {
      const r1 = r.int(-5, 3);
      const r2 = r1 + r.int(1, 6);
      const b = -(r1 + r2);
      const c = r1 * r2;
      const delta = b * b - 4 * c;
      return {
        prompt: `Rozwiąż równanie ${quad(1, b, c)} = 0.`,
        kind: "numeric",
        answer: `${r1};${r2}`,
        hints: ["Zacznij od wyróżnika.", `Δ = (${num(b)})² − 4 · ${num(c)} = ${delta}.`, `√Δ = ${Math.sqrt(delta)}. Podstaw do wzorów x = (−b ± √Δ) / 2.`],
        solution: [`Δ = ${delta}, √Δ = ${Math.sqrt(delta)}.`, `x₁ = (${num(-b)} − ${Math.sqrt(delta)}) / 2 = ${num(r1)}.`, `x₂ = (${num(-b)} + ${Math.sqrt(delta)}) / 2 = ${num(r2)}.`],
        mistakes: ["Zgubienie minusa przed b we wzorze na pierwiastki.", "Dzielenie tylko √Δ przez 2a, a nie całego licznika."],
        nextTime: "Policz Δ i √Δ osobno, a potem wstaw do x = (−b ± √Δ)/2a. Dziel przez 2a cały licznik.",
        ai: `Możesz też szukać dwóch liczb, których suma to ${num(r1 + r2)}, a iloczyn ${num(c)} (wzory Viète'a). Jeśli od razu przychodzą Ci do głowy ${num(r1)} i ${num(r2)}, to są rozwiązania — sprawdź, wstawiając je do równania.`,
      };
    },
  },
  {
    id: "m-quad-max",
    subject: "math",
    topic: "Funkcja kwadratowa",
    concept: "Wartość największa i najmniejsza",
    difficulty: "hard",
    exams: ["mp", "mr"],
    points: 2,
    formulas: ["vertex"],
    variable: true,
    make: (r) => {
      const p = r.int(-1, 3);
      const q = r.int(1, 6);
      const b = 2 * p;
      const c = q - p * p;
      const fn = (x: number) => -x * x + b * x + c;
      return {
        prompt: `Oblicz największą wartość funkcji f(x) = ${quad(-1, b, c)} w przedziale ⟨${num(p - 2)}, ${num(p + 1)}⟩.`,
        kind: "numeric",
        answer: num(q),
        graph: frame(fn, [p - 3, p + 3], `f(x) = ${quad(-1, b, c)}`, [{ x: p, y: q, label: "W" }]),
        hints: ["Ramiona paraboli idą w dół, więc największa wartość jest w wierzchołku — o ile leży w przedziale.", `p = −b / 2a = ${num(p)}. Czy ${num(p)} należy do ⟨${num(p - 2)}, ${num(p + 1)}⟩?`, `Tak — policz f(${num(p)}).`],
        solution: [`p = ${num(p)} ∈ ⟨${num(p - 2)}, ${num(p + 1)}⟩.`, `f(${num(p)}) = ${num(q)}.`, `Największa wartość: ${num(q)}.`],
        mistakes: ["Liczenie wartości tylko na końcach przedziału.", "Podanie pierwszej współrzędnej wierzchołka zamiast wartości."],
        nextTime: "Sprawdź, czy wierzchołek leży w przedziale. Jeśli tak, porównaj f(p) z wartościami na końcach przedziału.",
        ai: "Wyobraź sobie górkę: jej szczyt to wierzchołek. Jeśli szczyt mieści się w Twoim przedziale, nic nie jest wyżej. Gdyby leżał poza nim, najwyżej byłby koniec przedziału bliżej szczytu.",
      };
    },
  },
  {
    id: "m-shift",
    subject: "math",
    topic: "Przekształcenia wykresów",
    concept: "Przesunięcie o wektor",
    difficulty: "medium",
    exams: ["mp", "mr"],
    points: 1,
    variable: true,
    make: (r) => {
      const a = r.pick([-3, -2, -1, 1, 2, 3]);
      const b = r.pick([-4, -3, -2, -1, 1, 2, 3, 4]);
      const layout = choices(r, `y = (x ${signed(-a)})² ${signed(b)}`, [`y = (x ${signed(a)})² ${signed(b)}`, `y = (x ${signed(-a)})² ${signed(-b)}`, `y = (x ${signed(-b)})² ${signed(a)}`, `y = (x ${signed(a)})² ${signed(-b)}`]);
      return {
        prompt: `Wykres funkcji y = x² przesunięto o wektor u = [${num(a)}, ${num(b)}]. Otrzymano wykres funkcji`,
        kind: "choice",
        ...layout,
        hints: ["Przesunięcie o wektor [a, b] zamienia y = f(x) na y = f(x − a) + b.", `Przesunięcie w poziomie o ${num(a)}: w nawiasie pojawia się x ${signed(-a)}.`, `Przesunięcie w pionie o ${num(b)}: na końcu dopisujesz ${signed(b)}.`],
        solution: [`f(x − a) + b dla a = ${num(a)}, b = ${num(b)}.`, `y = (x ${signed(-a)})² ${signed(b)}.`],
        mistakes: ["Zmiana znaku w nawiasie w złą stronę — przesunięcie w prawo to „x − a”."],
        nextTime: "Przesunięcie o wektor [a, b] zamienia f(x) na f(x − a) + b. W prawo to minus w nawiasie, w górę to plus na zewnątrz.",
        ai: "Przesunięcie w bok działa „na odwrót”: żeby wierzchołek był w x = a, wyrażenie w nawiasie musi się zerować właśnie dla x = a — stąd (x − a).",
      };
    },
  },
  {
    id: "m-symmetry",
    subject: "math",
    topic: "Przekształcenia wykresów",
    concept: "Symetria względem osi",
    difficulty: "medium",
    exams: ["mp", "mr"],
    points: 1,
    variable: true,
    make: (r) => {
      const m = r.pick([-3, -2, 2, 3]);
      const n = r.pick([-4, -2, -1, 1, 3, 5]);
      const layout = choices(r, `y = ${lin(-m, -n)}`, [`y = ${lin(-m, n)}`, `y = ${lin(m, -n)}`, `y = ${lin(m, n)}`]);
      return {
        prompt: `Wykres funkcji y = ${lin(m, n)} odbito symetrycznie względem osi x. Otrzymano wykres funkcji`,
        kind: "choice",
        ...layout,
        hints: ["Symetria względem osi x zmienia znak wartości funkcji, a x zostawia bez zmian.", "y = f(x) przechodzi w y = −f(x).", `−(${lin(m, n)}) = ?`],
        solution: [`y = −f(x) = −(${lin(m, n)}).`, `y = ${lin(-m, -n)}.`],
        mistakes: ["Zmiana znaku tylko przy x — to symetria względem osi y.", "Zmiana znaku tylko wyrazu wolnego."],
        nextTime: "Symetria względem osi x zmienia znak całej funkcji: −f(x). Względem osi y zmienia znak argumentu: f(−x).",
        ai: "Odbicie w osi x to jak odbicie w lustrze leżącym poziomo: każdy punkt nad osią trafia pod nią na tę samą odległość. Dlatego zmienia się znak całego y, czyli całego wzoru.",
      };
    },
  },

  /* ── Ciągi ──────────────────────────────────────────────────────────── */
  {
    id: "m-arith-n",
    subject: "math",
    topic: "Ciąg arytmetyczny",
    concept: "Wzór na n-ty wyraz",
    difficulty: "easy",
    exams: ["mp", "mr"],
    points: 1,
    formulas: ["arith"],
    variable: true,
    make: (r) => {
      const a1 = r.int(-5, 8);
      const d = r.pick([-3, -2, 2, 3, 4, 5]);
      const n = r.int(8, 20);
      return {
        prompt: `W ciągu arytmetycznym a${sub(1)} = ${num(a1)}, a różnica r = ${num(d)}. Oblicz a${sub(n)}.`,
        kind: "numeric",
        answer: num(a1 + (n - 1) * d),
        hints: ["Każdy kolejny wyraz jest o r większy od poprzedniego.", "aₙ = a₁ + (n − 1)r.", `a${sub(n)} = ${num(a1)} + ${n - 1} · ${d < 0 ? `(${num(d)})` : num(d)}.`],
        solution: [`a${sub(n)} = ${num(a1)} + (${n} − 1) · ${d < 0 ? `(${num(d)})` : num(d)}.`, `= ${num(a1)} ${signed((n - 1) * d)} = ${num(a1 + (n - 1) * d)}.`],
        mistakes: [`Mnożenie przez n zamiast n − 1 — do a${sub(n)} jest ${n - 1} kroków od a₁, nie ${n}.`],
        nextTime: "W ciągu arytmetycznym aₙ = a₁ + (n − 1)r. Od a₁ do aₙ jest n − 1 kroków, nie n.",
        ai: `Od pierwszego wyrazu do ${n}. robisz ${n - 1} kroków, a każdy krok to ${num(d)}. Pomyśl o płotach i słupkach: ${n} słupków, ale ${n - 1} przęseł.`,
      };
    },
  },
  {
    id: "m-arith-r",
    subject: "math",
    topic: "Ciąg arytmetyczny",
    concept: "Różnica ciągu",
    difficulty: "easy",
    exams: ["mp", "mr"],
    points: 1,
    formulas: ["arith"],
    variable: true,
    make: (r) => {
      const a3 = r.int(-5, 10);
      const d = r.pick([-4, -3, -2, -1, 1, 2, 3, 4, 5]);
      return {
        prompt: `W ciągu arytmetycznym a${sub(3)} = ${num(a3)} i a${sub(7)} = ${num(a3 + 4 * d)}. Oblicz różnicę ciągu.`,
        kind: "numeric",
        answer: num(d),
        hints: ["Między a₃ a a₇ jest kilka takich samych kroków r.", "a₇ = a₃ + 4r.", `4r = ${num(a3 + 4 * d)} − (${num(a3)}).`],
        solution: [`a₇ − a₃ = 4r = ${num(4 * d)}.`, `r = ${num(d)}.`],
        mistakes: ["Dzielenie przez 7 − 3 + 1 = 5 zamiast przez 4.", "Liczenie a₁ bez potrzeby."],
        nextTime: "Różnica dwóch wyrazów dzielona przez liczbę kroków między nimi to r: r = (aₖ − aₘ)/(k − m).",
        ai: "Od trzeciego do siódmego wyrazu robisz cztery kroki. Cała różnica między nimi rozkłada się po równo na te cztery kroki.",
      };
    },
  },
  {
    id: "m-arith-sum",
    subject: "math",
    topic: "Ciąg arytmetyczny",
    concept: "Suma początkowych wyrazów",
    difficulty: "medium",
    exams: ["mp", "mr"],
    points: 2,
    formulas: ["arith"],
    variable: true,
    make: (r) => {
      const a1 = r.int(1, 6);
      const d = r.int(1, 4);
      const n = r.pick([10, 12, 15, 20]);
      const an = a1 + (n - 1) * d;
      return {
        prompt: `Ciąg arytmetyczny ma pierwszy wyraz a${sub(1)} = ${a1} i różnicę r = ${d}. Oblicz sumę ${n} początkowych wyrazów.`,
        kind: "numeric",
        answer: num((n * (a1 + an)) / 2),
        hints: ["Suma ciągu arytmetycznego to średnia pierwszego i ostatniego wyrazu razy liczba wyrazów.", `Najpierw policz a${sub(n)} = ${a1} + ${n - 1} · ${d}.`, `Sₙ = (a₁ + aₙ) / 2 · n, gdzie a${sub(n)} = ${an}.`],
        solution: [`a${sub(n)} = ${a1} + ${n - 1} · ${d} = ${an}.`, `S${sub(n)} = (${a1} + ${an}) / 2 · ${n} = ${num((n * (a1 + an)) / 2)}.`],
        mistakes: ["Użycie wzoru na n-ty wyraz zamiast na sumę.", `Pomnożenie przez ${n - 1} zamiast ${n}.`],
        nextTime: "Przy sumie ciągu najpierw policz aₙ, potem wstaw do Sₙ = (a₁ + aₙ)/2 · n.",
        ai: `Dodawaj wyrazy parami od końców: pierwszy z ostatnim, drugi z przedostatnim… Każda para daje ${a1 + an}, a par jest ${num(n / 2)}. Tak liczył podobno mały Gauss.`,
      };
    },
  },
  {
    id: "m-geo-n",
    subject: "math",
    topic: "Ciąg geometryczny",
    concept: "Wzór na n-ty wyraz",
    difficulty: "medium",
    exams: ["mp", "mr"],
    points: 1,
    formulas: ["geo"],
    variable: true,
    make: (r) => {
      const a1 = r.pick([1, 2, 3, -2]);
      const q = r.pick([2, 3, -2]);
      const n = r.int(4, 6);
      return {
        prompt: `W ciągu geometrycznym a${sub(1)} = ${num(a1)}, a iloraz q = ${num(q)}. Oblicz a${sub(n)}.`,
        kind: "numeric",
        answer: num(a1 * q ** (n - 1)),
        hints: ["Każdy kolejny wyraz powstaje przez pomnożenie poprzedniego przez q.", "aₙ = a₁ · qⁿ⁻¹.", `a${sub(n)} = ${num(a1)} · (${num(q)})${sup(n - 1)}.`],
        solution: [`(${num(q)})${sup(n - 1)} = ${num(q ** (n - 1))}.`, `a${sub(n)} = ${num(a1)} · ${num(q ** (n - 1))} = ${num(a1 * q ** (n - 1))}.`],
        mistakes: ["Podnoszenie do potęgi n zamiast n − 1.", "Zgubienie znaku przy ujemnym ilorazie."],
        nextTime: "W ciągu geometrycznym aₙ = a₁ · qⁿ⁻¹. Przy ujemnym q policz najpierw znak potęgi.",
        ai: `Wypisz wyrazy po kolei, mnożąc za każdym razem przez ${num(q)}: ${Array.from({ length: n }, (_, index) => num(a1 * q ** index)).join(", ")}. Ostatni z nich to a${sub(n)}.`,
      };
    },
  },
  {
    id: "m-geo-q",
    subject: "math",
    topic: "Ciąg geometryczny",
    concept: "Iloraz ciągu",
    difficulty: "easy",
    exams: ["mp", "mr"],
    points: 1,
    formulas: ["geo"],
    variable: true,
    make: (r) => {
      const x = r.pick([2, 3, 4, 5]);
      const q = r.pick([2, 3, -2, -3]);
      return {
        prompt: `Liczby ${num(x)}, ${num(x * q)}, ${num(x * q * q)} w podanej kolejności tworzą ciąg geometryczny. Oblicz jego iloraz.`,
        kind: "numeric",
        answer: num(q),
        hints: ["Iloraz to liczba, przez którą mnożysz wyraz, żeby dostać następny.", "q = a₂ / a₁.", `q = ${num(x * q)} / ${num(x)}.`],
        solution: [`q = ${num(x * q)} / ${num(x)} = ${num(q)}.`, `Sprawdzenie: ${num(x * q)} · ${num(q)} = ${num(x * q * q)}.`],
        mistakes: ["Odejmowanie wyrazów — to różnica ciągu arytmetycznego, nie iloraz."],
        nextTime: "Iloraz ciągu to q = aₙ₊₁ / aₙ: dziel wyraz przez poprzedni, nie odejmuj.",
        ai: "W ciągu geometrycznym kolejne wyrazy łączy mnożenie, nie dodawanie. Iloraz sprawdzisz zawsze dwa razy: drugi wyraz przez pierwszy i trzeci przez drugi muszą dać to samo.",
      };
    },
  },

  /* ── Trygonometria ──────────────────────────────────────────────────── */
  {
    id: "m-trig-values",
    subject: "math",
    topic: "Funkcje kąta ostrego",
    concept: "Wartości dla 30°, 45° i 60°",
    difficulty: "easy",
    exams: ["mp", "mr"],
    points: 1,
    formulas: ["trig_values"],
    variable: true,
    make: (r) => {
      const item = r.pick([
        { expr: "sin 30° + cos 60°", answer: "1", wrong: ["1/2", "√3", "√3/2"], steps: ["sin 30° = 1/2, cos 60° = 1/2.", "1/2 + 1/2 = 1."] },
        { expr: "tg 45° · cos 60°", answer: "1/2", wrong: ["1", "√2/2", "√3/2"], steps: ["tg 45° = 1, cos 60° = 1/2.", "1 · 1/2 = 1/2."] },
        { expr: "sin 60° · tg 30°", answer: "1/2", wrong: ["√3/2", "1", "3/2"], steps: ["sin 60° = √3/2, tg 30° = √3/3.", "√3/2 · √3/3 = 3/6 = 1/2."] },
        { expr: "cos 45° · sin 45°", answer: "1/2", wrong: ["1", "√2", "√2/2"], steps: ["cos 45° = sin 45° = √2/2.", "√2/2 · √2/2 = 2/4 = 1/2."] },
      ] as const);
      const layout = choices(r, item.answer, [...item.wrong]);
      return {
        prompt: `Wartość wyrażenia ${item.expr} jest równa`,
        kind: "choice",
        ...layout,
        hints: ["Wartości funkcji dla 30°, 45° i 60° są w tablicach — warto znać je na pamięć.", "sin 30° = cos 60° = 1/2, sin 45° = cos 45° = √2/2, tg 45° = 1.", "Podstaw wartości i wykonaj działanie."],
        solution: [...item.steps],
        mistakes: ["Pomylenie sin 30° z sin 60°.", "Mnożenie pierwiastków bez skrócenia: √3 · √3 = 3."],
        nextTime: "Zapisz tabelkę dla 30°, 45° i 60° z karty wzorów, zanim zaczniesz liczyć: sin 30° = 1/2, sin 60° = √3/2.",
        ai: "Narysuj kwadrat z przekątną (kąty 45°) i trójkąt równoboczny przecięty wysokością (kąty 30° i 60°). Z tych dwóch rysunków odczytasz każdą wartość, jeśli kiedyś wypadnie Ci z pamięci.",
      };
    },
  },
  {
    id: "m-trig-triangle",
    subject: "math",
    topic: "Funkcje kąta ostrego",
    concept: "Sinus, cosinus i tangens",
    difficulty: "medium",
    exams: ["mp", "mr"],
    points: 1,
    formulas: ["trig"],
    variable: true,
    make: (r) => {
      const [a, b, c] = r.pick([
        [3, 4, 5],
        [5, 12, 13],
        [8, 15, 17],
        [7, 24, 25],
      ] as const);
      const layout = choices(r, `${a}/${c}`, [`${b}/${c}`, `${a}/${b}`, `${b}/${a}`]);
      return {
        prompt: `Przyprostokątne trójkąta prostokątnego mają długości ${a} i ${b}, a przeciwprostokątna ${c}. Kąt α leży naprzeciw boku długości ${a}. Wtedy sin α jest równy`,
        kind: "choice",
        ...layout,
        hints: ["Sinus kąta ostrego to stosunek przyprostokątnej naprzeciw kąta do przeciwprostokątnej.", `Naprzeciw α leży bok ${a}.`, `sin α = ${a} / ${c}.`],
        solution: [`sin α = przyprostokątna naprzeciw α / przeciwprostokątna = ${a}/${c}.`],
        mistakes: ["Pomylenie sinusa z cosinusem (przyprostokątna przy kącie).", "Iloraz przyprostokątnych — to tangens."],
        nextTime: "Nazwij boki względem kąta: sin to przeciwległa przez przeciwprostokątną, cos to przyległa przez przeciwprostokątną, tg to przeciwległa przez przyległą.",
        ai: "Ustaw się w wierzchołku kąta α i spójrz przed siebie: bok, który widzisz naprzeciwko, idzie do licznika sinusa. Przeciwprostokątna — najdłuższy bok — jest zawsze w mianowniku sinusa i cosinusa.",
      };
    },
  },

  /* ── Geometria płaska i analityczna ─────────────────────────────────── */
  {
    id: "m-pythagoras",
    subject: "math",
    topic: "Twierdzenie Pitagorasa",
    concept: "Przeciwprostokątna i przyprostokątne",
    difficulty: "easy",
    exams: ["e8", "mp"],
    points: 1,
    formulas: ["pythagoras"],
    variable: true,
    make: (r) => {
      const [a, b, c] = r.pick([
        [3, 4, 5],
        [6, 8, 10],
        [5, 12, 13],
        [9, 12, 15],
        [8, 15, 17],
      ] as const);
      return {
        prompt: `Przyprostokątne trójkąta prostokątnego mają długości ${a} cm i ${b} cm. Oblicz długość przeciwprostokątnej.`,
        kind: "numeric",
        answer: String(c),
        unit: "cm",
        hints: ["Suma kwadratów przyprostokątnych równa się kwadratowi przeciwprostokątnej.", `${a}² + ${b}² = c².`, `c² = ${a * a + b * b}. Jaka liczba podniesiona do kwadratu daje ${a * a + b * b}?`],
        solution: [`c² = ${a}² + ${b}² = ${a * a} + ${b * b} = ${c * c}.`, `c = ${c} cm.`],
        mistakes: [`Dodanie długości zamiast kwadratów: ${a} + ${b} = ${a + b}.`, "Zapomnienie o wyciągnięciu pierwiastka na końcu."],
        nextTime: "Twierdzenie Pitagorasa działa na kwadratach: a² + b² = c². Dodaj kwadraty, a na końcu wyciągnij pierwiastek.",
        ai: "Twierdzenie Pitagorasa mówi o polach: kwadraty zbudowane na dwóch krótszych bokach mają razem dokładnie tyle pola, co kwadrat na najdłuższym boku.",
      };
    },
  },
  {
    id: "m-diagonal",
    subject: "math",
    topic: "Twierdzenie Pitagorasa",
    concept: "Przekątne i wysokości",
    difficulty: "medium",
    exams: ["e8", "mp"],
    points: 2,
    formulas: ["pythagoras"],
    variable: true,
    make: (r) => {
      const [a, b, c] = r.pick([
        [6, 8, 10],
        [5, 12, 13],
        [9, 12, 15],
        [12, 16, 20],
      ] as const);
      return {
        prompt: `Prostokąt ma wymiary ${a} cm × ${b} cm. Oblicz długość jego przekątnej.`,
        kind: "numeric",
        answer: String(c),
        unit: "cm",
        hints: ["Przekątna dzieli prostokąt na dwa trójkąty prostokątne.", "Boki prostokąta to przyprostokątne, a przekątna — przeciwprostokątna.", `d² = ${a}² + ${b}².`],
        solution: [`d² = ${a * a} + ${b * b} = ${c * c}.`, `d = ${c} cm.`],
        mistakes: ["Liczenie obwodu lub pola zamiast przekątnej."],
        nextTime: "Przekątna prostokąta to przeciwprostokątna trójkąta z jego bokami: d = √(a² + b²).",
        ai: "Gdy szukasz odcinka w figurze, poszukaj trójkąta prostokątnego, którego ten odcinek jest bokiem. W prostokącie przekątna zawsze go tworzy razem z dwoma bokami.",
      };
    },
  },
  {
    id: "m-triangle-area",
    subject: "math",
    topic: "Pola i obwody figur",
    concept: "Pole trójkąta",
    difficulty: "easy",
    exams: ["e8", "mp"],
    points: 1,
    formulas: ["areas"],
    variable: true,
    make: (r) => {
      const base = 2 * r.int(2, 8);
      const height = r.int(3, 12);
      return {
        prompt: `Trójkąt ma podstawę długości ${base} cm i wysokość opuszczoną na tę podstawę ${height} cm. Oblicz jego pole.`,
        kind: "numeric",
        answer: num((base * height) / 2),
        unit: "cm²",
        hints: ["Pole trójkąta to połowa iloczynu podstawy i wysokości.", "P = a · h / 2.", `P = ${base} · ${height} / 2.`],
        solution: [`P = ${base} · ${height} / 2 = ${(base * height) / 2} cm².`],
        mistakes: ["Pominięcie dzielenia przez 2."],
        nextTime: "Pole trójkąta to połowa iloczynu podstawy i wysokości: P = a · h / 2. Nie zapomnij o dzieleniu przez 2.",
        ai: "Każdy trójkąt to dokładnie połowa prostokąta (albo równoległoboku) o tej samej podstawie i wysokości. Stąd dzielenie przez 2.",
      };
    },
  },
  {
    id: "m-circle",
    subject: "math",
    topic: "Pola i obwody figur",
    concept: "Pole i obwód koła",
    difficulty: "medium",
    exams: ["e8", "mp"],
    points: 1,
    formulas: ["circle"],
    variable: true,
    make: (r) => {
      const radius = r.int(2, 9);
      const layout = choices(r, `${radius * radius}π cm²`, [`${2 * radius}π cm²`, `${radius}π cm²`, `${2 * radius * radius}π cm²`, `${(radius + 1) ** 2}π cm²`, `${radius * radius * 4}π cm²`]);
      return {
        prompt: `Pole koła o promieniu ${radius} cm jest równe`,
        kind: "choice",
        ...layout,
        hints: ["Pole koła zależy od kwadratu promienia.", "P = πr².", `r² = ${radius * radius}.`],
        solution: [`P = π · ${radius}² = ${radius * radius}π cm².`],
        mistakes: ["Pomylenie wzoru na pole (πr²) ze wzorem na obwód (2πr)."],
        nextTime: "Pole koła to πr², obwód to 2πr. Sprawdź, czy masz promień, a nie średnicę.",
        ai: "Wzór na obwód ma r w pierwszej potędze, bo obwód to długość. Pole to powierzchnia — dlatego ma r², tak jak pole kwadratu ma bok do kwadratu.",
      };
    },
  },
  {
    id: "m-inscribed",
    subject: "math",
    topic: "Kąty w okręgu",
    concept: "Kąt środkowy i wpisany",
    difficulty: "medium",
    exams: ["mp", "mr"],
    points: 1,
    variable: true,
    make: (r) => {
      const alpha = r.int(18, 70);
      return {
        prompt: `Kąt środkowy oparty na łuku AB ma miarę ${2 * alpha}°. Jaką miarę ma kąt wpisany oparty na tym samym łuku?`,
        kind: "numeric",
        answer: String(alpha),
        unit: "°",
        hints: ["Kąt wpisany i kąt środkowy oparte na tym samym łuku są ze sobą związane.", "Kąt wpisany jest dwa razy mniejszy od środkowego.", `${2 * alpha}° : 2.`],
        solution: [`α = ${2 * alpha}° : 2 = ${alpha}°.`],
        mistakes: ["Pomnożenie przez 2 zamiast podzielenia."],
        nextTime: "Kąt wpisany jest połową kąta środkowego opartego na tym samym łuku. Od środkowego do wpisanego dzielisz przez 2.",
        ai: "Wierzchołek kąta środkowego jest w środku okręgu, więc „patrzy” na łuk z bliska i widzi go pod większym kątem. Wierzchołek kąta wpisanego leży na okręgu, dalej — i widzi ten sam łuk pod kątem dwa razy mniejszym.",
      };
    },
  },
  {
    id: "m-midpoint",
    subject: "math",
    topic: "Układ współrzędnych",
    concept: "Środek odcinka",
    difficulty: "easy",
    exams: ["e8", "mp"],
    points: 1,
    formulas: ["coords"],
    variable: true,
    make: (r) => {
      const x1 = r.int(-6, 4);
      const y1 = r.int(-5, 5);
      const x2 = x1 + 2 * r.int(1, 4);
      const y2 = y1 + 2 * r.int(-3, 3);
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const layout = choices(r, `(${num(mx)}, ${num(my)})`, [`(${num(x2 - x1)}, ${num(y2 - y1)})`, `(${num(x1 + x2)}, ${num(y1 + y2)})`, `(${num(my)}, ${num(mx)})`, `(${num(mx + 1)}, ${num(my)})`, `(${num(mx)}, ${num(my - 1)})`, `(${num(-mx - 1)}, ${num(my + 2)})`]);
      return {
        prompt: `Środkiem odcinka o końcach A = (${num(x1)}, ${num(y1)}) i B = (${num(x2)}, ${num(y2)}) jest punkt`,
        kind: "choice",
        ...layout,
        hints: ["Środek odcinka ma współrzędne będące średnimi współrzędnych końców.", "S = ((x₁ + x₂)/2, (y₁ + y₂)/2).", `x = (${num(x1)} + ${num(x2)}) / 2.`],
        solution: [`x = (${num(x1)} + ${num(x2)}) / 2 = ${num(mx)}.`, `y = (${num(y1)} + ${num(y2)}) / 2 = ${num(my)}.`],
        mistakes: ["Odejmowanie współrzędnych zamiast dodawania.", "Pominięcie dzielenia przez 2."],
        nextTime: "Środek odcinka to średnia współrzędnych: ((x₁ + x₂)/2, (y₁ + y₂)/2).",
        ai: "Środek odcinka to „średnia” jego końców — osobno w poziomie i osobno w pionie. Tak jak średnia ocen leży pośrodku między najniższą a najwyższą.",
      };
    },
  },
  {
    id: "m-segment",
    subject: "math",
    topic: "Układ współrzędnych",
    concept: "Długość odcinka",
    difficulty: "medium",
    exams: ["e8", "mp"],
    points: 1,
    formulas: ["coords"],
    variable: true,
    make: (r) => {
      const k = r.int(1, 3);
      const x1 = r.int(-4, 3);
      const y1 = r.int(-4, 3);
      const x2 = x1 + 3 * k;
      const y2 = y1 + 4 * k;
      return {
        prompt: `Oblicz długość odcinka o końcach A = (${num(x1)}, ${num(y1)}) i B = (${num(x2)}, ${num(y2)}).`,
        kind: "numeric",
        answer: String(5 * k),
        hints: ["Długość odcinka liczysz z twierdzenia Pitagorasa.", "|AB| = √((x₂ − x₁)² + (y₂ − y₁)²).", `x₂ − x₁ = ${3 * k}, y₂ − y₁ = ${4 * k}.`],
        solution: [`|AB| = √(${3 * k}² + ${4 * k}²) = √${25 * k * k}.`, `|AB| = ${5 * k}.`],
        mistakes: ["Dodanie różnic bez podnoszenia do kwadratu."],
        nextTime: "Długość odcinka: |AB| = √((x₂ − x₁)² + (y₂ − y₁)²). Podnieś różnice do kwadratu, zanim je dodasz.",
        ai: "Narysuj drogę z A do B „po kratkach”: najpierw w bok, potem w górę. Te dwie drogi to przyprostokątne, a odcinek AB — przeciwprostokątna.",
      };
    },
  },

  /* ── Stereometria ───────────────────────────────────────────────────── */
  {
    id: "m-cuboid",
    subject: "math",
    topic: "Graniastosłupy",
    concept: "Objętość",
    difficulty: "easy",
    exams: ["e8", "mp"],
    points: 1,
    formulas: ["solids"],
    variable: true,
    make: (r) => {
      const a = r.int(2, 9);
      const b = r.int(2, 9);
      const c = r.int(2, 9);
      return {
        prompt: `Prostopadłościan ma krawędzie długości ${a} cm, ${b} cm i ${c} cm. Oblicz jego objętość.`,
        kind: "numeric",
        answer: String(a * b * c),
        unit: "cm³",
        hints: ["Objętość graniastosłupa to pole podstawy razy wysokość.", `Pole podstawy: ${a} · ${b}.`, `V = ${a * b} · ${c}.`],
        solution: [`V = ${a} · ${b} · ${c} = ${a * b * c} cm³.`],
        mistakes: ["Dodawanie krawędzi zamiast mnożenia.", "Liczenie pola powierzchni zamiast objętości."],
        nextTime: "Objętość prostopadłościanu to iloczyn trzech krawędzi: V = a · b · c.",
        ai: `Wyobraź sobie, że układasz pudełko z sześcianików 1 cm: na dnie mieści się ${a} · ${b} = ${a * b} sztuk, a takich warstw jest ${c}.`,
      };
    },
  },
  {
    id: "m-cube-surface",
    subject: "math",
    topic: "Graniastosłupy",
    concept: "Pole powierzchni",
    difficulty: "medium",
    exams: ["e8", "mp"],
    points: 1,
    formulas: ["solids"],
    variable: true,
    make: (r) => {
      const a = r.int(2, 10);
      return {
        prompt: `Oblicz pole powierzchni całkowitej sześcianu o krawędzi ${a} cm.`,
        kind: "numeric",
        answer: String(6 * a * a),
        unit: "cm²",
        hints: ["Sześcian ma 6 jednakowych ścian.", `Każda ściana to kwadrat o boku ${a} cm.`, `P = 6 · ${a}².`],
        solution: [`Pole jednej ściany: ${a}² = ${a * a} cm².`, `P = 6 · ${a * a} = ${6 * a * a} cm².`],
        mistakes: ["Liczenie objętości (a³) zamiast pola.", "Policzenie tylko 4 ścian bocznych."],
        nextTime: "Sześcian ma 6 jednakowych ścian, więc pole powierzchni to 6a². Objętość a³ to inna wielkość.",
        ai: "Rozłóż sześcian na płasko — dostaniesz siatkę z sześciu kwadratów. Pole powierzchni to po prostu pole tej siatki.",
      };
    },
  },

  /* ── Statystyka i prawdopodobieństwo ────────────────────────────────── */
  {
    id: "m-mean",
    subject: "math",
    topic: "Statystyka opisowa",
    concept: "Średnia arytmetyczna",
    difficulty: "easy",
    exams: ["e8", "mp"],
    points: 1,
    formulas: ["stats"],
    variable: true,
    make: (r) => {
      const grades = Array.from({ length: 5 }, () => r.int(2, 6));
      const sum = grades.reduce((total, grade) => total + grade, 0);
      return {
        prompt: `Kuba dostał w tym semestrze z matematyki oceny: ${grades.join(", ")}. Oblicz średnią jego ocen.`,
        kind: "numeric",
        answer: num(sum / 5),
        hints: ["Średnia to suma wszystkich wartości podzielona przez ich liczbę.", `Suma ocen: ${grades.join(" + ")}.`, `${sum} : 5.`],
        solution: [`${grades.join(" + ")} = ${sum}.`, `${sum} : 5 = ${num(sum / 5)}.`],
        mistakes: ["Dzielenie przez złą liczbę ocen.", "Podanie mediany zamiast średniej."],
        nextTime: "Średnia to suma wszystkich wartości podzielona przez ich liczbę. Policz, ile jest danych, zanim podzielisz.",
        ai: "Średnia mówi, jaką ocenę Kuba miałby za każdym razem, gdyby wszystkie były takie same, a suma punktów się nie zmieniła.",
      };
    },
  },
  {
    id: "m-median",
    subject: "math",
    topic: "Statystyka opisowa",
    concept: "Mediana",
    difficulty: "medium",
    exams: ["e8", "mp"],
    points: 1,
    formulas: ["stats"],
    variable: true,
    make: (r) => {
      const values = Array.from({ length: 6 }, () => r.int(1, 20));
      const sorted = [...values].sort((a, b) => a - b);
      return {
        prompt: `Oblicz medianę zestawu danych: ${values.join(", ")}.`,
        kind: "numeric",
        answer: num((sorted[2] + sorted[3]) / 2),
        hints: ["Mediana to wartość środkowa — ale dopiero po uporządkowaniu danych.", `Uporządkowane: ${sorted.join(", ")}.`, "Liczb jest 6, więc w środku są dwie: weź ich średnią."],
        solution: [`Po uporządkowaniu: ${sorted.join(", ")}.`, `Mediana = (${sorted[2]} + ${sorted[3]}) / 2 = ${num((sorted[2] + sorted[3]) / 2)}.`],
        mistakes: ["Szukanie środka bez uporządkowania liczb.", "Wybór jednej z dwóch środkowych zamiast ich średniej."],
        nextTime: "Najpierw uporządkuj dane rosnąco. Przy parzystej liczbie danych mediana to średnia dwóch środkowych.",
        ai: "Mediana dzieli dane na pół: tyle samo wartości jest od niej mniejszych, co większych. Przy parzystej liczbie danych ten „środek” wypada między dwiema liczbami.",
      };
    },
  },
  {
    id: "m-mode",
    subject: "math",
    topic: "Statystyka opisowa",
    concept: "Dominanta",
    difficulty: "easy",
    exams: ["e8", "mp"],
    points: 1,
    formulas: ["stats"],
    variable: true,
    make: (r) => {
      const mode = r.int(2, 9);
      const others = r.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter((value) => value !== mode)).slice(0, 4);
      const data = r.shuffle([mode, mode, mode, others[0], others[0], others[1], others[2], others[3]]);
      const layout = choices(r, String(mode), [String(others[0]), String(Math.max(...data)), String(data.length), String(others[1]), String(others[2]), String(Math.min(...data))]);
      return {
        prompt: `Dominanta zestawu danych ${data.join(", ")} jest równa`,
        kind: "choice",
        ...layout,
        hints: ["Dominanta to wartość, która występuje najczęściej.", "Policz, ile razy pojawia się każda liczba.", `Liczba ${mode} występuje 3 razy.`],
        solution: [`${mode} pojawia się 3 razy, ${others[0]} — 2 razy, pozostałe po razie.`, `Dominanta: ${mode}.`],
        mistakes: ["Pomylenie dominanty z największą wartością.", "Pomylenie dominanty z liczbą danych."],
        nextTime: "Dominanta to wartość, która występuje najczęściej. Policz wystąpienia każdej wartości.",
        ai: "Dominanta to „najpopularniejsza” wartość — jak najczęściej zamawiane danie w stołówce. Nie musi być ani największa, ani środkowa.",
      };
    },
  },
  {
    id: "m-combinatorics",
    subject: "math",
    topic: "Kombinatoryka",
    concept: "Reguła mnożenia",
    difficulty: "medium",
    exams: ["mp", "mr"],
    points: 1,
    variable: true,
    make: (r) => {
      const item = r.pick([
        { prompt: "Ile jest liczb trzycyfrowych, których wszystkie cyfry są nieparzyste?", answer: 125, steps: ["Cyfry nieparzyste: 1, 3, 5, 7, 9 — po 5 możliwości na każdym miejscu.", "5 · 5 · 5 = 125."] },
        { prompt: "Ile jest liczb dwucyfrowych, w których cyfra dziesiątek jest parzysta, a cyfra jedności nieparzysta?", answer: 20, steps: ["Dziesiątki: 2, 4, 6, 8 — 4 możliwości (zero odpada).", "Jedności: 1, 3, 5, 7, 9 — 5 możliwości.", "4 · 5 = 20."] },
        { prompt: "W menu są 3 zupy, 4 drugie dania i 2 desery. Na ile sposobów można wybrać obiad z jednej zupy, jednego drugiego dania i jednego deseru?", answer: 24, steps: ["Wybory są niezależne, więc mnożymy liczby możliwości.", "3 · 4 · 2 = 24."] },
        { prompt: "Ile jest liczb czterocyfrowych o różnych cyfrach, zapisanych tylko cyframi 1, 2, 3, 4?", answer: 24, steps: ["Na pierwszym miejscu 4 możliwości, na drugim 3, na trzecim 2, na czwartym 1.", "4 · 3 · 2 · 1 = 24."] },
      ] as const);
      return {
        prompt: item.prompt,
        kind: "numeric",
        answer: String(item.answer),
        hints: ["Rozbij wybór na kolejne kroki i policz możliwości w każdym z nich.", "Jeśli kroki są niezależne, liczby możliwości się mnoży.", "Uważaj na ograniczenia — np. liczba nie może zaczynać się od zera."],
        solution: [...item.steps],
        mistakes: ["Dodawanie liczb możliwości zamiast mnożenia.", "Zapomnienie, że zero nie może stać na pierwszym miejscu."],
        nextTime: "Rozpisz miejsca po kolei i nad każdym zapisz, ile jest możliwości; potem je pomnóż. Zacznij od miejsca z ograniczeniem.",
        ai: "Wyobraź sobie drzewko: z każdej gałęzi pierwszego wyboru wyrasta tyle samo gałęzi drugiego. Liczba wszystkich końcówek drzewka to iloczyn liczb gałęzi na każdym poziomie.",
      };
    },
  },
  {
    id: "m-urn",
    subject: "math",
    topic: "Prawdopodobieństwo",
    concept: "Prawdopodobieństwo klasyczne",
    difficulty: "easy",
    exams: ["e8", "mp"],
    points: 1,
    formulas: ["prob"],
    variable: true,
    make: (r) => {
      const red = r.int(2, 7);
      const blue = r.int(2, 8);
      return {
        prompt: `W pudełku jest ${red} kul czerwonych i ${blue} kul niebieskich. Losujemy jedną kulę. Oblicz prawdopodobieństwo, że będzie czerwona.`,
        kind: "numeric",
        answer: frac(red, red + blue),
        hints: ["Prawdopodobieństwo to liczba zdarzeń sprzyjających podzielona przez liczbę wszystkich.", `Wszystkich kul jest ${red + blue}.`, `P = ${red} / ${red + blue}.`],
        solution: [`|Ω| = ${red + blue}, |A| = ${red}.`, `P(A) = ${red}/${red + blue}${frac(red, red + blue) !== `${red}/${red + blue}` ? ` = ${frac(red, red + blue)}` : ""}.`],
        mistakes: [`Dzielenie przez liczbę kul niebieskich (${blue}) zamiast przez wszystkie.`],
        nextTime: "Prawdopodobieństwo to wyniki sprzyjające przez wszystkie wyniki. W mianowniku są wszystkie kule.",
        ai: "Prawdopodobieństwo to część całości. Gdyby wszystkie kule ustawić w rzędzie, czerwone zajęłyby właśnie taką część tego rzędu.",
      };
    },
  },
  {
    id: "m-dice",
    subject: "math",
    topic: "Prawdopodobieństwo",
    concept: "Prawdopodobieństwo klasyczne",
    difficulty: "medium",
    exams: ["mp", "mr"],
    points: 2,
    formulas: ["prob"],
    variable: true,
    make: (r) => {
      const sum = r.int(3, 11);
      const count = 6 - Math.abs(sum - 7);
      const pairs = Array.from({ length: 6 }, (_, index) => index + 1)
        .filter((first) => sum - first >= 1 && sum - first <= 6)
        .map((first) => `(${first}, ${sum - first})`);
      return {
        prompt: `Rzucamy dwa razy symetryczną kostką do gry. Oblicz prawdopodobieństwo, że suma wyrzuconych oczek będzie równa ${sum}.`,
        kind: "numeric",
        answer: frac(count, 36),
        hints: ["Wszystkich wyników dwóch rzutów jest 6 · 6.", `Wypisz pary (pierwszy rzut, drugi rzut), które dają sumę ${sum}.`, `Takich par jest ${count}.`],
        solution: [`|Ω| = 36.`, `Pary: ${pairs.join(", ")} — razem ${count}.`, `P = ${count}/36 = ${frac(count, 36)}.`],
        mistakes: ["Liczenie par (1, 2) i (2, 1) jako jednego wyniku.", "Przyjęcie 11 możliwych sum za wszystkie wyniki."],
        nextTime: "Przy dwóch kostkach wszystkich wyników jest 6 · 6 = 36. Wypisz pary uporządkowane: (1, 2) i (2, 1) to dwa różne wyniki.",
        ai: "Narysuj tabelkę 6 × 6: wiersze to pierwszy rzut, kolumny drugi. Każda kratka to jeden wynik, a kratki z tą samą sumą układają się w ukośną linię — wystarczy je policzyć.",
      };
    },
  },
  {
    id: "m-complement",
    subject: "math",
    topic: "Prawdopodobieństwo",
    concept: "Zdarzenie przeciwne",
    difficulty: "medium",
    exams: ["mp", "mr"],
    points: 1,
    formulas: ["prob"],
    variable: true,
    make: (r) => {
      const n = r.int(2, 4);
      const all = 2 ** n;
      return {
        prompt: `Rzucamy ${n} razy symetryczną monetą. Oblicz prawdopodobieństwo, że wypadnie co najmniej jeden orzeł.`,
        kind: "numeric",
        answer: frac(all - 1, all),
        hints: ["„Co najmniej jeden” łatwiej policzyć przez zdarzenie przeciwne.", "Zdarzenie przeciwne: same reszki.", `Same reszki to 1 wynik na ${all}.`],
        solution: [`|Ω| = 2${sup(n)} = ${all}.`, `P(same reszki) = 1/${all}.`, `P(co najmniej jeden orzeł) = 1 − 1/${all} = ${frac(all - 1, all)}.`],
        mistakes: ["Liczenie tylko wyników z dokładnie jednym orłem."],
        nextTime: "Przy „co najmniej jeden” policz zdarzenie przeciwne i odejmij od 1: P(A) = 1 − P(A′).",
        ai: "Zamiast wypisywać wszystkie sposoby, w jakie może wypaść orzeł, policz ten jeden wynik, w którym go nie ma — i odejmij go od całości.",
      };
    },
  },

  /* ── Rozszerzenie: pochodna ─────────────────────────────────────────── */
  {
    id: "m-derivative",
    subject: "math",
    topic: "Pochodna funkcji",
    concept: "Pochodna wielomianu",
    difficulty: "advanced",
    exams: ["mr"],
    points: 2,
    formulas: ["derivative"],
    variable: true,
    make: (r) => {
      const a = r.int(1, 3);
      const b = r.int(-3, 3);
      const c = r.int(-5, 5);
      const k = r.pick([-2, -1, 1, 2]);
      const value = 3 * a * k * k + 2 * b * k + c;
      const poly = `${coef(a)}x³${b ? ` ${b < 0 ? "−" : "+"} ${Math.abs(b) === 1 ? "" : Math.abs(b)}x²` : ""}${c ? ` ${c < 0 ? "−" : "+"} ${Math.abs(c) === 1 ? "" : Math.abs(c)}x` : ""}`;
      return {
        prompt: `Dana jest funkcja f(x) = ${poly}. Oblicz f′(${num(k)}).`,
        kind: "numeric",
        answer: num(value),
        hints: ["Pochodną wielomianu liczysz wyraz po wyrazie.", "(xⁿ)′ = n · xⁿ⁻¹.", `f′(x) = ${3 * a}x² ${signed(2 * b)}x ${signed(c)}. Wstaw x = ${num(k)}.`],
        solution: [`f′(x) = ${3 * a}x² ${signed(2 * b)}x ${signed(c)}.`, `f′(${num(k)}) = ${3 * a} · ${k * k} ${signed(2 * b * k)} ${signed(c)} = ${num(value)}.`],
        mistakes: ["Obniżenie potęgi bez pomnożenia przez wykładnik.", "Obliczenie f(k) zamiast f′(k)."],
        nextTime: "Pochodna xⁿ to n · xⁿ⁻¹: pomnóż przez wykładnik, potem obniż go o 1. Na końcu wstaw liczbę do f′, nie do f.",
        ai: "Pochodna mówi, jak szybko funkcja rośnie w danym punkcie — jak prędkościomierz dla wykresu. Wzór (xⁿ)′ = nxⁿ⁻¹ stosujesz po kolei do każdego wyrazu.",
      };
    },
  },
  {
    id: "m-tangent",
    subject: "math",
    topic: "Pochodna funkcji",
    concept: "Styczna do wykresu",
    difficulty: "advanced",
    exams: ["mr"],
    points: 2,
    formulas: ["derivative"],
    variable: true,
    make: (r) => {
      const b = r.int(-4, 4);
      const c = r.int(-3, 3);
      const x0 = r.int(-2, 3);
      const fn = (x: number) => x * x + b * x + c;
      return {
        prompt: `Oblicz współczynnik kierunkowy stycznej do wykresu funkcji f(x) = ${quad(1, b, c)} w punkcie o odciętej x₀ = ${num(x0)}.`,
        kind: "numeric",
        answer: num(2 * x0 + b),
        graph: frame(fn, [x0 - 3, x0 + 3], `f(x) = ${quad(1, b, c)}`, [{ x: x0, y: fn(x0), label: "punkt styczności" }]),
        hints: ["Współczynnik kierunkowy stycznej to wartość pochodnej w punkcie styczności.", `f′(x) = 2x ${signed(b)}.`, `Wstaw x₀ = ${num(x0)}.`],
        solution: [`f′(x) = 2x ${signed(b)}.`, `a = f′(${num(x0)}) = ${num(2 * x0 + b)}.`],
        mistakes: ["Podanie wartości funkcji f(x₀) zamiast pochodnej."],
        nextTime: "Współczynnik kierunkowy stycznej w x₀ to f′(x₀). Policz pochodną i wstaw x₀.",
        ai: "Styczna to prosta, która w danym punkcie „idzie tak samo jak wykres”. Jej nachylenie to właśnie pochodna w tym punkcie.",
      };
    },
  },
];
