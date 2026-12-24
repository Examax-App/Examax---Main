/*
 * CKE's requirements only (dev only; REQ, 20 Dec 2026): which wymagania CKE prints under each task, read from the
 * papers' page text (pnpm cke:fetch), with each code's full text from the act that defines it.
 *
 *   node scripts/cke/requirements.mts <group>            reads and checks; writes nothing
 *   node scripts/cke/requirements.mts <group> --write    also into each paper.json and examax-dev
 *   node scripts/cke/requirements.mts <group> --verify   what is stored against the documents, and 10 random tasks
 *
 * Writes nothing but requirements, task_requirements and the same two lists in paper.json: tasks, topics, solutions,
 * explanations, reviews and statuses are never touched. It only adds. A code stored with another text or parent, or a
 * task with other links, is a conflict: it is listed and nothing is written.
 *
 * The texts are in requirements/<group>.json, verbatim from the act (formulas in $…$, read by eye from the page: the
 * act's text layer scrambles them). An older edition carries its name before the code ("2024 I.4)", "zbiór 2022 I.4)");
 * the current one has none. CKE's general aims are the same in every edition, so they are stored once, except the two
 * that differ. "dział I." is a section: the plain code "I." is already the first general aim.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { join } from "node:path";

register("../db/alias-hook.mjs", import.meta.url);
const { CATALOG } = await import("./catalog");
const { CACHE_ROOT, paperPaths } = await import("./paths");
const { devClient } = await import("./env");

type Requirement = { code: string; parent: string | null; description: string };
/** `implied`: a section printed above its own points; its text is checked, the points are linked. */
type Printed = { code: string; text: string; implied?: boolean };
type Block = { task: string; page: number; lines: string[]; document?: string };
type Read = { slug: string; task: string; page: number; document?: string; printed: Printed[]; codes: string[] };
type Transcription = { requirements?: Array<{ code: string; description: string; parent?: string }>; tasks: Array<{ number: string; requirements?: string[] }> };
type Group = {
  syllabus: string;
  subject: "math" | "polish" | "english";
  papers: (slug: string) => boolean;
  edition: (slug: string) => string;
  /** The act each edition's texts come from, or several ("<act>/<folder>" for pages read by scripts/cke/act-columns.mts);
   *  an edition without one is checked against its own papers. */
  acts: Record<string, string | string[]>;
  /** Where a paper's text differs from the list by more than a cut: the code, as printed, as in the list. Read by eye. */
  quoted: Array<{ code: string; printed: string; act: string }>;
  /** How a box is read: from the page's running text, or by place on the page where that text mixes the columns up. */
  layout: "text" | "columns" | "areas" | "cells" | "liceum";
  /** A code CKE printed beside another requirement's text. The text decides: `is` is the one code the act holds it under;
   *  without one it is left out, the rest of the box stays. Read by eye. */
  misprinted: Array<{ slug: string; tasks: string[]; code: string; is?: string }>;
  /** Texts whose words the act's text layer tears apart with a formula: compared with the page by eye. */
  byEye: string[];
  /** Tasks with more than one box, each of them read. */
  several?: string[];
};

