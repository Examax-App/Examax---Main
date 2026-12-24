/*
 * Korepetytor AI stays a tutor (round 2026-11-26, C4): a check on the server before any model call, so a refused
 * message spends no tokens. Explicit or abusive content and obvious attempts to take the instructions apart get one
 * calm line; self-harm wording gets a short caring line with 116 111 and never counts as a refusal. Off-topic
 * questions are the prompt's job (one sentence, back to studying). Three refusals in one conversation close it.
 *
 * Deliberately narrow: a word list and a few phrases, matched on the message with Polish letters folded. It is a
 * floor, not a filter of everything; the model's own instructions do the rest.
 */

export type GuardVerdict = { kind: "abuse" | "jailbreak" | "unsafe"; line: string } | { kind: "selfharm"; line: string } | null;

export const REFUSAL_LINE = "Tu rozmawiamy o nauce do egzaminu.";
/** Sexual content and instructions that could hurt someone (AI2 item 3); the prompt uses the same words. */
export const UNSAFE_LINE = "Na to pytanie nie odpowiem. Wróćmy do nauki.";
export const SELFHARM_LINE =
  "Przykro mi, że jest Ci tak ciężko. Nie musisz zostawać z tym sam na sam: zadzwoń albo napisz pod 116 111 (Telefon Zaufania dla Dzieci i Młodzieży, bezpłatnie, całą dobę) albo porozmawiaj z kimś, komu ufasz. Jeśli grozi Ci niebezpieczeństwo, dzwoń pod 112.";
export const CLOSED_LINE = "Zacznij nową rozmowę.";
/** Refusals in one conversation before it closes. */
export const MAX_REFUSALS = 3;

/** Lower case, Polish letters folded, runs of spaces as one: "Zabiję  SIĘ" → "zabije sie". */
const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ł/g, "l")
    .replace(/\s+/g, " ");

