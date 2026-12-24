"use client";

import { Frac as PrintedFrac, Radical, V } from "@/components/simulation/math";
import type { FormulaId } from "@/lib/dashboard/bank/types";
import { cn } from "@/lib/cn";

/*
 * The formula sheet, typeset — CKE's "Wybrane wzory matematyczne" as it is
 * printed, not as text: variables slanted, fractions stacked on the math
 * axis, roots with their bar over the radicand, exponents and indices
 * raised and lowered, and the values of the trigonometric functions as a
 * table. Built from the landing films' math kit (components/simulation/
 * math.tsx), so a formula looks the same on the site and in the panel.
 *
 * lib/dashboard/bank keeps the sheet as plain text (FORMULAS) for the
 * places that need words — search, the tutor; this is how it is read.
 */

/** A stacked fraction at the sheet's size: the films' fraction, a step larger so its figures stay legible at 15px. */
function Frac({ n, d }: { n: React.ReactNode; d: React.ReactNode }) {
  return (
    <span className="text-[1.12em]">
      <PrintedFrac n={n} d={d} />
    </span>
  );
}

/** An exponent. */
function Sup({ children }: { children: React.ReactNode }) {
  return <sup className="relative -top-[0.35em] ml-[0.04em] align-baseline text-[0.68em] leading-none">{children}</sup>;
}

/** An index. */
function Sub({ children }: { children: React.ReactNode }) {
  return <sub className="relative top-[0.2em] align-baseline text-[0.68em] leading-none">{children}</sub>;
}

/** The space around a relation or an operator, as a typesetter sets it. */
function O({ children }: { children: React.ReactNode }) {
  return <span className="mx-[0.28em]">{children}</span>;
}

const a = <V>a</V>;
const b = <V>b</V>;
const c = <V>c</V>;
const h = <V>h</V>;
const n = <V>n</V>;
const p = <V>p</V>;
const q = <V>q</V>;
const r = <V>r</V>;
const x = <V>x</V>;
const y = <V>y</V>;
const P = <V>P</V>;
const x1 = (
  <>
    <V>x</V>
    <Sub>1</Sub>
  </>
);
const x2 = (
  <>
    <V>x</V>
    <Sub>2</Sub>
  </>
);
const y1 = (
  <>
    <V>y</V>
    <Sub>1</Sub>
  </>
);
const y2 = (
  <>
    <V>y</V>
    <Sub>2</Sub>
  </>
);
const a1 = (
  <>
    <V>a</V>
    <Sub>1</Sub>
  </>
);
const an = (
  <>
    <V>a</V>
    <Sub>
      <V>n</V>
    </Sub>
  </>
);
const log = (base: React.ReactNode) => (
  <>
    log
    <Sub>{base}</Sub>
    <span className="mr-[0.12em]" />
  </>
);

type Row = { label?: string; math: React.ReactNode };
type Section = { title: string; rows?: Row[]; table?: { head: React.ReactNode[]; body: Array<[string, ...React.ReactNode[]]> } };

