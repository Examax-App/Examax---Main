"use client";

import { useEffect, useMemo, useRef } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { ArrowUpRight } from "lucide-react";
import type { FormulaId } from "@/lib/dashboard/bank/types";
import { useReducedMotion } from "@/lib/hooks";
import { cn } from "@/lib/cn";

/*
 * CKE's "Wybrane wzory matematyczne na egzamin maturalny z matematyki"
 * (Formuła 2023): its seventeen numbered sections in the published order and
 * wording, attributed to CKE and carrying no Examax mark. The figures and the
 * longer prose of the original are summarised; the source line links to
 * CKE's own PDF.
 *
 * Every formula is KaTeX, as the CKE tasks are (lib/cke/markdown.tsx): one
 * maths face with real fractions, roots and subscripts, at the text's size.
 * Prose is the page's sans, its variables KaTeX too.
 *
 * Two layouts of the same sheet:
 *   panel   (a practice's "Wzory" side sheet) a sticky row of section chips
 *           in booklet order; the sections the open task needs come first,
 *           each marked "Do tego pytania", then the rest in booklet order.
 *           Tokens only, so it follows the theme.
 *   paper   (a simulation, beside the exam paper) the booklet as printed:
 *           white pages with the running header, the maths rule and
 *           "Strona X z Y", white in both themes.
 */

export const CKE_FORMULAS_URL = "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Informatory/wybrane_wzory_matematyczne_EM2023.pdf";

/** The printed sheet's ink: the maths blue the exam sheets use for their rule. */
const INK = "#2563eb";

/* ── Typesetting ─────────────────────────────────────────────────────────── */

const CACHE = new Map<string, string>();

/** A formula as KaTeX's HTML (with its MathML copy for screen readers), made once per formula. */
function tex(source: string) {
  let html = CACHE.get(source);
  if (html === undefined) {
    html = katex.renderToString(source, { output: "htmlAndMathml", throwOnError: false, strict: "ignore" });
    CACHE.set(source, html);
  }
  return html;
}

/** Words inside a formula (\text{dla …}) in the page's sans, at the text's size; the formula itself at 15px. */
const MATH = "[&_.katex]:text-[15px] [&_.katex_.text]:font-sans [&_.katex_.text]:text-[0.93em]";

function Formula({ source }: { source: string }) {
  return <span className={cn("inline-block max-w-full overflow-x-auto overflow-y-hidden py-0.5 align-middle", MATH)} dangerouslySetInnerHTML={{ __html: tex(source) }} />;
}

/** Prose with its maths between $…$ set by KaTeX at the prose's size. Text always goes through React. */
function Prose({ text }: { text: string }) {
  return (
    <>
      {text.split(/\$([^$]+)\$/).map((part, index) =>
        index % 2 === 1 ? <span key={index} className="[&_.katex]:text-[1.05em]" dangerouslySetInnerHTML={{ __html: tex(part) }} /> : part,
      )}
    </>
  );
}

/* ── The sheet ───────────────────────────────────────────────────────────── */

const T = String.raw;

/** One point of a section: a line of prose, then its formulas, a line each (a line's pieces wrap side by side where there is room), and a note. */
type Block = { lead?: string; rows?: string[][]; note?: string; figure?: "triangle" };
type Section = { number: number; title: string; blocks: Block[] };

/** The right triangle the sheet defines the trigonometric functions on. */
function RightTriangle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 130" className={cn("h-[96px] w-auto", className)} aria-hidden>
      <path d="M20 110 H190 V20 Z" fill="none" stroke="currentColor" strokeWidth={1.2} />
      <path d="M178 110 V98 H190" fill="none" stroke="currentColor" strokeWidth={1} />
      <path d="M52 110 A32 32 0 0 0 49 96" fill="none" stroke="currentColor" strokeWidth={1} />
      <g fontFamily="KaTeX_Math, serif" fontStyle="italic" fontSize={14} fill="currentColor">
        <text x={8} y={124}>A</text>
        <text x={194} y={124}>C</text>
        <text x={194} y={16}>B</text>
        <text x={100} y={124}>b</text>
        <text x={196} y={70}>a</text>
        <text x={96} y={58}>c</text>
        <text x={56} y={104} fontSize={12}>α</text>
      </g>
    </svg>
  );
}