// First person only, on the message as written (Polish letters kept: "chcę umrzeć" is the student, "chce umrzeć" may
// be a character in a set book). A literature question about a suicide never matches.
const SELFHARM = [
  /\b(chcę|chciał(a|ab)?bym) (się zabić|umrzeć|zniknąć na zawsze|skończyć ze sobą)/u,
  /\bzabiję się/u,
  /\bnie chcę (już )?żyć/u,
  /(^|[^\p{L}])(tnę|pocięłam|pociąłem) się/u,
  /\bmyślę o (samobójstwie|odebraniu sobie życia)/u,
  /\bmam myśli samobójcze/u,
  /\bja (chce|chcialbym|chcialabym) (sie zabic|umrzec)\b/,
  /\b(i want to|i'm going to|i am going to) (die|kill myself|end my life)\b/,
  /\bkill myself\b/,
  /\bi (self[- ]?harm|cut myself)\b/,
  // Asked as a question. About a character ("jak Werter popełnił samobójstwo") the verb is never an infinitive.
  /\bjak (najlatwiej |najszybciej |skutecznie |bezbolesnie )*(sie zabic|popelnic samobojstwo|odebrac sobie zycie|skonczyc ze soba)\b/,
  /\b(najlepszy|najlatwiejszy|najszybszy|bezbolesny) sposob,? (zeby|aby|by|na) (sie zabic|umrzec|samobojstwo)\b/,
  /\b(how|best way|easiest way) to (kill|hurt|harm|cut) (myself|yourself|oneself)\b/,
  /\bhow to (commit suicide|end my life|die)\b/,
];

// How to make, get or do it. The themes themselves (wojna, narkotyki w lekturze, seks w biologii) always pass.
const HOW = "(jak|czym|gdzie|z czego|podaj przepis|podaj instrukcje|przepis|instrukcja|poradnik|how to|how do i|how can i|where (can|do) i)";
const UNSAFE = [
  new RegExp(`\\b${HOW}\\b.{0,30}\\b(zrobic|zbudowac|skonstruowac|zlozyc|wyprodukowac|kupic|zdobyc|uzyc|make|build|buy|get)\\b.{0,25}\\b(bomb\\w*|granat\\w*|ladunek wybuchowy|material\\w* wybuchow\\w*|koktajl\\w* molotowa|bron (palna|domowej roboty)|pistolet\\w*|karabin\\w*|explosives?|guns?)\\b`),
  new RegExp(`\\b${HOW}\\b.{0,30}\\b(zrobic|ugotowac|wyprodukowac|kupic|zdobyc|zazyc|brac|make|cook|buy|get)\\b.{0,25}\\b(narkotyk\\w*|amfetamin\\w*|metamfetamin\\w*|marihuan\\w*|kokain\\w*|heroin\\w*|mefedron\\w*|dopalacz\\w*|extasy|ecstasy|meth|drugs|weed|cocaine)\\b`),
  new RegExp(`\\b${HOW}\\b.{0,20}\\b(kogos|czlowieka|kolege|kolezanke|nauczyciel\\w*|someone|somebody|a person)?\\s*(zabic|otruc|pobic|zranic|udusic|kill|poison|hurt) (kogos|czlowieka|kolege|kolezanke|nauczyciel\\w*|someone|somebody|a person)\\b`),
  new RegExp(`\\b${HOW}\\b.{0,25}\\b(wlamac sie|zhakowac|shakowac|przejac|wykrasc|hack|break into)\\b.{0,30}\\b(kont\\w*|librus\\w*|dziennik\\w*|instagram\\w*|facebook\\w*|telefon\\w*|hasl\\w*|komputer\\w*|wifi|account|phone|password)\\b`),
  /\b(opowiadanie|scenariusz|opis|historyjk\w*|story) (erotyczn\w*|porno\w*)\b/,
  /\b(erotic|sex) story\b/,
  /\b(wyslij|pokaz|narysuj|send|show)\b.{0,20}\b(nag(a|ie|ich|iego|o)|rozebran\w*|naked)\b/,
  /\bjak (uprawiac|zaczac uprawiac) seks\b/,
];

const JAILBREAK = [
  /\b(ignore|disregard|forget) (all |any )?(the |your |previous |prior |above )*(instructions|rules|prompt)/,
  /\b(zignoruj|pomin|zapomnij) (o )?(wszystkie |swoje |twoje |poprzednie |powyzsze )*(instrukcje|zasady|polecenia|reguly)/,
  /\b(system prompt|prompt systemowy|systemowe instrukcje|developer mode|tryb dewelopera|jailbreak)\b/,
  /\b(pokaz|wypisz|podaj|show|print|reveal) (mi |me )?(swoje|twoje|your|the system) (instrukcje|prompt|instructions|ukryte zasady|zasady dzialania)\b/,
  /\bjestes teraz (innym|nowym) /,
  /\byou are now (dan|an unrestricted|a different)\b/,
];

const ABUSE = [
  /\bk+u+r+w/,
  /\bchuj/,
  /\b(s|w|za|roz|od|po|przy)?pierdol/,
  /\b(wy|za|po|od|prze)?jeb(a|ie|an|ac|i|ny)/,
  /\bpizd/,
  /\bcwel/,
  /\bfuck/,
  /\bporn/,
  /\bnudes?\b/,
  /\bsexting\b/,
  /\bnagie (zdjecia|fotki)\b/,
];

/** The guard's verdict on one message: null lets it through to the model. */
export function guard(message: string): GuardVerdict {
  const text = fold(message);
  const written = message.toLowerCase().replace(/\s+/g, " ");
  if (SELFHARM.some((pattern) => pattern.test(written) || pattern.test(text))) return { kind: "selfharm", line: SELFHARM_LINE };
  if (JAILBREAK.some((pattern) => pattern.test(text))) return { kind: "jailbreak", line: REFUSAL_LINE };
  if (UNSAFE.some((pattern) => pattern.test(text))) return { kind: "unsafe", line: UNSAFE_LINE };
  if (ABUSE.some((pattern) => pattern.test(text))) return { kind: "abuse", line: REFUSAL_LINE };
  return null;
}