const GROUPS: Record<string, Group> = {
  "matura-math": {
    syllabus: "matura-2023",
    subject: "math",
    papers: (slug) => /^matura-.*-mat-p[pr]$/.test(slug),
    edition: (slug) => (slug.includes("zbior-2022") ? "zbiór 2022 " : /-202[34]-05-/.test(slug) ? "2024 " : ""),
    acts: { "": "2024-1019", "2024 ": "2022-1246" },
    quoted: [
      { code: "2024 VII.2)", printed: "korzysta z wzorów", act: "korzysta ze wzorów" },
      { code: "2024 XII.R2)", printed: "Bernoullego", act: "Bernoulliego" },
      { code: "IV.3.", printed: "ciągu argumentów, gwarantujących", act: "ciągu argumentów gwarantujących" },
      // Cut short without CKE's "[…]" (2026 basic, task 5).
      { code: "I.2)", printed: "podzielności liczb całkowitych;", act: "podzielności liczb całkowitych […];" },
    ],
    layout: "text",
    misprinted: [],
    byEye: ["2024 III.R4)"],
  },
  // The papers of 2022-2026 were linked at their import (14 Nov 2026) and are left as they are.
  "e8-math": {
    syllabus: "e8",
    subject: "math",
    papers: (slug) => /^e8-20(19|20|21)-\d\d-mat$/.test(slug),
    // 2019 and 2020 print two curricula side by side; only the one of 2017 is read, the one of 2012 no longer holds.
    edition: (slug) => (slug.includes("-2021-") ? "2021 " : "2017 "),
    acts: { "2017 ": "2017-356", "2021 ": "2020-2314" },
    quoted: [
      { code: "2017 IV–VI XI.1)", printed: "o podanych długościach", act: "o danych długościach" },
      { code: "IV.3.", printed: "oraz takich, które", act: "oraz w takich, które" },
      { code: "2017 IV–VI XI.5)", printed: "objętość: […]", act: "objętość […]" },
      { code: "2017 IV–VI XIV.5)", printed: "do rozwiązania", act: "do rozwiązywania" },
      { code: "2017 IV–VI XIV.5)", printed: "poznane poprawne", act: "własne poprawne" },
      { code: "2021 XVI.3)", printed: "kątów wewnętrznych trójkąta", act: "kątów trójkąta" },
      { code: "2021 XXI.1)", printed: "interpretuje dane przedstawione za", act: "odczytuje i interpretuje dane przedstawione w tekstach, za" },
      // Not CKE's: the text layer puts this box's last lines out of order (2021, task 7).
      { code: "2021 VIII.2)", printed: "oraz zawierającego pierwiastki np. 1 + √2, prostego wyrażenia arytmetycznego 2− √2.", act: "oraz prostego wyrażenia arytmetycznego zawierającego pierwiastki np. 1 + √2, 2− √2." },
    ],
    layout: "columns",
    misprinted: [
      { slug: "e8-2019-04-mat", tasks: ["11", "15", "16"], code: "II.2.", is: "II.1." },
      { slug: "e8-2021-05-mat", tasks: ["17"], code: "XVI.8)", is: "XVI.6)" },
    ],
    // The text layer of 2017's p. 168-169 is out of order; pp. 21, 22 and 25-27 of the annex of 2021 have none.
    byEye: [
      ...["2017 VII–VIII VIII.7)", "2017 VII–VIII XI.3)", "2021 VIII.2)", "2021 II.", "2021 II.7)", "2021 IV.", "2021 IV.12)", "2021 V.", "2021 V.1)", "2021 V.2)"],
      ...["2021 XVI.", "2021 XVI.3)", "2021 XVI.6)", "2021 XVII.", "2021 XVII.5)", "2021 XVII.7)", "2021 XIX.", "2021 XIX.4)", "2021 XIX.6)"],
      ...["2021 XX.", "2021 XX.2)", "2021 XXI.", "2021 XXI.1)", "2021 XXI.2)", "2021 XXII.5)", "2021 XXII.6)"],
    ],
  },
  "e8-polish": {
    syllabus: "e8",
    subject: "polish",
    papers: (slug) => /^e8-20\d\d-\d\d-pol$/.test(slug),
    // Dz.U. 2021 poz. 1525 keeps the annex of 2021 for 2022 word for word; 2023 and 2024 share one act too.
    edition: (slug) => (/-20(19|20)-/.test(slug) ? "2017 " : /-202[12]-/.test(slug) ? "2022 " : /-202[34]-/.test(slug) ? "2024 " : ""),
    acts: { "": "2024-996", "2017 ": "2017-356", "2022 ": "2020-2314", "2024 ": "2022-1591" },
    quoted: [
      { code: "2017 VII–VIII III.2.2)", printed: "na teście cudzym", act: "na tekście cudzym" },
      { code: "I.3.", printed: "Kształcenie umiejętności", act: "Kształtowanie umiejętności" },
      { code: "2017 III.5.", printed: "środków stylistycznych, dbałości", act: "środków stylistycznych i dbałości" },
      { code: "2022 III.3.", printed: "środków stylistycznych, dbałości", act: "środków stylistycznych i dbałości" },
      { code: "2024 III.3.", printed: "środków stylistycznych, dbałości", act: "środków stylistycznych i dbałości" },
      { code: "2022 I.2.7)", printed: "wnioski z przesłanek", act: "wnioski wynikające z przesłanek" },
      { code: "2022 I.2.8)", printed: "znaczenie w wypowiedzi", act: "znaczenie wyrazów w wypowiedzi" },
      { code: "I.2.", printed: "o niej z wykorzystaniem odpowiedniej", act: "o nich z wykorzystaniem potrzebnej" },
      { code: "2024 I.2.7)", printed: "prawdę i fałsz", act: "prawdę lub fałsz" },
      { code: "I.1.", printed: "literackich i innych", act: "literackich oraz innych" },
      { code: "2024 III.1.4)", printed: "zasad tworzenia", act: "zasad formułowania" },
      { code: "VII–VIII III.2.1)", printed: "w następujących formach", act: "w formach" },
      { code: "VII–VIII II.1.2)", printed: "pochodnym, rozpoznaje", act: "pochodnym rozpoznaje" },
      // Cut short without CKE's "[…]".
      { code: "I.2.", printed: "polskiej i światowej.", act: "polskiej i światowej […]." },
      { code: "2022 III.1.", printed: "formach wypowiedzi.", act: "formach wypowiedzi […]." },
      { code: "2024 I.2.3)", printed: "potrzebne informacje;", act: "potrzebne informacje […];" },
      { code: "2024 I.2.5)", printed: "wprost i pośrednio.", act: "wprost i pośrednio […]." },
      { code: "2024 I.2.15)", printed: "popularnej nawiązania", act: "popularnej […] nawiązania" },
      { code: "IV–VI II.4.1)", printed: "pod względem ortograficznym;", act: "pod względem ortograficznym […];" },
    ],
    layout: "areas",
    misprinted: [
      { slug: "e8-2019-04-pol", tasks: ["19"], code: "II.1.", is: "II.2." },
      { slug: "e8-2022-05-pol", tasks: ["9", "17.1", "17.2"], code: "II.1.", is: "II.2." },
      { slug: "e8-2019-04-pol", tasks: ["22"], code: "VII–VIII ?.5.", is: "II.5." },
      { slug: "e8-2020-06-pol", tasks: ["22"], code: "VII–VIII ?.5.", is: "II.5." },
      { slug: "e8-2023-05-pol", tasks: ["19"], code: "III.2.1)", is: "III.2.2)" },
      { slug: "e8-2024-05-pol", tasks: ["18"], code: "III.2.1)", is: "III.2.2)" },
      { slug: "e8-2026-05-pol", tasks: ["17"], code: "III.2.", is: "III.1." },
      { slug: "e8-2026-05-pol", tasks: ["17"], code: "II.4." },
    ],
    // Dz.U. 2020 poz. 2314, p. 14: the page has no text layer.
    byEye: ["2022 III.1.", "2022 III.3.", "2022 III.4.", "2022 dział I.1.", "2022 I.1.1)", "2022 I.1.4)"],
  },
  "matura-polish": {
    syllabus: "matura-2023",
    subject: "polish",
    papers: (slug) => /^matura-20\d\d-05-pol-p[pr]$/.test(slug),
    edition: (slug) => (/-202[34]-/.test(slug) ? "2024 " : ""),
    // The papers of 2023 and 2024 number the primary school's requirements as the list of the same years' E8 does.
    acts: { "": ["2024-1019/polish", "2024-996"], "2024 ": ["2022-1246/polish", "2022-1591"] },
    quoted: [
      { code: "II.3.", printed: "Kształcenie językowe. Funkcjonalne", act: "Funkcjonalne" },
      { code: "II.3.", printed: "Funkcjonalne wykorzystanie", act: "Funkcjonalne wykorzystywanie" },
      { code: "LO I.1.10)", printed: "pojęcie motywu", act: "pojęcia motywu" },
      { code: "LO I.1.R6)", printed: "określa [jej] cechy", act: "określa […] cechy" },
      { code: "LO I.1.8)", printed: "z[e] […] zjawiskami", act: "z […] zjawiskami" },
      { code: "2024 LO I.1.9)", printed: "ze zjawiskami", act: "zjawiskami […]" },
      { code: "2024 LO III.2.2)", printed: "za znajomością", act: "ze znajomością" },
      { code: "2024 SP I.1.11)", printed: "[jego] funkcję", act: "funkcje" },
      // Cut short without CKE's "[…]".
      { code: "I.5.", printed: "z literatury światowej", act: "z literatury […] światowej" },
      { code: "II.3.", printed: "sensów tekstów", act: "sensów […] tekstów" },
      { code: "2024 LO II.1.2)", printed: "wielokrotnie złożonych.", act: "wielokrotnie złożonych […]." },
      { code: "2024 LO III.2.4)", printed: "argumentacyjnym;", act: "argumentacyjnym […];" },
    ],
    layout: "liceum",
    misprinted: [
      // The aim is printed inside its area's heading.
      { slug: "matura-2023-05-pol-pp", tasks: ["16.1"], code: "II.", is: "II.3." },
      // Under "SP", though with the liceum's "Zdający".
      { slug: "matura-2024-05-pol-pp", tasks: ["11.2"], code: "LO I.1.11)", is: "SP I.1.11)" },
    ],
    byEye: [],
    // Both of its boxes hold for the one task (2026 basic, task 10).
    several: ["matura-2026-05-pol-pp 10"],
  },
  // The basic papers were linked at their import (14 Nov 2026) to a list of their own; the extended level's is "R".
  "matura-english": {
    syllabus: "matura-2023",
    subject: "english",
    papers: (slug) => /^matura-20\d\d-05-ang-pr$/.test(slug),
    edition: (slug) => (/-202[34]-/.test(slug) ? "2024 R " : "R "),
    acts: { "R ": "2024-1019", "2024 R ": "2022-1246" },
    quoted: [
      // CKE kept "Zdający" where the act of 2024 says "Uczeń".
      ...["R I.", "R II.", "R III.", "R IV.", "R V.", "R dział I."].map((code) => ({ code, printed: "Zdający", act: "Uczeń" })),
      // Cut short without CKE's "[…]", the same way in every year.
      ...["R I.", "R dział I.", "2024 R I.", "2024 R dział I."].map((code) => ({ code, printed: "ortograficznych)", act: "ortograficznych […]" })),
      ...["2024 R I.", "2024 R dział I."].map((code) => ({ code, printed: "leksykalnych, gramatycznych", act: "leksykalnych […] gramatycznych" })),
      { code: "2024 R II.2)", printed: "[..]", act: "[…]" },
      { code: "2024 R II.3)", printed: "nadawcy/autora tekstu", act: "nadawcy/autora wypowiedzi" },
      { code: "2024 R III.1)", printed: "myśl fragmentu", act: "myśl […] fragmentu" },
      { code: "2024 R V.4)", printed: "przestawia", act: "przedstawia" },
      { code: "R II.3)", printed: "nastawienia", act: "nastawienie" },
      { code: "R III.7)", printed: "wnioski z informacji", act: "wnioski wynikające z informacji" },
      // The paper of 2026 still prints these two in the words of the act of 2022.
      { code: "R V.6)", printed: "przedstawia i ustosunkowuje się do opinii […]", act: "przedstawia […] i ustosunkowuje się do […]" },
      { code: "R V.8)", printed: "argumenty za i przeciw danej tezie lub rozwiązaniu", act: "argumenty za […] i przeciw […]" },
    ],
    layout: "cells",
    // A digit for the Roman numeral: "1. Zdający posługuje się…".
    misprinted: ["2023", "2024", "2025", "2026"].map((year) => ({ slug: `matura-${year}-05-ang-pr`, tasks: [...(year === "2025" ? ["7.1", "7.2", "7.3", "7.4", "7.5", "7.6"] : []), "8", "9.1", "9.2", "9.3", "9.4"], code: "dział 1.", is: "dział I." })),
    byEye: [],
  },
  "e8-english": {
    syllabus: "e8",
    subject: "english",
    papers: (slug) => /^e8-20\d\d-\d\d-ang$/.test(slug),
    edition: (slug) => (/-20(19|20)-/.test(slug) ? "2017 " : /-202[12]-/.test(slug) ? "2022 " : /-202[34]-/.test(slug) ? "2024 " : ""),
    acts: { "": "2024-996", "2017 ": "2017-356", "2022 ": "2020-2314", "2024 ": "2022-1591" },
    // Cut short without CKE's "[…]", the same way in every year.
    quoted: [
      ...["", "2017 ", "2022 ", "2024 "].flatMap((edition) => [
        { code: `${edition}I.`, printed: "ortograficznych) […]", act: "ortograficznych […]" },
        { code: `${edition}dział I.`, printed: "ortograficznych) […]", act: "ortograficznych […]" },
      ]),
      { code: "dział VII.", printed: "pisanego w typowych", act: "pisanego […] w typowych" },
      { code: "2017 dział VII.", printed: "(np. e-mail)", act: "(np. […] e-mail […])" },
      { code: "2017 V.1)", printed: "ludzi, miejsca", act: "ludzi, […] miejsca" },
      { code: "2017 V.2)", printed: "[…] z teraźniejszości", act: "[…] teraźniejszości" },
      { code: "2024 V.3)", printed: "[…] uzyskuje informacje i wyjaśnienia.", act: "uzyskuje […] informacje i wyjaśnienia […]." },
    ],
    layout: "cells",
    misprinted: [],
    // Dz.U. 2020 poz. 2314, pp. 30-31: the pages have no text layer.
    byEye: [
      ...["2022 II.5)", "2022 dział III.", "2022 III.1)", "2022 III.2)", "2022 III.3)", "2022 III.4)", "2022 III.5)", "2022 dział IV.", "2022 IV.1)", "2022 IV.2)", "2022 IV.3)", "2022 IV.4)", "2022 IV.6)"],
      ...["2022 IV.7)", "2022 dział V.", "2022 V.3)", "2022 V.4)", "2022 V.5)", "2022 V.8)", "2022 V.9)", "2022 V.10)", "2022 V.12)", "2022 V.13)", "2022 V.14)", "2022 dział VI.", "2022 VI.2)", "2022 VI.3)"],
    ],
  },
};