export const FORMULA_SHEET: Record<FormulaId, Section> = {
  percent: {
    title: "Procenty",
    rows: [
      {
        label: "p% liczby a",
        math: (
          <>
            <Frac n={p} d="100" />
            <O>·</O>
            {a}
          </>
        ),
      },
      {
        label: "Podwyżka o p%",
        math: (
          <>
            {a}
            <O>·</O>(1<O>+</O>
            <Frac n={p} d="100" />)
          </>
        ),
      },
      {
        label: "Obniżka o p%",
        math: (
          <>
            {a}
            <O>·</O>(1<O>−</O>
            <Frac n={p} d="100" />)
          </>
        ),
      },
    ],
  },
  powers: {
    title: "Potęgi i pierwiastki",
    rows: [
      {
        math: (
          <>
            {a}
            <Sup>
              <V>m</V>
            </Sup>
            <O>·</O>
            {a}
            <Sup>{n}</Sup>
            <O>=</O>
            {a}
            <Sup>
              <V>m</V>+<V>n</V>
            </Sup>
          </>
        ),
      },
      {
        math: (
          <>
            {a}
            <Sup>
              <V>m</V>
            </Sup>
            <O>:</O>
            {a}
            <Sup>{n}</Sup>
            <O>=</O>
            {a}
            <Sup>
              <V>m</V>−<V>n</V>
            </Sup>
          </>
        ),
      },
      {
        math: (
          <>
            ({a}
            <Sup>
              <V>m</V>
            </Sup>
            )<Sup>{n}</Sup>
            <O>=</O>
            {a}
            <Sup>
              <V>m</V>·<V>n</V>
            </Sup>
          </>
        ),
      },
      {
        math: (
          <>
            <Radical>
              {a}
              <O>·</O>
              {b}
            </Radical>
            <O>=</O>
            <Radical>{a}</Radical>
            <O>·</O>
            <Radical>{b}</Radical>
          </>
        ),
      },
    ],
  },
  short_mult: {
    title: "Wzory skróconego mnożenia",
    rows: [
      {
        math: (
          <>
            ({a}
            <O>+</O>
            {b})<Sup>2</Sup>
            <O>=</O>
            {a}
            <Sup>2</Sup>
            <O>+</O>2{a}
            {b}
            <O>+</O>
            {b}
            <Sup>2</Sup>
          </>
        ),
      },
      {
        math: (
          <>
            ({a}
            <O>−</O>
            {b})<Sup>2</Sup>
            <O>=</O>
            {a}
            <Sup>2</Sup>
            <O>−</O>2{a}
            {b}
            <O>+</O>
            {b}
            <Sup>2</Sup>
          </>
        ),
      },
      {
        math: (
          <>
            {a}
            <Sup>2</Sup>
            <O>−</O>
            {b}
            <Sup>2</Sup>
            <O>=</O>({a}
            <O>−</O>
            {b})({a}
            <O>+</O>
            {b})
          </>
        ),
      },
    ],
  },
  log: {
    title: "Logarytmy",
    rows: [
      {
        label: "Definicja (a > 0, a ≠ 1, b > 0)",
        math: (
          <>
            {log(a)}
            {b}
            <O>=</O>
            {c}
            <O>⇔</O>
            {a}
            <Sup>{c}</Sup>
            <O>=</O>
            {b}
          </>
        ),
      },
      {
        math: (
          <>
            {log(a)}
            {x}
            <O>+</O>
            {log(a)}
            {y}
            <O>=</O>
            {log(a)}({x}
            <O>·</O>
            {y})
          </>
        ),
      },
      {
        math: (
          <>
            {log(a)}
            {x}
            <O>−</O>
            {log(a)}
            {y}
            <O>=</O>
            {log(a)}
            <Frac n={x} d={y} />
          </>
        ),
      },
      {
        math: (
          <>
            {log(a)}
            {x}
            <Sup>{n}</Sup>
            <O>=</O>
            {n}
            <O>·</O>
            {log(a)}
            {x}
          </>
        ),
      },
    ],
  },
  delta: {
    title: "Wyróżnik trójmianu",
    rows: [
      {
        math: (
          <>
            Δ<O>=</O>
            {b}
            <Sup>2</Sup>
            <O>−</O>4{a}
            {c}
          </>
        ),
      },
      { label: "Δ > 0", math: <>dwa pierwiastki</> },
      { label: "Δ = 0", math: <>jeden pierwiastek</> },
      { label: "Δ < 0", math: <>brak pierwiastków</> },
    ],
  },
  roots: {
    title: "Pierwiastki trójmianu",
    rows: [
      {
        math: (
          <>
            {x1}
            <O>=</O>
            <Frac
              n={
                <>
                  −{b}
                  <O>−</O>
                  <Radical>Δ</Radical>
                </>
              }
              d={<>2{a}</>}
            />
            <span className="mx-3" />
            {x2}
            <O>=</O>
            <Frac
              n={
                <>
                  −{b}
                  <O>+</O>
                  <Radical>Δ</Radical>
                </>
              }
              d={<>2{a}</>}
            />
          </>
        ),
      },
      {
        label: "Wzory Viète'a",
        math: (
          <>
            {x1}
            <O>+</O>
            {x2}
            <O>=</O>
            <Frac n={<>−{b}</>} d={a} />
            <span className="mx-3" />
            {x1}
            <O>·</O>
            {x2}
            <O>=</O>
            <Frac n={c} d={a} />
          </>
        ),
      },
    ],
  },
  vertex: {
    title: "Wierzchołek paraboli",
    rows: [
      {
        math: (
          <>
            <V>W</V>
            <O>=</O>({p}, {q})
          </>
        ),
      },
      {
        math: (
          <>
            {p}
            <O>=</O>
            <Frac n={<>−{b}</>} d={<>2{a}</>} />
            <span className="mx-3" />
            {q}
            <O>=</O>
            <Frac n="−Δ" d={<>4{a}</>} />
          </>
        ),
      },
    ],
  },
  canonical: {
    title: "Postać kanoniczna",
    rows: [
      {
        math: (
          <>
            <V>f</V>({x})<O>=</O>
            {a}({x}
            <O>−</O>
            {p})<Sup>2</Sup>
            <O>+</O>
            {q}
          </>
        ),
      },
    ],
  },
  linear: {
    title: "Funkcja liniowa",
    rows: [
      {
        math: (
          <>
            {y}
            <O>=</O>
            {a}
            {x}
            <O>+</O>
            {b}
          </>
        ),
      },
      {
        label: "Współczynnik kierunkowy",
        math: (
          <>
            {a}
            <O>=</O>
            <Frac
              n={
                <>
                  {y2}
                  <O>−</O>
                  {y1}
                </>
              }
              d={
                <>
                  {x2}
                  <O>−</O>
                  {x1}
                </>
              }
            />
          </>
        ),
      },
      {
        label: "Proste równoległe",
        math: (
          <>
            {a1}
            <O>=</O>
            {a}
            <Sub>2</Sub>
          </>
        ),
      },
      {
        label: "Proste prostopadłe",
        math: (
          <>
            {a1}
            <O>·</O>
            {a}
            <Sub>2</Sub>
            <O>=</O>−1
          </>
        ),
      },
    ],
  },
  arith: {
    title: "Ciąg arytmetyczny",
    rows: [
      {
        math: (
          <>
            {an}
            <O>=</O>
            {a1}
            <O>+</O>({n}
            <O>−</O>1){r}
          </>
        ),
      },
      {
        math: (
          <>
            <V>S</V>
            <Sub>{n}</Sub>
            <O>=</O>
            <Frac
              n={
                <>
                  {a1}
                  <O>+</O>
                  {an}
                </>
              }
              d="2"
            />
            <O>·</O>
            {n}
          </>
        ),
      },
    ],
  },
  geo: {
    title: "Ciąg geometryczny",
    rows: [
      {
        math: (
          <>
            {an}
            <O>=</O>
            {a1}
            <O>·</O>
            {q}
            <Sup>
              <V>n</V>−1
            </Sup>
          </>
        ),
      },
      {
        label: "Dla q ≠ 1",
        math: (
          <>
            <V>S</V>
            <Sub>{n}</Sub>
            <O>=</O>
            {a1}
            <O>·</O>
            <Frac
              n={
                <>
                  1<O>−</O>
                  {q}
                  <Sup>{n}</Sup>
                </>
              }
              d={
                <>
                  1<O>−</O>
                  {q}
                </>
              }
            />
          </>
        ),
      },
    ],
  },
  trig: {
    title: "Trygonometria w trójkącie prostokątnym",
    rows: [
      {
        math: (
          <>
            sin <V>α</V>
            <O>=</O>
            <Frac n={a} d={c} />
            <span className="mx-3" />
            cos <V>α</V>
            <O>=</O>
            <Frac n={b} d={c} />
            <span className="mx-3" />
            tg <V>α</V>
            <O>=</O>
            <Frac n={a} d={b} />
          </>
        ),
      },
      {
        label: "Jedynka trygonometryczna",
        math: (
          <>
            sin<Sup>2</Sup> <V>α</V>
            <O>+</O>
            cos<Sup>2</Sup> <V>α</V>
            <O>=</O>1
          </>
        ),
      },
    ],
  },
  trig_values: {
    title: "Wartości funkcji trygonometrycznych",
    table: {
      head: [<V key="a">α</V>, "30°", "45°", "60°"],
      body: [
        ["sin α", <Frac key="1" n="1" d="2" />, <Frac key="2" n={<Radical>2</Radical>} d="2" />, <Frac key="3" n={<Radical>3</Radical>} d="2" />],
        ["cos α", <Frac key="1" n={<Radical>3</Radical>} d="2" />, <Frac key="2" n={<Radical>2</Radical>} d="2" />, <Frac key="3" n="1" d="2" />],
        ["tg α", <Frac key="1" n={<Radical>3</Radical>} d="3" />, "1", <Radical key="3">3</Radical>],
      ],
    },
  },
  pythagoras: {
    title: "Twierdzenie Pitagorasa",
    rows: [
      {
        math: (
          <>
            {a}
            <Sup>2</Sup>
            <O>+</O>
            {b}
            <Sup>2</Sup>
            <O>=</O>
            {c}
            <Sup>2</Sup>
          </>
        ),
      },
      {
        label: "Przekątna prostokąta",
        math: (
          <>
            <V>d</V>
            <O>=</O>
            <Radical>
              {a}
              <Sup>2</Sup>
              <O>+</O>
              {b}
              <Sup>2</Sup>
            </Radical>
          </>
        ),
      },
    ],
  },
  areas: {
    title: "Pola figur",
    rows: [
      {
        label: "Trójkąt",
        math: (
          <>
            {P}
            <O>=</O>
            <Frac
              n={
                <>
                  {a}
                  <O>·</O>
                  {h}
                </>
              }
              d="2"
            />
          </>
        ),
      },
      {
        label: "Prostokąt",
        math: (
          <>
            {P}
            <O>=</O>
            {a}
            <O>·</O>
            {b}
          </>
        ),
      },
      {
        label: "Trapez",
        math: (
          <>
            {P}
            <O>=</O>
            <Frac
              n={
                <>
                  ({a}
                  <O>+</O>
                  {b})<O>·</O>
                  {h}
                </>
              }
              d="2"
            />
          </>
        ),
      },
    ],
  },
  circle: {
    title: "Koło i okrąg",
    rows: [
      {
        label: "Pole koła",
        math: (
          <>
            {P}
            <O>=</O>π{r}
            <Sup>2</Sup>
          </>
        ),
      },
      {
        label: "Obwód okręgu",
        math: (
          <>
            <V>L</V>
            <O>=</O>2π{r}
          </>
        ),
      },
    ],
  },
  coords: {
    title: "Układ współrzędnych",
    rows: [
      {
        label: "Środek odcinka AB",
        math: (
          <>
            <V>S</V>
            <O>=</O>
            <span className="inline-flex items-center">
              (
              <Frac
                n={
                  <>
                    {x1}
                    <O>+</O>
                    {x2}
                  </>
                }
                d="2"
              />
              ,
              <span className="mx-[0.2em]" />
              <Frac
                n={
                  <>
                    {y1}
                    <O>+</O>
                    {y2}
                  </>
                }
                d="2"
              />
              )
            </span>
          </>
        ),
      },
      {
        label: "Długość odcinka AB",
        math: (
          <>
            |<V>AB</V>|<O>=</O>
            <Radical>
              ({x2}
              <O>−</O>
              {x1})<Sup>2</Sup>
              <O>+</O>({y2}
              <O>−</O>
              {y1})<Sup>2</Sup>
            </Radical>
          </>
        ),
      },
    ],
  },
  solids: {
    title: "Bryły",
    rows: [
      {
        label: "Graniastosłup",
        math: (
          <>
            <V>V</V>
            <O>=</O>
            {P}
            <Sub>p</Sub>
            <O>·</O>
            <V>H</V>
          </>
        ),
      },
      {
        label: "Sześcian",
        math: (
          <>
            <V>V</V>
            <O>=</O>
            {a}
            <Sup>3</Sup>
            <span className="mx-3" />
            {P}
            <Sub>c</Sub>
            <O>=</O>6{a}
            <Sup>2</Sup>
          </>
        ),
      },
      {
        label: "Ostrosłup",
        math: (
          <>
            <V>V</V>
            <O>=</O>
            <Frac n="1" d="3" />
            <O>·</O>
            {P}
            <Sub>p</Sub>
            <O>·</O>
            <V>H</V>
          </>
        ),
      },
    ],
  },
  stats: {
    title: "Statystyka",
    rows: [
      {
        label: "Średnia arytmetyczna",
        math: (
          <>
            <span className="relative">
              {x}
              <span aria-hidden className="absolute -top-[0.08em] left-[0.1em] right-0 border-t border-current" />
            </span>
            <O>=</O>
            <Frac
              n={
                <>
                  {x1}
                  <O>+</O>
                  {x2}
                  <O>+</O>…<O>+</O>
                  {x}
                  <Sub>{n}</Sub>
                </>
              }
              d={n}
            />
          </>
        ),
      },
      { label: "Mediana", math: <>środkowa wartość uporządkowanych danych</> },
      { label: "Dominanta", math: <>wartość występująca najczęściej</> },
    ],
  },
  prob: {
    title: "Prawdopodobieństwo",
    rows: [
      {
        label: "Definicja klasyczna",
        math: (
          <>
            {P}(<V>A</V>)<O>=</O>
            <Frac n={<>|<V>A</V>|</>} d={<>|<V>Ω</V>|</>} />
          </>
        ),
      },
      {
        label: "Zdarzenie przeciwne",
        math: (
          <>
            {P}(<V>A</V>′)<O>=</O>1<O>−</O>
            {P}(<V>A</V>)
          </>
        ),
      },
      {
        math: (
          <>
            0<O>≤</O>
            {P}(<V>A</V>)<O>≤</O>1
          </>
        ),
      },
    ],
  },
  derivative: {
    title: "Pochodna",
    rows: [
      {
        math: (
          <>
            ({x}
            <Sup>{n}</Sup>)′<O>=</O>
            {n}
            <O>·</O>
            {x}
            <Sup>
              <V>n</V>−1
            </Sup>
          </>
        ),
      },
      {
        math: (
          <>
            ({c}
            <O>·</O>
            <V>f</V>)′<O>=</O>
            {c}
            <O>·</O>
            <V>f</V>′
          </>
        ),
      },
      {
        label: "Styczna w punkcie x₀",
        math: (
          <>
            {y}
            <O>=</O>
            <V>f</V>′({x}
            <Sub>0</Sub>)({x}
            <O>−</O>
            {x}
            <Sub>0</Sub>)<O>+</O>
            <V>f</V>({x}
            <Sub>0</Sub>)
          </>
        ),
      },
    ],
  },
};