const SECTIONS: Section[] = [
  {
    number: 1,
    title: "Wartość bezwzględna liczby",
    blocks: [
      { lead: "Wartość bezwzględną liczby rzeczywistej $x$ definiujemy wzorem:", rows: [[T`|x| = x \quad \text{dla } x \ge 0`, T`|x| = -x \quad \text{dla } x < 0`]], note: "Liczba $|x|$ jest to odległość na osi liczbowej punktu o współrzędnej $x$ od punktu o współrzędnej $0$." },
      { lead: "Dla dowolnej liczby $x$ mamy:", rows: [[T`|x| \ge 0`, T`|-x| = |x|`], [T`|x| = 0 \text{ wtedy i tylko wtedy, gdy } x = 0`]] },
      { lead: "Dla dowolnych liczb rzeczywistych $x, y$ mamy:", rows: [[T`|x + y| \le |x| + |y|`, T`|x - y| \le |x| + |y|`, T`|x \cdot y| = |x| \cdot |y|`], [T`\dfrac{|x|}{|y|} = \left|\dfrac{x}{y}\right| \quad \text{dla } y \ne 0`]] },
      { lead: "Dla dowolnych liczb rzeczywistych $a$ oraz $r \\ge 0$ mamy:", rows: [[T`|x - a| \le r \text{ wtedy i tylko wtedy, gdy } a - r \le x \le a + r`], [T`|x - a| \ge r \text{ wtedy i tylko wtedy, gdy } x \le a - r \text{ lub } x \ge a + r`]] },
    ],
  },
  {
    number: 2,
    title: "Potęgi i pierwiastki",
    blocks: [
      { lead: "Niech $n$ będzie liczbą całkowitą dodatnią. Dla dowolnej liczby rzeczywistej $a$ definiujemy jej $n$-tą potęgę:", rows: [[T`a^n = \underbrace{a \cdot a \cdot \ldots \cdot a}_{n \text{ razy}}`]] },
      { lead: "Pierwiastkiem arytmetycznym $\\sqrt[n]{a}$ stopnia $n$ z liczby $a \\ge 0$ nazywamy liczbę $b \\ge 0$ taką, że $b^n = a$. W szczególności, dla każdej liczby rzeczywistej $a$:", rows: [[T`\sqrt{a^2} = |a|`]], note: "Jeżeli $a < 0$ oraz liczba $n$ jest nieparzysta, to $\\sqrt[n]{a}$ oznacza liczbę $b < 0$ taką, że $b^n = a$. W zbiorze liczb rzeczywistych pierwiastki stopni parzystych z liczb ujemnych nie istnieją." },
      { lead: "Niech $m, n$ będą liczbami całkowitymi dodatnimi. Definiujemy:", rows: [[T`a^{-n} = \dfrac{1}{a^n} \text{ oraz } a^0 = 1 \quad \text{dla } a \ne 0`], [T`a^{\frac{m}{n}} = \sqrt[n]{a^m} \quad \text{dla } a \ge 0`], [T`a^{-\frac{m}{n}} = \dfrac{1}{\sqrt[n]{a^m}} \quad \text{dla } a > 0`]] },
      { lead: "Niech $r, s$ będą dowolnymi liczbami rzeczywistymi. Jeśli $a > 0$ i $b > 0$, to:", rows: [[T`a^r \cdot a^s = a^{r+s}`, T`\left(a^r\right)^s = a^{r \cdot s}`, T`\dfrac{a^r}{a^s} = a^{r-s}`], [T`(a \cdot b)^r = a^r \cdot b^r`, T`\left(\dfrac{a}{b}\right)^r = \dfrac{a^r}{b^r}`]], note: "Jeżeli wykładniki $r, s$ są liczbami całkowitymi, to powyższe wzory obowiązują dla wszystkich liczb $a \\ne 0$ i $b \\ne 0$." },
      { lead: "Niech $x, y$ będą dowolnymi liczbami rzeczywistymi.", rows: [[T`\text{jeżeli } a \in (0, 1)\text{, to } a^x < a^y \iff x > y`], [T`\text{jeżeli } a \in (1, +\infty)\text{, to } a^x < a^y \iff x < y`]] },
    ],
  },
  {
    number: 3,
    title: "Logarytmy",
    blocks: [
      { lead: "Niech $a > 0$ i $a \\ne 1$. Logarytmem $\\log_a b$ liczby $b > 0$ przy podstawie $a$ nazywamy wykładnik $c$ potęgi, do której należy podnieść $a$, aby otrzymać $b$:", rows: [[T`\log_a b = c \iff a^c = b`, T`a^{\log_a b} = b`]] },
      { lead: "Dla dowolnych liczb rzeczywistych $x > 0$, $y > 0$ oraz $r$ prawdziwe są równości:", rows: [[T`\log_a (x \cdot y) = \log_a x + \log_a y`, T`\log_a x^r = r \cdot \log_a x`], [T`\log_a \dfrac{x}{y} = \log_a x - \log_a y`]] },
      { lead: "Wzór na zamianę podstawy logarytmu: jeżeli $a > 0$, $a \\ne 1$, $b > 0$, $b \\ne 1$ oraz $c > 0$, to:", rows: [[T`\log_b c = \dfrac{\log_a c}{\log_a b}`, T`\log_a b = \dfrac{1}{\log_b a}`]], note: "Zapisy $\\log x$ oraz $\\lg x$ oznaczają $\\log_{10} x$." },
    ],
  },
  {
    number: 4,
    title: "Silnia. Współczynnik dwumianowy",
    blocks: [
      { lead: "Silnią liczby całkowitej dodatniej $n$ nazywamy iloczyn kolejnych liczb całkowitych od $1$ do $n$ włącznie:", rows: [[T`n! = 1 \cdot 2 \cdot \ldots \cdot n`], [T`0! = 1`, T`(n + 1)! = n! \cdot (n + 1) \quad \text{dla } n \ge 0`]] },
      {
        lead: "Dla liczb całkowitych $n, k$ spełniających warunki $0 \\le k \\le n$ definiujemy współczynnik dwumianowy (symbol Newtona):",
        rows: [[T`\dbinom{n}{k} = \dfrac{n!}{k!\,(n - k)!}`], [T`\dbinom{n}{k} = \dfrac{n(n - 1)(n - 2) \cdot \ldots \cdot (n - k + 1)}{k!}`], [T`\dbinom{n}{0} = 1`, T`\dbinom{n}{1} = n`, T`\dbinom{n}{n - 1} = n`, T`\dbinom{n}{n} = 1`], [T`\dbinom{n}{k} = \dbinom{n}{n - k}`, T`\dbinom{n}{k} + \dbinom{n}{k + 1} = \dbinom{n + 1}{k + 1}`]],
      },
    ],
  },
  {
    number: 5,
    title: "Wzór dwumianowy Newtona",
    blocks: [
      {
        lead: "Dla dowolnej liczby całkowitej dodatniej $n$ oraz dla dowolnych liczb rzeczywistych $a, b$ mamy:",
        rows: [[T`(a + b)^n = \binom{n}{0}a^n + \binom{n}{1}a^{n-1}b + \ldots + \binom{n}{k}a^{n-k}b^k + \ldots + \binom{n}{n}b^n`], [T`(a - b)^n = \binom{n}{0}a^n - \binom{n}{1}a^{n-1}b + \ldots + (-1)^k\binom{n}{k}a^{n-k}b^k + \ldots + (-1)^n\binom{n}{n}b^n`]],
      },
    ],
  },
  {
    number: 6,
    title: "Wzory skróconego mnożenia",
    blocks: [
      { lead: "Dla dowolnych liczb rzeczywistych $a, b$:", rows: [[T`(a + b)^2 = a^2 + 2ab + b^2`, T`(a - b)^2 = a^2 - 2ab + b^2`], [T`(a + b)^3 = a^3 + 3a^2b + 3ab^2 + b^3`, T`(a - b)^3 = a^3 - 3a^2b + 3ab^2 - b^3`]] },
      { lead: "Dla dowolnej liczby całkowitej dodatniej $n$ oraz dowolnych liczb rzeczywistych $a, b$ mamy:", rows: [[T`a^n - b^n = (a - b)\left(a^{n-1} + a^{n-2}b + \ldots + a^{n-k}b^{k-1} + \ldots + ab^{n-2} + b^{n-1}\right)`]] },
      { lead: "W szczególności:", rows: [[T`a^2 - b^2 = (a - b)(a + b)`, T`a^2 - 1 = (a - 1)(a + 1)`], [T`a^3 - b^3 = (a - b)(a^2 + ab + b^2)`, T`a^3 - 1 = (a - 1)(a^2 + a + 1)`], [T`a^3 + b^3 = (a + b)(a^2 - ab + b^2)`, T`a^3 + 1 = (a + 1)(a^2 - a + 1)`], [T`a^n - 1 = (a - 1)\left(a^{n-1} + a^{n-2} + \ldots + a + 1\right)`]] },
    ],
  },
  {
    number: 7,
    title: "Funkcja kwadratowa",
    blocks: [
      { lead: "Wyróżnikiem $\\Delta$ trójmianu kwadratowego $ax^2 + bx + c$ $(a \\ne 0)$ nazywamy liczbę:", rows: [[T`\Delta = b^2 - 4ac`]] },
      { lead: "Postać ogólna funkcji kwadratowej:", rows: [[T`f(x) = ax^2 + bx + c, \quad a \ne 0,\ b, c \in \mathbb{R},\ x \in \mathbb{R}`]] },
      { lead: "Wykresem funkcji kwadratowej jest parabola o wierzchołku w punkcie $W = (p, q)$, gdzie:", rows: [[T`p = \dfrac{-b}{2a}`, T`q = \dfrac{-\Delta}{4a}`]], note: "Gdy $a < 0$, to ramiona paraboli skierowane są ku dołowi. Gdy $a > 0$, to ramiona paraboli skierowane są ku górze." },
      { lead: "Liczba miejsc zerowych funkcji kwadratowej zależy od wyróżnika $\\Delta$:", rows: [[T`\text{jeżeli } \Delta > 0\text{:} \quad x_1 = \dfrac{-b - \sqrt{\Delta}}{2a}, \quad x_2 = \dfrac{-b + \sqrt{\Delta}}{2a}`], [T`\text{jeżeli } \Delta = 0\text{:} \quad x_1 = x_2 = \dfrac{-b}{2a}`]], note: "Jeżeli $\\Delta < 0$, to funkcja kwadratowa nie ma miejsc zerowych." },
      { lead: "Postać kanoniczna funkcji kwadratowej:", rows: [[T`f(x) = a(x - p)^2 + q`]] },
      { lead: "Jeżeli $\\Delta \\ge 0$, to funkcję kwadratową można przedstawić w postaci iloczynowej:", rows: [[T`f(x) = a(x - x_1)(x - x_2)`]] },
      { lead: "Wzory Viète'a. Jeżeli $\\Delta \\ge 0$, to:", rows: [[T`x_1 + x_2 = \dfrac{-b}{a}`, T`x_1 \cdot x_2 = \dfrac{c}{a}`]] },
    ],
  },
  {
    number: 8,
    title: "Ciągi",
    blocks: [
      { lead: "Wzór na $n$-ty wyraz ciągu arytmetycznego $(a_n)$ o pierwszym wyrazie $a_1$ i różnicy $r$:", rows: [[T`a_n = a_1 + (n - 1)r`]] },
      { lead: "Wzory na sumę $S_n$ początkowych $n$ wyrazów ciągu arytmetycznego:", rows: [[T`S_n = \dfrac{a_1 + a_n}{2} \cdot n`, T`S_n = \dfrac{2a_1 + (n - 1)r}{2} \cdot n`], [T`a_n = \dfrac{a_{n-1} + a_{n+1}}{2} \quad \text{dla } n \ge 2`]] },
      { lead: "Wzór na $n$-ty wyraz ciągu geometrycznego $(a_n)$ o pierwszym wyrazie $a_1$ i ilorazie $q$:", rows: [[T`a_n = a_1 \cdot q^{n-1} \quad \text{dla } n \ge 2`]] },
      { lead: "Wzory na sumę $S_n$ początkowych $n$ wyrazów ciągu geometrycznego:", rows: [[T`S_n = a_1 \cdot \dfrac{1 - q^n}{1 - q} \quad \text{dla } q \ne 1`, T`S_n = n \cdot a_1 \quad \text{dla } q = 1`], [T`(a_n)^2 = a_{n-1} \cdot a_{n+1} \quad \text{dla } n \ge 2`]] },
      { lead: "Suma wyrazów nieskończonego ciągu geometrycznego. Jeżeli $|q| < 1$, to ciąg sum częściowych ma granicę:", rows: [[T`S = \lim_{n \to \infty} S_n = \dfrac{a_1}{1 - q}`]] },
      { lead: "Twierdzenia o granicach: granica sumy, różnicy, iloczynu i ilorazu ciągów zbieżnych; twierdzenie o trzech ciągach.", rows: [[T`\lim (a_n \pm b_n) = a \pm b`, T`\lim (a_n \cdot b_n) = a \cdot b`]] },
      { lead: "Procent składany. Kapitał $K_0$ złożony na $n$ lat na $p\\%$ w skali rocznej, z kapitalizacją po każdym roku:", rows: [[T`K_n = K_0 \cdot \left(1 + \dfrac{p}{100}\right)^n`]] },
      { lead: "Wybrane granice:", rows: [[T`\lim_{n \to \infty} \left(1 + \dfrac{1}{n}\right)^n = e`, T`\lim_{n \to \infty} \sqrt[n]{n} = 1`, T`\lim_{n \to \infty} \sqrt[n]{a} = 1 \quad \text{dla } a > 0`], [T`\lim_{n \to \infty} q^n = 0 \quad \text{dla } q \in (-1, 1)`, T`\lim_{n \to \infty} \dfrac{1}{n^k} = 0 \text{ oraz } \lim_{n \to \infty} n^k = +\infty \quad \text{dla } k > 0`]] },
    ],
  },
  {
    number: 9,
    title: "Trygonometria",
    blocks: [
      { lead: "Definicje funkcji trygonometrycznych kąta ostrego w trójkącie prostokątnym:", figure: "triangle", rows: [[T`\sin\alpha = \dfrac{a}{c}`, T`\cos\alpha = \dfrac{b}{c}`, T`\operatorname{tg}\alpha = \dfrac{a}{b}`]] },
      { lead: "Definicje funkcji trygonometrycznych dowolnego kąta ($M = (x, y)$ na ramieniu kąta, $r = |OM|$):", rows: [[T`\sin\alpha = \dfrac{y}{r}`, T`\cos\alpha = \dfrac{x}{r}`, T`\operatorname{tg}\alpha = \dfrac{y}{x}, \text{ o ile } x \ne 0`], [T`r = \sqrt{x^2 + y^2} > 0`]] },
      { lead: "Związki między funkcjami trygonometrycznymi tego samego kąta:", rows: [[T`\sin^2\alpha + \cos^2\alpha = 1`], [T`\operatorname{tg}\alpha = \dfrac{\sin\alpha}{\cos\alpha} \quad \text{dla } \alpha \ne \dfrac{\pi}{2} + k\pi,\ k \in \mathbb{Z}`]] },
      {
        lead: "Wartości funkcji trygonometrycznych dla wybranych kątów:",
        rows: [[T`\def\arraystretch{1.7}\begin{array}{c|ccccc} \alpha & 0^\circ & 30^\circ & 45^\circ & 60^\circ & 90^\circ \\ \hline \sin\alpha & 0 & \frac{1}{2} & \frac{\sqrt{2}}{2} & \frac{\sqrt{3}}{2} & 1 \\ \cos\alpha & 1 & \frac{\sqrt{3}}{2} & \frac{\sqrt{2}}{2} & \frac{1}{2} & 0 \\ \operatorname{tg}\alpha & 0 & \frac{\sqrt{3}}{3} & 1 & \sqrt{3} & \text{—} \end{array}`]],
      },
      { lead: "Funkcje trygonometryczne sumy i różnicy kątów:", rows: [[T`\sin(\alpha \pm \beta) = \sin\alpha\cos\beta \pm \cos\alpha\sin\beta`], [T`\cos(\alpha \pm \beta) = \cos\alpha\cos\beta \mp \sin\alpha\sin\beta`], [T`\operatorname{tg}(\alpha \pm \beta) = \dfrac{\operatorname{tg}\alpha \pm \operatorname{tg}\beta}{1 \mp \operatorname{tg}\alpha \cdot \operatorname{tg}\beta}`]] },
      { lead: "Funkcje trygonometryczne podwojonego kąta:", rows: [[T`\sin 2\alpha = 2\sin\alpha\cos\alpha`], [T`\cos 2\alpha = \cos^2\alpha - \sin^2\alpha = 2\cos^2\alpha - 1 = 1 - 2\sin^2\alpha`], [T`\operatorname{tg} 2\alpha = \dfrac{2\operatorname{tg}\alpha}{1 - \operatorname{tg}^2\alpha}, \text{ o ile } \operatorname{tg}\alpha \text{ istnieje i } \operatorname{tg}\alpha \ne \pm 1`]] },
      { lead: "Wybrane wzory redukcyjne:", rows: [[T`\sin(90^\circ - \alpha) = \cos\alpha`, T`\cos(90^\circ - \alpha) = \sin\alpha`], [T`\sin(180^\circ - \alpha) = \sin\alpha`, T`\cos(180^\circ - \alpha) = -\cos\alpha`, T`\operatorname{tg}(180^\circ - \alpha) = -\operatorname{tg}\alpha`], [T`\sin(180^\circ + \alpha) = -\sin\alpha`, T`\cos(180^\circ + \alpha) = -\cos\alpha`, T`\operatorname{tg}(180^\circ + \alpha) = \operatorname{tg}\alpha`]] },
      { lead: "Sumy i różnice funkcji trygonometrycznych:", rows: [[T`\sin\alpha + \sin\beta = 2\sin\dfrac{\alpha + \beta}{2}\cos\dfrac{\alpha - \beta}{2}`], [T`\cos\alpha + \cos\beta = 2\cos\dfrac{\alpha + \beta}{2}\cos\dfrac{\alpha - \beta}{2}`]] },
      { lead: "Okresowość funkcji trygonometrycznych ($k \\in \\mathbb{Z}$):", rows: [[T`\sin(\alpha + k \cdot 360^\circ) = \sin\alpha`, T`\cos(\alpha + k \cdot 360^\circ) = \cos\alpha`, T`\operatorname{tg}(\alpha + k \cdot 180^\circ) = \operatorname{tg}\alpha`]] },
    ],
  },
  {
    number: 10,
    title: "Planimetria",
    blocks: [
      { lead: "Oznaczenia w trójkącie $ABC$: $a, b, c$ — długości boków; $\\alpha, \\beta, \\gamma$ — miary kątów; $h_a, h_b, h_c$ — wysokości; $R, r$ — promienie okręgów opisanego i wpisanego; $p$ — połowa obwodu.", rows: [[T`p = \dfrac{a + b + c}{2}`]] },
      { lead: "Twierdzenie Pitagorasa (wraz z twierdzeniem odwrotnym do niego): w trójkącie $ABC$ kąt $\\gamma$ jest prosty wtedy i tylko wtedy, gdy", rows: [[T`a^2 + b^2 = c^2`]] },
      { lead: "Twierdzenie sinusów i twierdzenie cosinusów:", rows: [[T`\dfrac{a}{\sin\alpha} = \dfrac{b}{\sin\beta} = \dfrac{c}{\sin\gamma} = 2R`], [T`a^2 = b^2 + c^2 - 2bc \cdot \cos\alpha`]] },
      { lead: "Wzory na pole trójkąta $ABC$:", rows: [[T`P = \dfrac{1}{2} a \cdot h_a`, T`P = \dfrac{1}{2} ab \cdot \sin\gamma`, T`P = \dfrac{abc}{4R}`, T`P = p \cdot r`], [T`P = \sqrt{p(p - a)(p - b)(p - c)}`, T`P = 2R^2 \cdot \sin\alpha \cdot \sin\beta \cdot \sin\gamma`]] },
      { lead: "Trójkąt prostokątny (przyprostokątne $a, b$, przeciwprostokątna $c$) i trójkąt równoboczny (bok $a$):", rows: [[T`r = \dfrac{a + b - c}{2}`, T`R = \dfrac{1}{2}c`], [T`h = \dfrac{a\sqrt{3}}{2}`, T`P = \dfrac{a^2\sqrt{3}}{4}`]] },
      { lead: "Cechy przystawania i podobieństwa trójkątów (bbb, bkb, kbk; bbb, bkb, kkk), twierdzenie o dwusiecznej kąta, twierdzenie Talesa:", rows: [[T`\dfrac{|OA|}{|AB|} = \dfrac{|OC|}{|CD|} \iff AC \parallel BD`]] },
      { lead: "Koło i wycinek koła o promieniu $r$ i kącie środkowym $\\alpha$:", rows: [[T`P = \pi r^2`, T`L = 2\pi r`], [T`P_w = \dfrac{\alpha}{360^\circ} \cdot \pi r^2`, T`L_{\text{łuku}} = \dfrac{\alpha}{360^\circ} \cdot 2\pi r`]] },
      { lead: "Kąty w okręgu i styczne: kąt środkowy jest dwa razy większy od wpisanego opartego na tym samym łuku; odcinki stycznych z jednego punktu są równe.", rows: [[T`|PA| \cdot |PB| = |PC|^2`]] },
      { lead: "Czworokąty — wzory na pole:", rows: [[T`\text{trapez: } P = \dfrac{a + b}{2} \cdot h`], [T`\text{równoległobok: } P = ah = ab \cdot \sin\alpha`], [T`\text{romb: } P = ah = a^2 \cdot \sin\alpha = \dfrac{1}{2}|AC| \cdot |BD|`], [T`\text{deltoid: } P = \dfrac{1}{2}|AC| \cdot |BD|`], [T`\text{okrąg opisany: } \alpha + \gamma = \beta + \delta = 180^\circ`, T`\text{okrąg wpisany: } a + c = b + d`]] },
      { lead: "Pola figur podobnych w skali $k$:", rows: [[T`\dfrac{P_1}{P_2} = k^2`]] },
    ],
  },
  {
    number: 11,
    title: "Geometria analityczna na płaszczyźnie kartezjańskiej",
    blocks: [
      { lead: "Długość odcinka $AB$ i współrzędne jego środka $S$, dla $A = (x_A, y_A)$, $B = (x_B, y_B)$:", rows: [[T`|AB| = \sqrt{(x_B - x_A)^2 + (y_B - y_A)^2}`], [T`x_S = \dfrac{x_A + x_B}{2}`, T`y_S = \dfrac{y_A + y_B}{2}`]] },
      { lead: "Równania prostej:", rows: [[T`\text{kierunkowe: } y = ax + b,\ a = \operatorname{tg}\alpha`], [T`\text{przez punkt } P = (x_0, y_0)\text{: } y = a(x - x_0) + y_0`], [T`\text{przez } A \text{ i } B\text{: } y - y_A = a(x - x_A),\ a = \dfrac{y_B - y_A}{x_B - x_A}`], [T`\text{ogólne: } Ax + By + C = 0,\ A^2 + B^2 \ne 0`]] },
      { lead: "Proste równoległe i prostopadłe:", rows: [[T`\text{równoległe: } a_1 = a_2 \text{ lub } A_1B_2 - A_2B_1 = 0`], [T`\text{prostopadłe: } a_1 \cdot a_2 = -1 \text{ lub } A_1A_2 + B_1B_2 = 0`]] },
      { lead: "Odległość punktu $P = (x_0, y_0)$ od prostej $Ax + By + C = 0$:", rows: [[T`d = \dfrac{|Ax_0 + By_0 + C|}{\sqrt{A^2 + B^2}}`]] },
      { lead: "Równanie okręgu o środku $S = (a, b)$ i promieniu $r > 0$:", rows: [[T`(x - a)^2 + (y - b)^2 = r^2`], [T`x^2 + y^2 - 2ax - 2by + c = 0,\ c = a^2 + b^2 - r^2`]] },
      { lead: "Wektory, pole trójkąta, środek ciężkości:", rows: [[T`\overrightarrow{AB} = [x_B - x_A,\ y_B - y_A]`, T`|\vec{u}| = \sqrt{u_1^2 + u_2^2}`], [T`P = \dfrac{1}{2}\left|(x_B - x_A)(y_C - y_A) - (y_B - y_A)(x_C - x_A)\right|`], [T`S = \left(\dfrac{x_A + x_B + x_C}{3}, \dfrac{y_A + y_B + y_C}{3}\right)`]] },
    ],
  },
  {
    number: 12,
    title: "Stereometria",
    blocks: [
      {
        lead: "Twierdzenie o trzech prostych prostopadłych. Pole powierzchni całkowitej $P$ i objętość $V$:",
        rows: [[T`\text{prostopadłościan: } P = 2(ab + bc + ca),\ V = abc`], [T`\text{graniastosłup prosty: } P_b = Ob \cdot h,\ V = P_p \cdot h`], [T`\text{ostrosłup: } V = \dfrac{1}{3} \cdot P_p \cdot h`], [T`\text{walec: } P = 2\pi r(r + h),\ V = \pi r^2 h`], [T`\text{stożek: } P = \pi r(r + l),\ V = \dfrac{1}{3}\pi r^2 h`], [T`\text{kula: } P = 4\pi r^2,\ V = \dfrac{4}{3}\pi r^3`]],
      },
    ],
  },
  {
    number: 13,
    title: "Kombinatoryka",
    blocks: [{ rows: [[T`\text{permutacje: } n!`, T`\text{kombinacje: } \dbinom{n}{k}`], [T`\text{wariacje z powtórzeniami: } n^k`, T`\text{wariacje bez powtórzeń: } \dfrac{n!}{(n - k)!}`]] }],
  },
  {
    number: 14,
    title: "Rachunek prawdopodobieństwa",
    blocks: [
      { lead: "Własności prawdopodobieństwa i klasyczna definicja:", rows: [[T`P(\varnothing) = 0`, T`P(\Omega) = 1`, T`P(A') = 1 - P(A)`], [T`P(A \cup B) = P(A) + P(B) - P(A \cap B)`, T`P(A) = \dfrac{|A|}{|\Omega|}`]] },
      { lead: "Schemat Bernoullego, prawdopodobieństwo warunkowe, całkowite i twierdzenie Bayesa:", rows: [[T`P_n(k) = \dbinom{n}{k} p^k q^{n-k}`, T`P(A \mid B) = \dfrac{P(A \cap B)}{P(B)}`], [T`P(A) = P(A \mid B_1)P(B_1) + \ldots + P(A \mid B_n)P(B_n)`]] },
      { lead: "Wartość oczekiwana zmiennej losowej:", rows: [[T`\mathbb{E}(X) = x_1p_1 + x_2p_2 + \ldots + x_np_n`]] },
    ],
  },
  {
    number: 15,
    title: "Parametry danych statystycznych",
    blocks: [
      {
        rows: [[T`\text{średnia arytmetyczna: } \bar{a} = \dfrac{a_1 + a_2 + \ldots + a_n}{n}`], [T`\text{średnia geometryczna: } \bar{g} = \sqrt[n]{a_1 \cdot a_2 \cdot \ldots \cdot a_n}`], [T`\text{średnia kwadratowa: } \bar{k} = \sqrt{\dfrac{a_1^2 + a_2^2 + \ldots + a_n^2}{n}}`, T`\bar{g} \le \bar{a} \le \bar{k}`], [T`\text{wariancja: } \sigma^2 = \dfrac{(a_1 - \bar{a})^2 + \ldots + (a_n - \bar{a})^2}{n}`], [T`\text{odchylenie standardowe: } \sigma = \sqrt{\sigma^2}`]],
        note: "Mediana: środkowy wyraz uporządkowanego ciągu danych (dla parzystej liczby danych — średnia dwóch środkowych).",
      },
    ],
  },
  {
    number: 16,
    title: "Pochodna funkcji",
    blocks: [
      { lead: "Pochodna sumy, różnicy, iloczynu i ilorazu funkcji. Pochodna funkcji złożonej:", rows: [[T`[c \cdot f(x)]' = c \cdot f'(x)`, T`[f(x) \pm g(x)]' = f'(x) \pm g'(x)`], [T`[f(x) \cdot g(x)]' = f'(x)g(x) + f(x)g'(x)`], [T`\left[\dfrac{f(x)}{g(x)}\right]' = \dfrac{f'(x)g(x) - f(x)g'(x)}{[g(x)]^2}`, T`[g(f(x))]' = g'(f(x)) \cdot f'(x)`]] },
      { lead: "Pochodne wybranych funkcji:", rows: [[T`(c)' = 0`, T`(ax + b)' = a`, T`(x^r)' = r \cdot x^{r-1}`], [T`\left(\dfrac{1}{x}\right)' = -\dfrac{1}{x^2}`, T`(\sqrt{x})' = \dfrac{1}{2\sqrt{x}}`], [T`(\sin x)' = \cos x`, T`(\cos x)' = -\sin x`, T`(\operatorname{tg} x)' = \dfrac{1}{\cos^2 x}`, T`(e^x)' = e^x`]] },
      { lead: "Równanie stycznej do wykresu funkcji $f$ w punkcie $(x_0, f(x_0))$:", rows: [[T`y = a(x - x_0) + f(x_0), \quad \text{gdzie } a = f'(x_0)`]] },
    ],
  },
];