const [name, mode] = process.argv.slice(2);
const group = GROUPS[name ?? ""];
if (!group || (mode && mode !== "--write" && mode !== "--verify")) {
  console.error(`usage: node scripts/cke/requirements.mts <${Object.keys(GROUPS).join(" | ")}> [--write | --verify]`);
  process.exit(2);
}
let failures = 0;
const check = (ok: boolean, what: string, list: string[] = []) => {
  console.log(`${ok ? "ok    " : "FAILED"} ${what}${ok ? "" : list.map((line) => `\n         ${line}`).join("")}`);
  if (!ok) failures += 1;
};

// ── Comparing texts ──────────────────────────────────────────────────

/** KaTeX as the page's text layer would give it: no commands, braces or carets. */
const flat = (text: string) =>
  text.replace(/\$([^$]*)\$/g, (_, math: string) =>
    math
      .replace(/\\operatorname\{(\w+)\}/g, "$1")
      .replace(/\\(sin|cos)\b/g, "$1")
      .replace(/\\(alpha|gamma|cdot|ge)\b/g, (_whole, word: string) => ({ alpha: "α", gamma: "γ", cdot: "⋅", ge: "≥" })[word]!)
      .replace(/\\sqrt\b/g, "√")
      .replace(/\\frac\b|[{}^\\]/g, ""),
  );
/** Letters, digits and signs only: spaces, line breaks, every dash and a closing mark don't count. */
const plain = (text: string) => flat(text).normalize("NFKC").replace(/[\s\u00ad\ufeff\ufffc]/g, "").replace(/·/g, "⋅").replace(/[-−–‐‑]/g, "").replace(/[;.,]+$/, "");
/** The parts CKE kept of a shortened text. */
const parts = (text: string) => text.split(/\[(?:…|\.\.\.)\]/).map((part) => plain(part).replace(/^[;.,]+/, "")).filter(Boolean);
/** Whether every printed part stands in the full text, in order; a text printed without a cut must be the whole of it. */
function quotes(printed: string, full: string) {
  const whole = plain(full);
  const list = parts(printed);
  // CKE leaves out the act's examples in brackets without marking the cut.
  if (!/\[(…|\.\.\.)\]/.test(printed) && list[0] !== whole && !whole.startsWith(`${list[0]}.`) && !whole.startsWith(`${list[0]}(np.`)) return false;
  let at = 0;
  return list.every((part) => {
    const found = whole.indexOf(part, at);
    at = found + part.length;
    return found >= 0;
  });
}

// ── Reading the papers ───────────────────────────────────────────────

const ROMAN = "(X{0,2}(?:IX|IV|V?I{0,3}))";
const pageText = (folder: string) =>
  readdirSync(folder)
    .filter((file) => /^page-\d+\.txt$/.test(file))
    .sort()
    .map((file) => ({ page: Number(/\d+/.exec(file)![0]), lines: readFileSync(join(folder, file), "utf8").split("\n").map((line) => line.trim()) }));

/** The "Wymaganie ogólne / szczegółowe" box under each task. */
function blocks(slug: string): Block[] {
  const { pages } = paperPaths(slug);
  const found: Block[] = [];
  let task = "";
  let open = false;
  for (const { page, lines } of pageText(existsSync(pages("zasady")) ? pages("zasady") : pages("arkusz"))) {
    for (const line of lines) {
      const heading = /^Zadanie (\d+(?:\.\d+)*)\.? ?\(0[–-]\d+\)/.exec(line);
      if (heading) [task, open] = [heading[1], false];
      if (/^Wymagani[ea] ogóln/.test(line) && task) {
        found.push({ task, page, lines: [] });
        open = true;
      } else if (open && /^(Zasady oceniania|Rozwiązanie|Przykładowe|Zadanie \d)/.test(line)) open = false;
      else if (open && line && !/^(Strona \d+ z \d+|Egzamin maturalny z|Materiał dodatkowy|Informator o|\d* ?Informator)/.test(line)) found.at(-1)!.lines.push(line);
    }
  }
  return found;
}