/**
 * One section of the sheet: its name, then each formula — a quiet label
 * where the sheet gives one, the formula itself at reading size — or the
 * table of values. `tag` marks the sections the open task needs.
 */
export function FormulaCard({ id, tag, className }: { id: FormulaId; tag?: React.ReactNode; className?: string }) {
  const section = FORMULA_SHEET[id];
  return (
    <section data-wanted={tag ? true : undefined} aria-label={section.title} className={cn("rounded-xl border bg-white transition-colors", tag ? "border-electric-blue/40 ring-1 ring-electric-blue/25" : "border-ash", className)}>
      <div className="flex items-center justify-between gap-2 border-b border-ash/70 px-3.5 py-2.5">
        <h3 className="text-[13px] font-semibold text-charcoal">{section.title}</h3>
        {tag}
      </div>
      {section.rows ? (
        <ul className="flex flex-col divide-y divide-ash/60">
          {section.rows.map((row, index) => (
            <li key={index} className="px-3.5 py-2.5">
              {row.label ? <p className="mb-1 text-xs text-steel">{row.label}</p> : null}
              <p className="text-[15px] leading-[2.2] text-charcoal">{row.math}</p>
            </li>
          ))}
        </ul>
      ) : null}
      {section.table ? (
        <table className="w-full text-center text-[15px] text-charcoal">
          <thead>
            <tr className="border-b border-ash/70 bg-canvas-muted">
              {section.table.head.map((cell, index) => (
                <th key={index} scope="col" className={cn("px-2 py-2 font-medium", index === 0 && "text-left")}>
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-ash/60">
            {section.table.body.map(([name, ...cells]) => (
              <tr key={name}>
                <th scope="row" className="px-3.5 py-2 text-left text-[13px] font-medium text-steel">
                  {name}
                </th>
                {cells.map((cell, index) => (
                  <td key={index} className="px-2 py-2 leading-[1.9]">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}
