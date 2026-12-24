/*
 * Permission is always the app's own pane, never a question in the text (AI-core item 0, the user, 18 Dec 2026). The
 * instructions say so, and the model doesn't always listen, so the code guarantees it: the reply goes out a sentence at
 * a time (`SentenceGate`), and a sentence that asks for consent or offers one of the tutor's actions is held back. If
 * no tool opened the pane, the route makes one short step that must call the matching tool (route.dev.ts).
 *
 * Deliberately about the tutor's own actions only: a teaching question ("Ile to $2^3$?", "Jak ułożyć równanie?") has
 * none of their words in an asking form and always goes through.
 */

/** What needs the student's permission; each is one tool of the tutor's (tools.server.ts). */
export type AskKind = "history" | "training" | "roadmap" | "memory" | "course" | "simulation";

/** The tool that opens the pane for each kind. */
export const ASK_TOOL = { history: "request_history", training: "propose_training", roadmap: "propose_roadmap_change", memory: "save_memory", course: "propose_course", simulation: "propose_simulation" } as const satisfies Record<AskKind, string>;

/** Lower case, Polish letters and Markdown marks folded: "**Mogę** zajrzeć" → "moge zajrzec". */
const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l")
    .replace(/[*_`#>„”"]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** A practice exam by any of its names; "symulacja rozmowy" is an exercise in talking. */
const EXAM = "(symulacj\\w*\\b(?! (rozmow|dialog)\\w*)|probn\\w+ (egzamin|matur|arkusz)\\w*|(egzamin|matur|arkusz)\\w* probn\\w+|(mock|practice) exams?|exam simulations?)";

/** The thing each action is about. */
const OBJECT: Array<[AskKind, RegExp]> = [
  ["history", /\b(histori\w* (two[ji]\w* )?(nauki|uczenia|odpowiedzi|wynikow)|(do|w|na) (two[ji]\w* )?histori\w*|two[ji]\w* (ostatni\w* )?(wynik|bled|postep|statystyk|odpowiedzi)\w*|(your|learning) (history|results))\b/],
  ["roadmap", /\b(roadmap\w*|plan\w* nauki|priorytet\w*|na poczat\w*( kolejki)?|jako opanowan\w*)\b/],
  ["course", /\b(kurs(u|y|ow|em|ie)?(?! (walut|euro|dolar|frank|funt|wymian)\w*)|(pelny|pelnego|caly|calego|kompletny|kompletnego) material\w*|course)\b/],
  ["simulation", new RegExp(`\\b${EXAM}`)],
  ["training", /\b(trening\w*|zestaw\w* zadan|zadan\w* cke|kilka zadan|quiz\w*|powtork\w*|practice|training)\b/],
  ["memory", /\b(pamiec\w*|zapamieta\w*|zapamietuj\w*|notatk\w*|memory)\b/],
];

/** What the tutor would do to it: an infinitive, "żebym ułożył", or "ułożę". */
const VERB: Record<AskKind, RegExp> = {
  history: /\b(zajrz\w*|zagladn\w*|zobacz\w*|sprawdz\w*|przejrz\w*|spojrz\w*|przeanaliz\w*|siegn\w*|odczyta\w*|wglad\w*|dostep\w*|skorzyst\w*|look|see|check)\b/,
  training: /\b(uloz\w*|przygotuj\w*|przygotow\w*|stworz\w*|zrob\w*|zaproponuj\w*|zaproponow\w*|wygeneruj\w*|wygenerow\w*|dobior\w*|dobrac|dobral\w*|wybra\w*|uruchom\w*|zaczn\w*|zaczynamy|rozpocz\w*|prepare|make|create|start)\b/,
  course: /\b(uloz\w*|przygotuj\w*|przygotow\w*|stworz\w*|zrob\w*|zaproponuj\w*|zaproponow\w*|rozpisz\w*|rozpisa\w*|opracuj\w*|opracow\w*|zapisz\w*|prepare|make|create)\b/,
  simulation: /\b(zaproponuj\w*|zaproponow\w*|przygotuj\w*|przygotow\w*|zrob\w*|uruchom\w*|wlacz\w*|otworz\w*|zaczn\w*|zaczac|rozpocz\w*|napisa\w*|open|start|make|propose)\b/,
  roadmap: /\b(doda\w*|usun\w*|przesun\w*|przenies\w*|przenios\w*|ustaw\w*|zmien\w*|oznacz\w*|zaktualiz\w*|wpis\w*|add|move|change|set)\b/,
  memory: /\b(zapisz\w*|zapisa\w*|zapamieta\w*|doda\w*|zanotuj\w*|zanotow\w*|save|remember)\b/,
};

/** The tutor speaking of itself asking or offering: "Mogę…", "Chcesz, żebym…", "Czy mam…", "Za Twoją zgodą…". */
const OFFER = /\b(moge|chce|chcialbym|chcialabym|moglbym|moglabym|zebym|abym|czy mam|mam (ci )?\w+c\b|mam prosbe|pozwol\w*|zgod[aeyz]\w*|zgadzasz sie|jesli chcesz|may i|can i|shall i|want me to|like me to)\b/;
/** "Napisz „tak”", "Potwierdź", "Daj znać, czy…": consent asked for in writing. */
const IN_WRITING = /\b(napisz( mi)?:? tak|odpisz:? tak|potwierdz\w*|daj (mi )?znac,? (czy|jesli|jak))\b/;
/** A question that starts with the action itself ("Ułożyć Ci trening?") or with "Chcesz trening…?". */
const BARE_OFFER = /^(czy |to |a |no to |- |\d+\. )*(chcesz|ulozyc|przygotowac|zrobic|stworzyc|dobrac|przesunac|przeniesc|ustawic|dodac|usunac|zmienic|oznaczyc|zapisac|zapamietac|zanotowac|zajrzec|sprawdzic|zobaczyc|zaczynamy|rozpoczac|zaczac)\b/;
/** "Ułożę Ci trening", "Zajrzę do Twojej historii": a promise to act, which only the app can do. */
const PROMISE = /(^|[,.;:] |\b(zaraz|teraz|to|wiec|potem|nastepnie|chetnie) )(uloze|przygotuje|stworze|dobiore|przesune|przeniose|ustawie|dodam|usune|zmienie|oznacze|zapisze|zapamietam|zanotuje|zajrze)\b/;
/** "Nie mogę zmieniać Twojej roadmapy": what it can't do is an answer, unless it goes on to the student's consent. */
const REFUSAL = /\bnie (moge|zmieniam|mam)\b/;
/** Nothing but the asking: it belongs to the sentence before it. */
const BARE = /^(czy )?(moge|zgoda|zgadzasz sie|pozwolisz|pozwalasz|mam to zrobic|moge to zrobic|robimy tak|ok|okej)( na to)? ?\?$/;

const objectOf = (text: string) => OBJECT.filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind);

/** The action a text is about, if it names one with what to do to it: "ułóż trening" → "training". */
export function actionNamed(text: string): AskKind | null {
  const folded = fold(text);
  return objectOf(folded).find((kind) => VERB[kind].test(folded)) ?? null;
}

/*
 * What the student asks for by name (AI-REAL item 1). Each kind found here is forced once when the reply forgot it, so it
 * is read strictly, a sentence at a time: an order ("ułóż"), a polite one ("możesz ułożyć") or a wish ("chcę trening").
 * "Nie zmieniaj roadmapy", "Jak dodać notatkę?" and "Zrobiłem zadania CKE" ask for nothing.
 */
const ORDER = {
  roadmap: /\b(dodaj|usun|przesun|przenies|ustaw|zmien|oznacz|zaktualizuj|wpisz|add|move|change|set)\b/,
  course: /\b(uloz|przygotuj|stworz|zrob|zaproponuj|rozpisz|opracuj|daj|prepare|make|create)\b/,
  training: /\b(uloz|przygotuj|stworz|zrob|zaproponuj|wygeneruj|dobierz|wybierz|uruchom|zacznij|rozpocznij|daj|prepare|make|create|start)\b/,
  memory: /\b(zapisz|dodaj|zapamietaj|zanotuj|save|remember)\b/,
} as const;
const THING = {
  roadmap: /\b(roadmap\w*|plan\w* nauki|priorytet\w*|jako opanowan\w*)\b/,
  course: /\b(kurs(u|y|ow|em|ie)?(?! (walut|euro|dolar|frank|funt|wymian)\w*)|plan\w* nauki|(pelny|pelnego|caly|calego|kompletny|kompletnego) material\w*|course)\b/,
  training: OBJECT.find(([kind]) => kind === "training")![1],
  memory: /\b(pamiec\w*|zapamietaj|zanotuj|notatk\w*|memory|remember)\b/,
} as const;
const POLITE = /\b(mozesz|moglbys|moglabys|prosze|zebys|chce|chcialbym|chcialabym|can you|could you|please)\b/;
const WISH = "(chce|chcialbym|chcialabym|poprosze|prosze o|potrzebuje|przyda mi sie)( (mi|jakis|jakies|krotki\\w*|nowy|nowe|teraz))*";
/** Between the order and the task: "daj mi trzy trudne zadania", never "daj wskazówkę do zadania". */
const BETWEEN = "( (mi|nam|prosze|jeszcze|jakies|jakiegos|jedno|dwa|trzy|cztery|piec|kilka|pare|wiecej|\\d+|now\\w+|inn\\w+|wlasn\\w+|podobn\\w+|kolejn\\w+|trud\\w+|latw\\w+|prost\\w+|srednie|egzaminacyjn\\w+|maturaln\\w+|probn\\w+|typow\\w+|ciekaw\\w+)){0,5}";
const TASK = new RegExp(`\\b(wymysl(ic)?|uloz(yc)?|daj|dac|podaj|przygotuj|przygotowac|stworz(yc)?|wygeneruj|zadaj|zaproponuj|chce|chcialbym|chcialabym|poprosze|potrzebuje)${BETWEEN} (zadani[ea]|zadan|zadanko|cwiczeni[ea]|cwiczen)\\b(?! (nr |numer )?\\d)(?! domow)`);
/** "Zrób mi kilka testów", "create me multiple quizzes", "give me an exercise": the noun follows the order, so "przygotuj mnie do sprawdzianu" isn't one. */
const QUIZ = /\b(uloz(yc)?|daj|dac|przygotuj|przygotowac|stworz(yc)?|zrob(ic)?|wygeneruj|zaproponuj|chce|chcialbym|chcialabym|poprosze|potrzebuje|give|make|create|prepare|need|want)( (mi|nam|prosze|jakis|jakies|jeden|dwa|trzy|cztery|piec|kilka|pare|wiecej|krotk\w+|now\w+|inn\w+|trud\w+|latw\w+|probn\w+|me|us|a|an|some|multiple|several|few|more|another|short|hard|easy|practice|\d+)){0,5} (testy?|testow|sprawdziany?|sprawdzianow|quiz\w*|tests?|exercises?|tasks?)\b(?! \d)/;
/** "Chcę poćwiczyć równania", "I want to practise equations". */
const PRACTISE = /\b(chce|chcialbym|chcialabym|moge|moglbym|moglabym|want to|like to|need to)( \w+){0,2} (pocwiczyc|przecwiczyc|practi[cs]e)\b|\b(want|like|need) to practi[cs]e\b/;
/**
 * "Zrób mi próbny egzamin", "Chcę napisać symulację". The order stands right before the exam, so "Jutro mam próbną
 * maturę, zrób mi podsumowanie", "Przygotuj mnie do próbnej matury" and "Omów moją symulację" ask for none.
 */
const SIMULATE = new RegExp(
  `(\\b(zaproponuj|zaproponowac|uloz|ulozyc|daj|dac|przygotuj|przygotowac|zrob|zrobmy|uruchom|uruchomic|wlacz|wlaczyc|otworz|otworzyc|zacznij|zacznijmy|rozpocznij|wybierz|wybrac|start|give|make|open|propose)|\\b${WISH}( (zrobic|napisac|rozwiazac|zaczac|rozpoczac))?)( (mi|nam|prosze|teraz|jakas|jakis|jedna|jeden|nowa|nowy|cala|caly|pelna|pelny|kolejna|kolejny|me|a|an|the|full|another))* ${EXAM}`,
);
const asksTasks = (sentence: string) => TASK.test(sentence) || QUIZ.test(sentence) || PRACTISE.test(sentence);
const HOW_TO = /^(a |ale |no )*(jak (sie |mam |moge |mozna )*\w+c|gdzie|po co|dlaczego|co to|czym)\b/;

/** The text's sentences, folded, without what the student says "nie" to. */
const sentencesOf = (text: string) =>
  text
    .replace(/(?<!\p{L})mo([ji]\p{L}*)/giu, "two$1")
    .split(/[.!?…;]+(?=\s|$)|\n/)
    .map((sentence) => fold(sentence).replace(/\bnie (?!pyta)[^,]*?(?=,|$| (ale|tylko|i|oraz|a) )/g, "").replace(/\b\w+l(em|am|ismy|ysmy)\b/g, "").trim());

/** What a quiz is on, when that says nothing new: "z nich", "o tym", "about them", "z CKE", "z odpowiedziami". */
const SAME = /^(nich|niego|niej|tego|tym|tych|kazdego|kazdej|calego|calosci|cke|arkuszy|egzamin\w*|matur\w*|bazy|odpowiedzi\w*|rozwiaza\w*|wyjasnieni\w*|them|it|this|that|these|each|every|all|the)$/;
/**
 * A course already is its quizzes: every step has its own set of CKE tasks (AI-REAL item 9). Beside a course, a training
 * is one only when it is on something the rest of the message doesn't name ("kurs o ułamkach i trening z procentów").
 */
const onSomethingElse = (sentences: string[]) =>
  sentences.some((sentence) =>
    [...sentence.matchAll(/\b(?:trening\w*|zadani\w*|zadan|cwicze\w*|test\w*|sprawdzian\w*|quiz\w*|exercises?|tasks?)(?: \w+)? (?:z|ze|o|na|on|about|from) (\w+)/g)].some(([, topic]) => !SAME.test(topic) && sentences.join(" ").split(topic.slice(0, 5)).length === 2),
  );

/** Everything the student asks for by name, each kind once. */
export function askedByName(text: string): AskKind[] {
  const found = new Set<AskKind>();
  const sentences = sentencesOf(text);
  for (const sentence of sentences) {
    // The history is only read, and its question may be one ("Zobaczysz moje wyniki?").
    if (OBJECT[0][1].test(sentence) && VERB.history.test(sentence)) found.add("history");
    if (HOW_TO.test(sentence)) continue;
    if (asksTasks(sentence)) found.add("training");
    if (SIMULATE.test(sentence)) found.add("simulation");
    for (const kind of ["roadmap", "course", "training", "memory"] as const) {
      const thing = THING[kind];
      if (thing.test(sentence) && (ORDER[kind].test(sentence) || (POLITE.test(sentence) && VERB[kind].test(sentence)) || (kind !== "roadmap" && new RegExp(`\\b${WISH} ${thing.source.replace(/^\\b/, "")}`).test(sentence)))) found.add(kind);
    }
  }
  if (found.has("course") && found.has("training") && !onSomethingElse(sentences)) found.delete("training");
  return [...found];
}

/** Words that ask for more than tasks: the tutor then answers in its own words first. */
const EXPLAIN = /\b(wytlumacz\w*|wyjasni\w*|omow\w*|opowiedz|naucz|pokaz|rozwiaz\w*|sprawdz\w*|pomoz|powiedz|przyklad\w*|dlaczego|co to|jak)\b/;
/** "Wymyśl mi zadanie z pierwiastków" and nothing to explain (AI-REAL item 3): CKE's tasks answer it, never the model's own. */
export const onlyTasks = (text: string) => {
  const sentences = sentencesOf(text);
  return sentences.some(asksTasks) && !sentences.some((sentence) => EXPLAIN.test(sentence)) && !askedByName(text).some((kind) => kind === "course" || kind === "history");
};

/**
 * The tutor talking about its own work (AI-REAL item 7): its tools, looking for keys, how the pane works, a proposal
 * "później". Never shown; the instructions say so too.
 */
const BACKSTAGE = /\b((get|propose|request|save)_\w+|nie udalo sie znalezc (tematu|dzialu|klucz\w*)|znalazl(em|am) (\w+ )?(temat|dzial|klucz)\w*|(wlasciw\w+|odpowiedni\w+) klucz\w*|aplikacja (\w+ ){0,3}(pokaze|zapyta|wyswietli|poprosi)|zgodnie z zasadami|\bw bazie (mam|mamy|widze)\b|\b(jaki|ktory|jakie|ktore) (mam|mamy) w bazie|zrobie (te |to )?(\w+ )?(rzeczy )?naraz|zaczne od sprawdzenia|pytanie w tekscie|zaproponuje\b.*\b(pozniej|potem|za chwile|w jednym momencie)|proponuje (te )?zmian[ey]( i \w+)?:?$)/;
/** No promise of a result: "na pewno zdasz", "Pomogę Ci opanować to na 100%" (items 9 and 10). "100% liczby" is maths and stays. */
const RESULT = "(zdasz|zdac|zrozumiesz|zrozumiec|opanujesz|opanowac|nauczysz sie|nauczyc sie|umiec)";
const PROMISED = new RegExp(`\\b(na pewno|gwarantuj\\w*)[^.]*\\b(zdasz|zrozumiesz|opanujesz|nauczysz sie)\\b|\\b(zdasz|zrozumiesz|opanujesz|nauczysz sie)\\b[^.]*na pewno|\\bna 100 ?\\\\?%[^.]*\\b${RESULT}\\b|\\b(${RESULT}|wszystko)\\b[^.]*na 100 ?\\\\?%`);
/**
 * Said as done ("masz już gotowe: priorytet…", "Dodałem to do roadmapy"): true only of an action the student allowed
 * (item 10). Nothing exists before "Zezwól".
 */
const CLAIMED = /\b((masz|jest|sa) (\w+ ){0,3}(gotow\w+|dostepn\w+|zapisan\w+|ustawion\w+|dodan\w+|zmienion\w+|przesuniet\w+)|gotowe:|(dodal|ustawil|przesunal|przesunel|zmienil|zapisal|ulozyl|przygotowal|stworzyl|utworzyl)[ea]m|zostal\w* (dodan|ustawion|przesuniet|zmienion|zapisan|utworzon|ulozon)\w+)\b/;
/** In the overview before the app's panes: the tutor's words about what those panes show, and its questions about the student's level. */
const PANES = /\b(kurs(u|y|ow|em|ie)?(?! (walut|euro|dolar|frank|funt|wymian)\w*)|roadmap\w*|priorytet\w*)\b|\bmusze (znac|wiedziec)\b|\btwoj poziom\b/;
/** A line of a list or a line all in bold: what follows "Oto kurs:". A "#" heading opens the lesson itself. */
const LISTED = /^\s*([-*•]\s|\d+[.)]|\*\*[^*]+\*\*\s*$)/;

/**
 * Whether one sentence of the tutor's asks for permission or offers an action: its kind; "unknown" for a bare "Mogę?"
 * with nothing before it to belong to; null for anything else. `before` is what the previous sentences were about.
 */
export function permissionAsk(sentence: string, before: AskKind | null = null): AskKind | "unknown" | null {
  const text = fold(sentence);
  if (!text) return null;
  if (BARE.test(text)) return before ?? (/^(czy )?(moge|pozwolisz|pozwalasz|mam to zrobic|moge to zrobic)/.test(text) ? "unknown" : null);
  const kind = actionNamed(sentence);
  const question = /\?\W*$/.test(text);
  if (!question && REFUSAL.test(text) && !/\b(zgod[aeyz]\w*|pozwol\w*)\b/.test(text)) return null;
  if (kind) {
    if (OFFER.test(text) || IN_WRITING.test(text) || PROMISE.test(text)) return kind;
    if (question && BARE_OFFER.test(text)) return kind;
    return null;
  }
  // No verb of its own: "Chcesz trening z ułamków?", "Potrzebuję Twojej zgody na historię nauki."
  const named = objectOf(text)[0] ?? null;
  if (named && ((question && /\bchcesz\b/.test(text)) || /\b(zgod[aeyz]\w*|pozwol\w*)\b/.test(text))) return named;
  if (IN_WRITING.test(text) && before && /\btak\b/.test(text)) return before;
  return null;
}

/** A student's bare yes ("tak", "ok", "zgoda"): while the pane is open it is never an answer, only the button is. */
export const isBareYes = (text: string) => /^(tak|no|ok|okej|okay|zgoda|jasne|pewnie|dobrze|dobra|moze byc|mozesz|yes|tak,? (mozesz|prosze|zgoda|jasne|dawaj))[.! ]*$/.test(fold(text));

/** Where a sentence ends: a line break, or . ! ? … and a space. Decimals, "$a.b$" and "np." don't end one. */
const END = /\n|(?<!(?<!\p{L})(?:np|tzn|tj|tzw|m\.in|ang|łac|ok|str|zad|nr))[.!?…]+["”)*_]*(?=\s)/giu;

/**
 * The reply on its way out, a sentence at a time. `push` returns what may be shown now; a permission question never is.
 * `asked` is the action the first held-back sentence was about ("unknown" when none can be told).
 */
export class SentenceGate {
  private buffer = "";
  private about: AskKind | null = null;
  /** A sentence about the panes was dropped: the list it opens goes with it. `line`: the current line is part of that list. */
  private dropped = false;
  private line = false;
  private fresh = true;
  asked: AskKind | "unknown" | null = null;
  /** The held-back words, for the one step that turns them into the pane. */
  held = "";

  /**
   * `overview`: the app opens the panes itself after this text, so nothing about them is shown, or forced from it.
   * `done`: whether an action of this kind was allowed in the conversation, so the tutor may say it is there.
   */
  constructor(private readonly options: { overview?: boolean; done?: (kind: AskKind) => boolean } = {}) {}

  private pass(sentence: string) {
    // The line break that ended it still separates what comes next.
    const gone = /\n$/.test(sentence) ? "\n" : "";
    const fresh = this.fresh;
    this.fresh = !!gone;
    if (this.options.overview && sentence.trim()) {
      if (fresh) this.line = this.dropped && LISTED.test(sentence);
      if (this.line) return gone;
      if (fresh) this.dropped = false;
    }
    const text = fold(sentence);
    const kind = permissionAsk(sentence, this.about);
    if (this.options.overview && (kind || PANES.test(text))) {
      this.dropped = true;
      return gone;
    }
    if (!kind && (BACKSTAGE.test(text) || PROMISED.test(text))) return gone;
    if (!kind && CLAIMED.test(text) && objectOf(text).some((one) => one !== "history" && !this.options.done?.(one))) return gone;
    if (!kind) {
      const named = objectOf(text)[0];
      if (sentence.trim()) this.about = named ?? null;
      return sentence;
    }
    if (kind !== "unknown") this.about = kind;
    if (!this.asked || this.asked === "unknown") this.asked = kind;
    this.held += sentence;
    return gone;
  }

  push(delta: string) {
    this.buffer += delta;
    let out = "";
    let from = 0;
    END.lastIndex = 0;
    for (let match = END.exec(this.buffer); match; match = END.exec(this.buffer)) {
      const to = match.index + match[0].length;
      out += this.pass(this.buffer.slice(from, to));
      from = to;
    }
    this.buffer = this.buffer.slice(from);
    return out;
  }

  /** The last words, with no sentence end after them. */
  end() {
    const out = this.buffer ? this.pass(this.buffer) : "";
    this.buffer = "";
    return out;
  }
}