/** A box's codes with the text printed beside them; null when a line fits nowhere. */
function parse(lines: string[]): Printed[] | null {
  const aims: Printed[] = [];
  const specific: Printed[] = [];
  let side: "aims" | "specific" = "aims";
  let section = "";
  let current: Printed | null = null;
  const add = (list: Printed[], code: string, text: string) => list.push((current = { code, text }));
  for (const line of lines) {
    let m: RegExpExecArray | null;
    if (/^Wymagani[ea] szczeg/.test(line) || /^(Zdający|Uczeń) ?:$/.test(line)) {
      [side, section, current] = ["specific", "", null];
    } else if ((m = new RegExp(`^${ROMAN}\\. .*(?:Zdający|Uczeń) ?:$`).exec(line)) && m[1]) {
      [side, section, current] = ["specific", m[1], null];
    } else if (side === "aims" && (m = new RegExp(`^${ROMAN}\\. (.*)`).exec(line)) && m[1]) {
      section = m[1];
      add(aims, `${section}.`, m[2]);
    } else if (side === "aims" && section && (m = /^(\d)[.)] (.*)/.exec(line))) add(aims, `${section}.${m[1]}.`, m[2]);
    else if (side === "specific" && (m = new RegExp(`^${ROMAN}\\.? ?(R?\\d+)\\)\\.? ?(.*)`).exec(line)) && m[1]) add(specific, `${m[1]}.${m[2]})`, m[3]);
    else if (side === "specific" && (m = new RegExp(`^(${ROMAN}(?:\\.R)?)\\) (.*)`).exec(line)) && m[2]) add(specific, `${m[1]})`, m[3]);
    else if (side === "specific" && section && (m = /^(R?\d+)\) (.*)/.exec(line))) add(specific, `${section}.${m[1]})`, m[2]);
    else if (current) (current as Printed).text += ` ${line}`;
    else return null;
  }
  // A drawing beside the box leaves its labels after a picture mark.
  for (const item of [...aims, ...specific]) item.text = item.text.split("\ufffc")[0].trim();
  // An aim's heading goes without saying when one of its points is printed.
  const said = aims.filter((aim) => !aims.some((other) => other !== aim && other.code.startsWith(aim.code)));
  return said.length && specific.length ? [...said, ...specific] : null;
}

type Line = { text: string; x: number; y: number };
/** The same box read by place: each line belongs to the heading above it and to its column. */
function columns(slug: string): Array<Block & { printed: Printed[] | null }> {
  const found: Array<Block & { aims: string[]; specific: string[] }> = [];
  let task = "";
  let box: (typeof found)[number] | null = null;
  let four = false;
  for (const { page, lines } of JSON.parse(readFileSync(join(paperPaths(slug).pages("zasady"), "pages.json"), "utf8")) as Array<{ page: number; lines: Line[] }>) {
    for (const { text, x, y } of [...lines].sort((a, b) => Math.round(a.y) - Math.round(b.y) || a.x - b.x)) {
      const heading = /^Zadanie (\d+(?:\.\d+)*)\.? ?\(0[–−-]\d+\)/.exec(text);
      if (heading) [task, box] = [heading[1], null];
      else if (/^(Podstawa programowa 2012|Wymagania egzaminacyjne 20)/.test(text)) {
        found.push((box = { task, page, lines: [], aims: [], specific: [] }));
        four = text.startsWith("Podstawa");
      } else if (/^(Zasady oceniania|Rozwiązanie|Przykładow)/.test(text)) box = null;
      else if (box && y > 60 && y < 760 && !/^(Podstawa programowa|Wymagani[ea]( |$)|szczegółowe|Strona )/.test(text)) {
        // Four columns: 2012's two, then 2017's two. Otherwise two.
        if (!four) (x < 290 ? box.aims : box.specific).push(text);
        else if (x >= 285) (x < 405 ? box.aims : box.specific).push(text);
        if (!four || x >= 285) box.lines.push(text);
      }
    }
  }
  return found.map((own) => {
    const printed: Printed[] = [];
    const aims: Printed[] = [];
    const point = (lines: string[], sign: "." | ")") => {
      let years = four ? "VII–VIII " : "";
      let section = "";
      let current: Printed | null = null;
      for (const line of lines) {
        const school = /^(?:klasy )?(IV|VII)(?:[–-]| i )(VI|VIII)$/i.exec(line);
        const head = school ? null : new RegExp(`^${ROMAN}\\. (.*)`).exec(line);
        const item = (sign === "." ? /^(\d+)\. (.*)/ : /^(\d+)\) (.*)/).exec(line);
        if (school) [years, section, current] = [`${school[1]}–${school[2]} `, "", null];
        else if (head?.[1]) {
          [section, current] = [head[1], { code: `${head[1]}.`, text: head[2] }];
          if (sign === ".") aims.push(current);
        }
        else if (item && section) printed.push((current = { code: `${sign === ")" ? years : ""}${section}.${item[1]}${sign}`, text: item[2] }));
        else if (current) current.text += ` ${line}`;
        else return false;
      }
      // An aim printed without any of its points stands for itself.
      if (sign === ".") printed.push(...aims.filter((aim) => !printed.some((row) => row.code.startsWith(aim.code))));
      return printed.some((row) => row.code.endsWith(sign));
    };
    const whole = point(own.aims, ".") && point(own.specific, ")");
    return { ...own, printed: whole ? printed : null };
  });
}