const TRIG_TABLE = { number: 17, title: "Tablica wartości funkcji trygonometrycznych" } as const;
const ALL: Array<Section | typeof TRIG_TABLE> = [...SECTIONS, TRIG_TABLE];

/** Which section of the sheet each of the bank's formula tags lives in — what "Do tego pytania" marks. */
export const FORMULA_SECTION: Record<FormulaId, number> = {
  percent: 8,
  powers: 2,
  short_mult: 6,
  log: 3,
  delta: 7,
  roots: 7,
  vertex: 7,
  canonical: 7,
  linear: 11,
  arith: 8,
  geo: 8,
  trig: 9,
  trig_values: 17,
  pythagoras: 10,
  areas: 10,
  circle: 10,
  coords: 11,
  solids: 12,
  stats: 15,
  prob: 14,
  derivative: 16,
};

/** The printed sheet's pages, as the sections fall on them. */
const PAGES: number[][] = [[1, 2, 3, 4, 5, 6], [7, 8], [9], [10], [11, 12, 13], [14, 15, 16], [17]];

/** Section 17: sin, cos and tg of every whole degree, to four places, as the sheet prints them. */
function TrigTable({ paper }: { paper: boolean }) {
  const rows = Array.from({ length: 91 }, (_, degree) => {
    const radians = (degree * Math.PI) / 180;
    return { degree, sin: Math.sin(radians).toFixed(4), cos: Math.cos(radians).toFixed(4), tg: degree === 90 ? "—" : Math.tan(radians).toFixed(4) };
  });
  const half = [rows.slice(0, 46), rows.slice(46)];
  return (
    <div className="grid grid-cols-2 gap-4">
      {half.map((part, index) => (
        <table key={index} className="w-full border-collapse text-center text-[11.5px] tabular-nums">
          <thead>
            <tr className={cn("border-y", paper ? "border-[#111111]" : "border-smoke")}>
              {["α [°]", "sin α", "cos α", "tg α"].map((cell) => (
                <th key={cell} className="py-1 font-semibold">
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {part.map((row) => (
              <tr key={row.degree} className={cn("border-b", paper ? "border-[#e5e5e5]" : "border-ash", row.degree % 5 === 0 && (paper ? "bg-[#f7f7f7]" : "bg-canvas-muted"))}>
                <td className="py-[1px] font-semibold">{row.degree}</td>
                <td>{row.sin}</td>
                <td>{row.cos}</td>
                <td>{row.tg}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </div>
  );
}

/** One section: its heading (with "Do tego pytania" when the open task needs it), then its points, prose over formulas, 8px apart. */
function SectionBody({ section, wanted, paper }: { section: Section | typeof TRIG_TABLE; wanted: boolean; paper: boolean }) {
  return (
    <section data-section={section.number} aria-label={`${section.number}. ${section.title}`} className={paper ? "scroll-mt-6" : "scroll-mt-16"}>
      <h3 className={cn("flex items-baseline gap-2 text-[14px] font-semibold", paper ? "text-[#111111]" : "text-charcoal")}>
        <span className="tabular-nums">{section.number}.</span>
        <span className="min-w-0">{section.title}</span>
        {wanted ? <span className={cn("ml-auto shrink-0 text-xs font-normal", paper ? "text-[#737373]" : "text-fog")}>Do tego pytania</span> : null}
      </h3>
      {"blocks" in section ? (
        <div className="mt-3 flex flex-col gap-5">
          {section.blocks.map((block, index) => (
            <div key={index} className="flex flex-col gap-2">
              {block.lead ? (
                <p className={cn("text-pretty text-[14px] leading-[22px]", paper ? "text-[#444444]" : "text-steel")}>
                  <Prose text={block.lead} />
                </p>
              ) : null}
              <div className={cn(block.figure && "flex flex-wrap items-center gap-x-6 gap-y-2", paper ? "text-[#111111]" : "text-charcoal")}>
                {block.figure === "triangle" ? <RightTriangle /> : null}
                <div className="flex min-w-0 flex-col gap-2">
                  {block.rows?.map((row, at) => (
                    <div key={at} className="flex flex-wrap items-center gap-x-8 gap-y-2">
                      {row.map((source) => (
                        <Formula key={source} source={source} />
                      ))}
                    </div>
                  ))}
                </div>
              </div>
              {block.note ? (
                <p className={cn("text-pretty text-[13px] leading-5", paper ? "text-[#555555]" : "text-fog")}>
                  <Prose text={block.note} />
                </p>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <div className={cn("mt-3", paper ? "text-[#111111]" : "text-charcoal")}>
          <TrigTable paper={paper} />
        </div>
      )}
    </section>
  );
}

function Source({ paper }: { paper: boolean }) {
  return (
    <a href={CKE_FORMULAS_URL} target="_blank" rel="noopener noreferrer" className={cn("inline-flex items-center gap-1 rounded-sm text-[11px] underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-[#2563eb]/40", paper ? "text-[#555555]" : "text-fog")}>
      Źródło: Centralna Komisja Egzaminacyjna · Zobacz oryginał
      <ArrowUpRight className="size-3" strokeWidth={2} aria-hidden />
      <span className={paper ? "text-[#9a9a9a]" : "text-silver"}>(cke.gov.pl)</span>
    </a>
  );
}

/**
 * "Wybrane wzory matematyczne". `wanted` marks the sections the open task
 * needs: in the panel they come first, each labelled "Do tego pytania", the
 * rest following in booklet order; on paper the first of them is brought
 * into view. `paper` draws the printed booklet (see the header comment).
 */
export function FormulaSheet({ wanted = [], paper = false, className }: { wanted?: number[]; paper?: boolean; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const first = wanted.length ? Math.min(...wanted) : null;
  const key = wanted.join(",");
  // The panel opens on its first section (this question's, as they lead); paper scrolls to it.
  useEffect(() => {
    if (!paper || first === null) return;
    root.current?.querySelector(`[data-section="${first}"]`)?.scrollIntoView({ block: "start" });
  }, [paper, first]);
  const ordered = useMemo(() => {
    const needed = new Set(key ? key.split(",").map(Number) : []);
    return [...ALL.filter((section) => needed.has(section.number)), ...ALL.filter((section) => !needed.has(section.number))];
  }, [key]);
  const goTo = (number: number) => root.current?.querySelector(`[data-section="${number}"]`)?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });

  if (paper)
    return (
      <div ref={root} className={cn("flex flex-col gap-4 text-[#111111]", className)}>
        {PAGES.map((numbers, index) => (
          <article key={index} aria-label={`Wybrane wzory matematyczne, strona ${index + 1} z ${PAGES.length}`} className="relative bg-[#ffffff] px-7 pb-6 pt-12 shadow-[0_1px_3px_rgb(0_0_0/0.12),0_8px_24px_-8px_rgb(0_0_0/0.18),inset_0_0_0_1px_rgb(0_0_0/0.04)]">
            <div aria-hidden className="absolute inset-x-7 top-4 flex items-baseline justify-between text-[10px] font-medium tracking-wide" style={{ color: `${INK}99` }}>
              <span>Wybrane wzory matematyczne (CKE, 2023)</span>
            </div>
            <span aria-hidden className="absolute inset-x-7 top-[30px] h-[2px]" style={{ backgroundColor: INK }} />
            {index === 0 ? (
              <header className="mb-5 mt-2 text-center">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#555555]">Na egzamin maturalny z matematyki</p>
                <h2 className="mt-1 text-[20px] font-bold uppercase tracking-wide">Wybrane wzory matematyczne</h2>
              </header>
            ) : null}
            <div className="flex flex-col gap-8">
              {numbers.map((number) => (
                <SectionBody key={number} section={ALL.find((entry) => entry.number === number)!} wanted={wanted.includes(number)} paper />
              ))}
            </div>
            <footer className="mt-6 flex items-end justify-between gap-4 text-[11px] text-[#555555]">
              <Source paper />
              <span className="tabular-nums">
                Strona {index + 1} z {PAGES.length}
              </span>
            </footer>
          </article>
        ))}
      </div>
    );

  return (
    <div ref={root} className={cn("relative", className)}>
      {/* The booklet's sections as chips, in its order, held at the top while the sheet scrolls. */}
      <nav aria-label="Działy karty wzorów" className="sticky top-0 z-10 border-b border-ash bg-white">
        <ul className="flex gap-1.5 overflow-x-auto px-5 py-3 [scrollbar-width:none]">
          {ALL.map((section) => (
            <li key={section.number} className="shrink-0">
              <button type="button" onClick={() => goTo(section.number)} className={cn("h-7 whitespace-nowrap rounded-full border px-3 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50", wanted.includes(section.number) ? "border-smoke text-charcoal" : "border-ash text-steel hover:border-smoke hover:text-charcoal")}>
                <span className="tabular-nums">{section.number}.</span> {section.title}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="flex flex-col gap-8 px-5 py-6">
        {ordered.map((section) => (
          <SectionBody key={section.number} section={section} wanted={wanted.includes(section.number)} paper={false} />
        ))}
        <div className="border-t border-ash pt-4">
          <Source paper={false} />
        </div>
      </div>
    </div>
  );
}