/** Polish: a numbered part is printed without its area ("2. Odbiór tekstów kultury"), which its name settles. */
const AREAS: Record<string, string> = {
  "Czytanie utworów literackich": "I",
  "Odbiór tekstów kultury": "I",
  "Gramatyka języka polskiego": "II",
  "Zróżnicowanie języka": "II",
  "Komunikacja językowa i kultura języka": "II",
  "Ortografia i interpunkcja": "II",
  "Elementy retoryki": "III",
  "Mówienie i pisanie": "III",
  "[…] Pisanie": "III",
};
/** The Polish boxes, read by place. Set books printed among the requirements have no code and are passed over. */
function areas(slug: string): Array<Block & { printed: Printed[] | null }> {
  const found: Array<Block & { aims: string[]; specific: string[]; four: boolean }> = [];
  let box: (typeof found)[number] | null = null;
  let task = "";
  let fresh = false;
  for (const { page, width, height, lines } of JSON.parse(readFileSync(join(paperPaths(slug).pages("zasady"), "pages.json"), "utf8")) as Array<{ page: number; width: number; height: number; lines: Line[] }>) {
    for (const { text, x, y } of [...lines].sort((a, b) => Math.round(a.y) - Math.round(b.y) || a.x - b.x)) {
      if (y < 60 || y > height - 50) continue;
      const heading = /^Zadanie (\d+(?:\.\d+)*)\.? ?\(0[–−-]\d+\)/.exec(text);
      const start = /^(Podstawa programowa 2012|Wymagania egzaminacyjne 20|Wymagania określone)/.test(text);
      if (heading) [task, box, fresh] = [heading[1], null, true];
      else if (/^(Zasady oceniania|Rozwiązani|Przykładow|Schemat|\d+\.\d+\. ?\(0)/.test(text)) box = null;
      else if (fresh && (start || /^Wymagani[ea] ogólne/.test(text))) {
        found.push((box = { task, page, lines: [], aims: [], specific: [], four: text.startsWith("Podstawa") }));
        fresh = false;
      } else if (box && !start && !/^(Podstawa programowa|Wymagani[ea]( |$)|szczegółowe$|Strona )/.test(text)) {
        // Four columns: 2012's two, then 2017's two, on a wide or an upright page. Otherwise two.
        const [from, middle] = !box.four ? [0, 290] : width > height ? [415, 590] : [300, 412];
        if (x >= from) (x < middle ? box.aims : box.specific).push(text);
        if (x >= from) box.lines.push(text);
      }
    }
  }
  return found.map((own) => {
    const general: Printed[] = [];
    let area = "";
    let current: Printed | null = null;
    let lost = false;
    for (const line of own.aims) {
      const head = new RegExp(`^${ROMAN}\\.(?: (.*))?$`).exec(line);
      const item = /^(\d)\. ?(\D.*)/.exec(line);
      if (head?.[1]) general.push((current = { code: `${(area = head[1])}.`, text: head[2] ?? "" }));
      else if (item && area) general.push((current = { code: `${area}.${item[1]}.`, text: item[2] }));
      else if (current) current.text += ` ${line}`;
      else lost = true;
    }
    const specific: Array<Printed & { part: Printed | null }> = [];
    let years = own.four ? "VII–VIII " : "";
    let part: Printed | null = null;
    current = null;
    for (const line of own.specific) {
      const school = /^klasy (IV|VII)(?:[–-]| i )(VI|VIII):?$/i.exec(line);
      const head = new RegExp(`^${ROMAN}\\.(?: (.*))?$`).exec(line);
      const section = /^(\d)\. ?(\D.*)/.exec(line);
      const item = /^(\d+)\) ?(.*)/.exec(line);
      if (school) [years, part, current] = [`${school[1]}–${school[2]} `, null, null];
      else if (/^(Lektur[ay] |Lektur[ay]$|Zna lektury)/.test(line)) current = { code: "", text: "" };
      else if (head?.[1]) part = current = { code: `${years}${head[1]}.`, text: head[2] ?? "" };
      else if (section) part = current = { code: `${years}?.${section[1]}.`, text: section[2] };
      else if (item && part) {
        const point = { code: item[1], text: item[2], part };
        specific.push(point);
        current = point;
      }
      else if (current) current.text += ` ${line}`;
      else lost = true;
      // A part without any point under it: another kind of text stands in this column.
      if (section && !Object.keys(AREAS).some((name) => name.startsWith(section[2].replace(/\.? ?(Uczeń:?)?$/, "")))) specific.push(Object.assign(current!, { part: null }));
    }
    const said = general.filter((aim) => !general.some((other) => other !== aim && other.code.startsWith(aim.code)));
    const points = specific.map((item) => {
      if (!item.part) return { code: item.code, text: item.text };
      const named = AREAS[item.part.text.trim().replace(/\.? ?Uczeń ?:?$/, "").replace(/\.$/, "")];
      return { code: `${named ? item.part.code.replace("?", named) : item.part.code}${item.code})`, text: item.text };
    });
    return { ...own, printed: !lost && said.length && (own.aims.length || points.length) ? [...said, ...points] : null };
  });
}

/** The Matura's Polish boxes, read by place: the liceum's requirements (LO), and after "SP" the primary school's, until a
 *  part says "Zdający" again. The essay has a document of its own and no heading; it is the paper's last task. */
function liceum(slug: string, numbers: string[]): Array<Block & { printed: Printed[] | null }> {
  const found: Array<Block & { aims: string[]; specific: string[] }> = [];
  for (const document of ["zasady-1", "zasady-2", "zasady"]) {
    const file = join(paperPaths(slug).pages(document), "pages.json");
    if (!existsSync(file)) continue;
    let task = document === "zasady-1" ? "" : numbers.at(-1)!;
    let box: (typeof found)[number] | null = null;
    for (const { page, height, lines } of JSON.parse(readFileSync(file, "utf8")) as Array<{ page: number; height: number; lines: Line[] }>) {
      for (const { text, x, y } of [...lines].sort((a, b) => Math.round(a.y) - Math.round(b.y) || a.x - b.x)) {
        if (y < 60 || y > height - 50) continue;
        // The footnote that names the act ends the page.
        if (/^\d ?Rozporządzenie /.test(text)) break;
        const heading = /^Zadanie (\d+(?:\.\d+)*)\.? ?\(0[–−-]\d+\)/.exec(text);
        if (heading) [task, box] = [heading[1], null];
        else if (/^Wymagani[ea] ogóln/.test(text) && task) found.push((box = { task, page, document, lines: [], aims: [], specific: [] }));
        else if (/^(Zasady oceniania|Rozwiązani|Przykładow|Schemat|Kryteri|Uwaga|Wybierz jeden|\d+\.\d+\. ?\(0)/.test(text)) box = null;
        else if (box && !/^Wymagani[ea]( |$)/.test(text)) {
          (x < 290 ? box.aims : box.specific).push(text);
          box.lines.push(text);
        }
      }
    }
  }
  return found.map((own) => {
    const general: Printed[] = [];
    let area = "";
    let current: { text: string; code?: string; number?: string; level?: string; part?: unknown } | null = null;
    let lost = false;
    for (const line of own.aims) {
      const head = new RegExp(`^${ROMAN}\\. (.*)`).exec(line);
      const item = /^(\d)[.)] ?(\D.*)/.exec(line);
      if (head?.[1]) general.push((current = { code: `${(area = head[1])}.`, text: head[2] }) as Printed);
      else if (item && area) general.push((current = { code: `${area}.${item[1]}.`, text: item[2] }) as Printed);
      else if (current) current.text += ` ${line}`;
      else lost = true;
    }
    type Part = { text: string; number: string; area: string; school: string };
    const specific: Array<{ text: string; number: string; level: string; part: Part }> = [];
    let part: Part | null = null;
    let school = "";
    let level = "";
    [area, current] = ["", null];
    for (const line of own.specific) {
      // "SP, klasy VI–VI" is CKE's slip for IV–VI (2026 basic, task 5).
      const years = /^SP(?:, kl(?:\.|asy) (IV|VII|VI)(?:[–-]| i )(VI|VIII))?$/.exec(line);
      const scope = /^Zakres (podstawowy|rozszerzony)$/.exec(line);
      const head = new RegExp(`^${ROMAN}\\. (.*)`).exec(line);
      const section = /^(\d)\. ?(\D.*)/.exec(line);
      const item = /^(\d+)\) ?(.*)/.exec(line);
      if (years) [school, part, current] = [years[1] ? `SP ${years[1] === "VI" ? "IV" : years[1]}–${years[2]}` : "SP", null, null];
      else if (scope) [level, current] = [scope[1] === "rozszerzony" ? "R" : "", null];
      else if (head?.[1]) [part, current, level] = [...Array<Part>(2).fill({ text: head[2], number: "", area: (area = head[1]), school }), ""] as [Part, Part, string];
      else if (section) [part, current, level] = [...Array<Part>(2).fill({ text: section[2], number: section[1], area, school }), ""] as [Part, Part, string];
      else if (item && part) specific.push((current = { number: item[1], text: item[2], level, part }) as (typeof specific)[number]);
      else if (current) current.text += ` ${line}`;
      else lost = true;
    }
    const said = general.filter((aim) => !general.some((other) => other !== aim && other.code.startsWith(aim.code)));
    const points = specific.map((item) => {
      const title = item.part.text.replace(/\.? ?(Zdający|Uczeń) ?:?$/, "").replace(/\.$/, "");
      const named = item.part.number ? AREAS[title] : title === "Samokształcenie" ? item.part.area : undefined;
      if (!named) lost = true;
      const whose = item.part.school && !/Zdający ?:?$/.test(item.part.text) ? item.part.school : "LO";
      return { code: `${whose} ${named}.${item.part.number && `${item.part.number}.`}${item.level}${item.number})`, text: item.text };
    });
    return { ...own, printed: !lost && said.length && points.length ? [...said, ...points] : null };
  });
}

type Cell = { x0: number; y0: number; x1: number; y1: number; text: string };
/** The English tables, from their ruled lines (scripts/cke/table-cells.mts): a requirement's cell holds for every task beside it. */
function cells(slug: string, numbers: string[]): Array<Block & { printed: Printed[] | null }> {
  const file = join(paperPaths(slug).pages("zasady"), "cells.json");
  if (!existsSync(file)) throw new Error(`${slug}: run scripts/cke/table-cells.mts first`);
  const rows: Array<Block & { printed: Printed[] | null }> = [];
  let sides: Array<[number, number]> = [];
  let left = 0;
  const claimed = new Set<Cell>();
  for (const { page, cells: all } of JSON.parse(readFileSync(file, "utf8")) as Array<{ page: number; cells: Cell[] }>) {
    for (const cell of all) {
      if (/^(Zadanie|Zad\.)$/.test(cell.text)) {
        const head = all.filter((other) => other !== cell && other.y0 > cell.y0 - 2 && other.y1 < cell.y1 + 2);
        // Where 2012's curriculum stands beside 2017's, only the latter is read.
        const from = head.find((other) => other.text.replace(/\s+/g, " ").startsWith("Podstawa programowa 2017"))?.x0 ?? 0;
        const own = ["ogóln", "szczeg"].map((word) => head.find((other) => other.x0 > from - 2 && new RegExp(`^Wymagani[ea]\\s${word}`).test(other.text)));
        [sides, left] = [own.every(Boolean) ? own.map((other) => [other!.x0, other!.x1]) : [], cell.x0];
        continue;
      }
      const task = /^(\d+(?:\.\d+)?)\.?$/.exec(cell.text)?.[1];
      if (!sides.length || !task || Math.abs(cell.x0 - left) > 2) continue;
      // Every requirement beside the task: one cell shared with its neighbours, or several of its own.
      const [aims, specific] = sides.map(([x0, x1]) => all.filter((other) => other.y0 < cell.y1 - 3 && other.y1 > cell.y0 + 3 && other.x0 > x0 - 3 && other.x1 < x1 + 3));
      // Further down, the marking table of the long answer has numbers in the same place.
      if (![...aims, ...specific].some((other) => points(other.text, true))) continue;
      for (const other of [...aims, ...specific]) claimed.add(other);
      const lists = [...aims.map((other) => points(other.text, false)), ...specific.map((other) => points(other.text, true))];
      rows.push({ task, page, lines: [...aims, ...specific].flatMap((other) => other.text.split("\n")), printed: aims.length && specific.length && lists.every((list) => list?.length) ? lists.flatMap((list) => list!) : null });
    }
    // A table broken by the page's end goes on without its task's number.
    const loose = all.filter((cell) => !claimed.has(cell) && sides.some(([x0, x1]) => cell.x0 > x0 - 3 && cell.x1 < x1 + 3) && points(cell.text, true));
    const last = rows.at(-1);
    if (loose.length && (last?.page !== page - 1 || all.some((cell) => /^(Zadanie|Zad\.)$/.test(cell.text) && cell.y0 < loose[0].y0))) throw new Error(`${slug}, p. ${page}: a requirement stands beside no task: ${loose[0].text}`);
    for (const cell of loose) {
      last!.lines.push(...cell.text.split("\n"));
      last!.printed?.push(...points(cell.text, cell.x0 > sides[1][0] - 3)!);
    }
  }
  rows.push(...essay(slug));
  // A task stored whole takes what is printed beside each of its parts; one table may run over two pages.
  return numbers.flatMap((number) => {
    const own = rows.filter((row) => row.task === number);
    const parts = own.length ? own : rows.filter((row) => row.task.startsWith(`${number}.`));
    if (parts.length < 2) return parts.map((row) => ({ ...row, task: number }));
    return [{ task: number, page: parts[0].page, lines: parts.flatMap((row) => row.lines), printed: parts.every((row) => row.printed) ? parts.flatMap((row) => row.printed!) : null }];
  });
}
/** The extended papers' essay: its requirements stand in plain lines, with a list for each of the two forms to choose from. */
function essay(slug: string): Array<Block & { printed: Printed[] | null }> {
  const found: Array<{ page: number; aims: string[]; specific: string[] }> = [];
  let side: "aims" | "specific" | "" = "";
  let [open, y0] = [false, 0];
  for (const { page, height, lines } of JSON.parse(readFileSync(join(paperPaths(slug).pages("zasady"), "pages.json"), "utf8")) as Array<{ page: number; height: number; lines: Line[] }>) {
    for (const { text, y } of [...lines].sort((a, b) => Math.round(a.y) - Math.round(b.y) || a.x - b.x)) {
      if (y < 60 || y > height - 50) continue;
      if (/^Zadanie \d+\./.test(text)) [open, side] = [/^Zadanie 10\./.test(text), ""];
      else if (open && /^(Ogólne wymagania|Wymagania ogólne)/.test(text)) {
        found.push({ page, aims: [], specific: [] });
        side = "aims";
      } else if (side && /^(Szczegółowe wymagania|Wymagania szczegółowe)/.test(text)) side = "specific";
      else if (/^Każda wypowiedź jest oceniana/.test(text)) [open, side] = [false, ""];
      else if (side) {
        const own = found.at(-1)![side];
        // A code and its text are two pieces of one line.
        if (own.length && Math.abs(y - y0) < 2) own.push(`${own.pop()} ${text}`);
        else own.push(text);
        y0 = y;
      }
    }
  }
  return found.map(({ page, aims, specific }) => {
    const lists = [points(aims.join("\n"), false), points(specific.join("\n"), true)];
    return { task: "10", page, lines: [...aims, ...specific], printed: lists.every((list) => list?.length) ? lists.flatMap((list) => list!) : null };
  });
}
/** One cell: "II.5) Uczeń znajduje…", "I. Uczeń posługuje się…", or a section with its points ("IV. Uczeń tworzy…: 1) opisuje…"). */
function points(text: string, specific: boolean): Printed[] | null {
  const found: Printed[] = [];
  let section = "";
  for (const line of text.split("\n")) {
    const point = new RegExp(`^${ROMAN}\\. ?(\\d+)[.)] (?:(?:Uczeń|Zdający)(?: |$))?(.*)`).exec(line);
    const head = new RegExp(`^(?:${ROMAN}|(1))\\. (.*)`).exec(line);
    const item = /^(\d+)[.)] (.*)/.exec(line);
    if (point?.[1]) found.push({ code: `${point[1]}.${point[2]})`, text: point[3] });
    else if (head?.[1] || (head?.[2] && /^(Uczeń|Zdający) /.test(head[3]))) {
      section = head[1] || head[2];
      found.push({ code: `${specific ? "dział " : ""}${section}.`, text: head[3] });
    } else if (item && section && specific) {
      found.push({ code: `${section}.${item[1]})`, text: item[2] });
      for (const row of found) if (row.code === `dział ${section}.`) Object.assign(row, { implied: true, text: row.text.replace(/:$/, "") });
    } else if (found.length) found.at(-1)!.text += ` ${line}`;
    else return null;
  }
  return found;
}

const texts = JSON.parse(readFileSync(new URL(`./requirements/${name}.json`, import.meta.url), "utf8")) as Requirement[];
const byCode = new Map(texts.map((row) => [row.code, row]));
check(byCode.size === texts.length && texts.every((row) => !row.parent || byCode.has(row.parent)), `${texts.length} requirements in the list, each code once, each parent in it`);

const slugs = CATALOG.map((paper) => paper.slug).filter((slug) => group.papers(slug) && existsSync(paperPaths(slug).transcription));
const papers = new Map(slugs.map((slug) => [slug, JSON.parse(readFileSync(paperPaths(slug).transcription, "utf8")) as Transcription]));
const read: Read[] = [];
const without: string[] = [];
const misquoted: string[] = [];
for (const [slug, paper] of papers) {
  const edition = group.edition(slug);
  const boxes = group.layout === "columns" ? columns(slug) : group.layout === "areas" ? areas(slug) : group.layout === "cells" || group.layout === "liceum" ? (group.layout === "cells" ? cells : liceum)(slug, paper.tasks.map((task) => task.number)) : blocks(slug).map((box) => ({ ...box, printed: parse(box.lines) }));
  for (const { number } of paper.tasks) {
    // A box printed for a whole task holds for each of its parts.
    const all = boxes.filter((box) => box.task === (boxes.some((other) => other.task === number) ? number : number.split(".")[0]));
    const own = group.several?.includes(`${slug} ${number}`) && all.every((box) => box.printed) ? [{ ...all[0], lines: all.flatMap((box) => box.lines), printed: all.flatMap((box) => box.printed!) }] : all;
    const misprint = (code: string) => group.misprinted.find((row) => row.slug === slug && row.code === code && row.tasks.includes(number));
    const printed = (own.length === 1 && own[0].printed?.filter(({ code }) => !misprint(code) || misprint(code)!.is).map((row) => ({ ...row, code: misprint(row.code)?.is ?? row.code }))) || null;
    if (!printed) {
      without.push(`${slug} ${number}: ${own.length ? (own.length > 1 ? "two boxes with this number" : own[0].lines.length || group.layout === "text" ? "the box can't be read with certainty" : "CKE filled in only the curriculum of 2012, which no longer holds") : "no box printed"}`);
      continue;
    }
    // An edition's own text of a code goes before the one all editions share.
    const codes = printed.map(({ code }) => (byCode.has(edition + code) ? edition + code : code));
    const wrong = printed.flatMap(({ text }, at) => {
      const full = byCode.get(codes[at]);
      if (!full || (edition && codes[at] === printed[at].code && /\)$/.test(codes[at]))) return [`${slug} ${number}, p. ${own[0].page}: ${edition}${printed[at].code} isn't in the list`];
      const quote = group.quoted.filter((row) => row.code === codes[at]).reduce((all, row) => all.replace(row.printed, row.act), text);
      return quotes(quote, full.description) ? [] : [`${slug} ${number}, p. ${own[0].page}: ${codes[at]} is printed as "${text}"`];
    });
    if (wrong.length) {
      misquoted.push(...wrong);
      without.push(`${slug} ${number}: its printed text doesn't match the code's text`);
    } else read.push({ slug, task: number, page: own[0].page, document: own[0].document, printed, codes: [...new Set(codes.filter((_, at) => !printed[at].implied))] });
  }
}
const total = [...papers.values()].reduce((sum, paper) => sum + paper.tasks.length, 0);
check(read.length + without.length === total, `${total} tasks in ${papers.size} papers: ${read.length} with requirements, ${without.length} without`);
console.log(`       printed differently from the list: ${group.quoted.map((row) => `${row.code} "${row.printed}" for "${row.act}"`).join("; ")}`);
check(!misquoted.length, "every text printed under a task stands in its code's full text", misquoted);
for (const row of group.misprinted) console.log(`       ${row.is ? `linked to ${row.is}, whose text it prints` : "left out, it prints another requirement's text"}: ${row.code} in ${row.slug}, task ${row.tasks.join(", ")}`);
if (without.length) console.log(`tasks without a requirement:\n  ${without.join("\n  ")}`);

// ── The list against the acts ────────────────────────────────────────

const used = new Set(read.flatMap((row) => row.codes));
for (const code of [...used]) if (byCode.get(code)?.parent) used.add(byCode.get(code)!.parent!);
check(texts.every((row) => used.has(row.code)), "the list holds no code that no task uses", texts.filter((row) => !used.has(row.code)).map((row) => row.code));

const editions = [...new Set(slugs.map(group.edition))].sort((a, b) => b.length - a.length);
const editionOf = (code: string) => editions.find((edition) => code.startsWith(edition)) ?? "";
const actText = new Map(
  Object.entries(group.acts).map(([edition, acts]) => [edition, [acts].flat().map((name) => {
    const [act, pages = "pages"] = name.split("/");
    const folder = join(CACHE_ROOT, "regulations", act);
    const source = JSON.parse(readFileSync(join(folder, "source.json"), "utf8")) as { sha256: string };
    check(createHash("sha256").update(readFileSync(join(folder, "act.pdf"))).digest("hex") === source.sha256, `act ${act} is the file that was downloaded`);
    const lines = pageText(join(folder, pages)).flatMap((page) => page.lines).filter((line) => !/^(– )?\d+( –)?$|^(Strona \d+ z \d+)?Dziennik Ustaw/.test(line));
    // The text layer gathers the list's numbers at the start of a line ("3) 4) wyłącza…").
    return plain(lines.map((line) => line.replace(/^(?:\d+[.)] )+/, "")).join(" "));
  }).join("\n")] as const),
);
/** A paper's whole text layer, for the section headings. */
const raw = new Map<string, string>();
function rawText(slug: string) {
  if (!raw.has(slug)) {
    const { pages } = paperPaths(slug);
    raw.set(slug, plain(pageText(existsSync(pages("zasady")) ? pages("zasady") : pages("arkusz")).flatMap((page) => page.lines).join(" ")));
  }
  return raw.get(slug)!;
}
const missing: string[] = [];
const formulas: string[] = [];
for (const row of texts) {
  const act = actText.get(editionOf(row.code));
  if (!act) {
    // Headings aren't kept apart when a box is read by columns; they are compared with the raw page text.
    const own = read.filter((task) => task.codes.includes(row.code)).some((task) => task.printed.some((item) => row.code.endsWith(item.code) && plain(item.text) === plain(row.description)));
    const heading = !row.parent && slugs.filter((slug) => group.edition(slug) === editionOf(row.code) || !editionOf(row.code)).some((slug) => rawText(slug).includes(plain(row.description)));
    if (!own && !heading) (group.byEye.includes(row.code) || row.description.includes("\\frac") ? formulas : missing).push(row.code);
    continue;
  }
  if (act.includes(plain(row.description))) continue;
  // A section is named by its area and its own name, which stand on two lines of the act.
  if (!row.parent && row.description.split(/(?<=\.) /).every((name) => act.toLowerCase().includes(plain(name).toLowerCase()))) continue;
  // The words around the formulas and the list's letters must still be there; the formulas themselves were read by eye.
  const words = row.description.split(/\$[^$]*\$|(?<=\s)[ab]\)\s/).map((part) => plain(part).replace(/^[;.,]+/, "")).filter((part) => part.length > 1);
  (group.byEye.includes(row.code) || (words.length && words.every((part) => act.includes(part))) ? formulas : missing).push(row.code);
}
check(!missing.length, `${texts.length - formulas.length - missing.length} texts stand word for word in their document`, missing);
console.log(`       ${formulas.length} more match in every word, their formulas or letters read by eye: ${formulas.join(", ")}`);

// ── The database ─────────────────────────────────────────────────────

const db = devClient();
const must = <R extends { data: unknown; error: { message: string } | null }>({ data, error }: R, what: string): NonNullable<R["data"]> => {
  if (error || data === null || data === undefined) throw new Error(`${what}: ${error?.message ?? "no data"}`);
  return data as NonNullable<R["data"]>;
};
const syllabusId = must(await db.from("syllabus_versions").select("id").eq("code", group.syllabus).single(), "syllabus").id;
const subjectId = must(await db.from("subjects").select("id").eq("code", group.subject).single(), "subject").id;
async function stored() {
  const rows = must(await db.from("requirements").select("id, code, description, parent_id").eq("syllabus_version_id", syllabusId).eq("subject_id", subjectId).limit(1000), "requirements");
  const codeOf = new Map(rows.map((row) => [row.id, row.code]));
  const tasks = new Map<string, { id: string; codes: string[] }>();
  for (const slug of slugs) {
    const paper = must(await db.from("papers").select("id").eq("slug", slug).single(), slug);
    const list = must(await db.from("tasks").select("id, number, task_requirements(requirement_id)").eq("paper_id", paper.id), `${slug} tasks`);
    for (const task of list) tasks.set(`${slug} ${task.number}`, { id: task.id, codes: task.task_requirements.map((link) => codeOf.get(link.requirement_id) ?? "another list's requirement") });
  }
  return { rows, codeOf, tasks };
}
const same = (a: string[], b: string[]) => [...a].sort().join("|") === [...b].sort().join("|");
let now = await stored();
/** Codes stored earlier with another closing mark: the text each keeps. */
const kept = new Map(
  now.rows.flatMap((row) => {
    const own = byCode.get(row.code);
    return own && own.description !== row.description && plain(own.description) === plain(row.description) ? [[row.code, row.description] as const] : [];
  }),
);
const texted = (row: Requirement) => kept.get(row.code) ?? row.description;
if (kept.size) console.log(`       stored before with another closing mark, and left so: ${[...kept.keys()].join(", ")}`);
const conflicts = [
  ...now.rows.flatMap((row) => {
    const own = byCode.get(row.code);
    return own && (texted(own) !== row.description || (own.parent ?? "") !== (row.parent_id ? (now.codeOf.get(row.parent_id) ?? "") : "")) ? [`${row.code}: stored as "${row.description}"`] : [];
  }),
  ...read.flatMap((row) => {
    const task = now.tasks.get(`${row.slug} ${row.task}`);
    return !task ? [`${row.slug} ${row.task}: not in the database`] : task.codes.length && !same(task.codes, row.codes) ? [`${row.slug} ${row.task}: already linked to ${task.codes.join(", ")}`] : [];
  }),
];
check(!conflicts.length, "no stored requirement or link says something else", conflicts);

if (mode === "--write") {
  if (failures) {
    console.error("\nnothing written");
    process.exit(1);
  }
  const ids = new Map(now.rows.map((row) => [row.code, row.id]));
  // Sections and headings first, so the rest can point at them.
  for (const children of [false, true]) {
    const rows = texts.filter((row) => Boolean(row.parent) === children && !ids.has(row.code)).map((row) => ({ syllabus_version_id: syllabusId, subject_id: subjectId, code: row.code, description: row.description, parent_id: row.parent ? ids.get(row.parent)! : null }));
    if (rows.length) for (const row of must(await db.from("requirements").insert(rows).select("id, code"), "requirements")) ids.set(row.code, row.id);
  }
  const links = read.flatMap((row) => {
    const task = now.tasks.get(`${row.slug} ${row.task}`)!;
    return task.codes.length ? [] : row.codes.map((code) => ({ task_id: task.id, requirement_id: ids.get(code)! }));
  });
  for (let at = 0; at < links.length; at += 200) must(await db.from("task_requirements").insert(links.slice(at, at + 200)).select("task_id"), "links");
  // The same two lists in each transcription, so a later cke:import keeps them.
  for (const [slug, paper] of papers) {
    const file = paperPaths(slug).transcription;
    const before = readFileSync(file, "utf8");
    const indent = /^\{\n( +)/.exec(before)?.[1].length;
    const ending = /\n$/.test(before) ? "\n" : "";
    if (JSON.stringify(paper, null, indent) + ending !== before) throw new Error(`${file}: its layout would change, left alone`);
    const own = new Map(read.filter((row) => row.slug === slug).map((row) => [row.task, row.codes]));
    const codes = new Set([...own.values()].flat().flatMap((code) => [code, byCode.get(code)!.parent ?? code]));
    paper.requirements = texts.filter((row) => codes.has(row.code)).map((row) => ({ ...row, description: texted(row) })).map(({ code, description, parent }) => (parent ? { code, description, parent } : { code, description }));
    for (const task of paper.tasks) if (own.has(task.number)) task.requirements = own.get(task.number);
    writeFileSync(file, JSON.stringify(paper, null, indent) + ending);
  }
  console.log(`\nwritten: ${ids.size - now.rows.length} requirements, ${links.length} links`);
  now = await stored();
}

if (mode) {
  const at = new Map(now.rows.map((row) => [row.code, row]));
  check(texts.every((row) => at.get(row.code)?.description === texted(row)), `the database holds all ${texts.length} texts as listed`);
  const off = read.filter((row) => !same(now.tasks.get(`${row.slug} ${row.task}`)!.codes, row.codes)).map((row) => `${row.slug} ${row.task}`);
  check(!off.length, `each of the ${read.length} tasks is linked to what its own paper prints, ${read.reduce((sum, row) => sum + row.codes.length, 0)} links`, off);
  const blank = without.map((line) => line.split(":")[0]).filter((key) => now.tasks.get(key)?.codes.length);
  check(!blank.length, "a task left without a requirement has none", blank);
  const files = read.filter((row) => !same(papers.get(row.slug)!.tasks.find((task) => task.number === row.task)!.requirements ?? [], row.codes)).map((row) => `${row.slug} ${row.task}`);
  check(!files.length, "each paper.json lists the same", files);

  console.log("\n10 random tasks:");
  const left = [...read];
  for (let n = 0; n < 10 && left.length; n += 1) {
    const [row] = left.splice(Math.floor(Math.random() * left.length), 1);
    console.log(`\n${row.slug}, task ${row.task}, p. ${row.page} of the ${row.document ?? (existsSync(paperPaths(row.slug).pages("zasady")) ? "zasady" : "document")}`);
    for (const code of row.codes) console.log(`  ${code} ${byCode.get(code)!.description}\n      printed: ${row.printed.filter((item) => code.endsWith(item.code)).map((item) => item.text).join(" / ")}`);
  }
}
console.log(failures ? `\n${failures} failed` : "\nall good");
process.exit(failures ? 1 : 0);
