/*
 * Self-marking against CKE's own zasady (round 2026-11-26, B3). A CKE open task's `criteria` come in three shapes,
 * all verbatim from the zasady:
 *
 *   levels    one scale for the whole task, its levels named "2 pkt", "1 pkt", "0 pkt": the student picks one.
 *   criteria  several criteria with their own maximum (an essay: Treść 0–4, Spójność 0–2…), adding up to the task's
 *             points: one pick per criterion, 0 to its maximum.
 *   grouped   levels per criterion, named "Treść i forma: 2 pkt", "Poprawność…: 1 pkt" (E8 Polish): one pick per
 *             criterion among its own levels.
 *   stages    a staged maths solution ("Rozwiązanie zadania składa się z czterech etapów"): one pick per stage, 0 to
 *             the points the zasady give that stage.
 *
 * CKE's remarks ("Uwaga", "Uwagi dla sposobu II") carry no points: they come along as `notes`, to read while marking.
 *
 * Only `levels` is one choice; the other two are one row each, and the task's points are their sum. Nothing counts
 * until every row has a pick. A shape that doesn't add up to the task's points gives no marking at all, so a
 * student never scores against a misread scheme.
 */
import type { Question } from "@/lib/dashboard/bank";

export type MarkOption = { points: number; description?: string };
export type MarkRow = { name: string; description: string; options: MarkOption[] };
export type MarkNote = { name: string; text: string };
export type MarkScheme = { kind: "levels" | "grouped" | "criteria" | "stages"; rows: MarkRow[]; max: number; notes: MarkNote[] };

type Criterion = { name: string; points: number | null; description: string };

const LEVEL_NAME = /^\d+\s*pkt$/i;
const GROUPED_NAME = /^(.+?):\s*\d+\s*pkt$/i;
const range = (max: number): MarkOption[] => Array.from({ length: max + 1 }, (_, points) => ({ points }));
const ORDINALS = ["Pierwszy", "Drugi", "Trzeci", "Czwarty", "Piąty", "Szósty", "Siódmy", "Ósmy"];
const STAGE = new RegExp(`(?:^|\\n\\n)(?=(?:${ORDINALS.join("|")}) etap\\b)`);

/** A staged solution's stages, each with the points the zasady give it ("…otrzymuje $1$ punkt", else its highest "N pkt –" line). */
function stagesOf(description: string): MarkRow[] {
  const [, ...parts] = description.split(STAGE);
  return parts.map((part, index) => {
    const stated = part.match(/otrzymuje\s*\$?(\d+)\$?\s*punkt/);
    const lines = [...part.matchAll(/^(\d+)\s*pkt\s*[–-]/gm)].map((match) => Number(match[1]));
    const max = stated ? Number(stated[1]) : Math.max(0, ...lines);
    return { name: `Etap ${index + 1}`, description: part.trim(), options: range(max) };
  });
}

/** The remarks beside a scheme's points: CKE's "Uwaga"/"Uwagi…" and Examax's own ("Uwaga Examax", a misprint in the zasady). */
const notesOf = (criteria: Criterion[], staged?: Criterion): MarkNote[] =>
  criteria.filter((criterion) => criterion.points === null && criterion !== staged && /^uwag[ai](?![a-ząćęłńóśźż])/i.test(criterion.name.trim())).map((criterion) => ({ name: criterion.name.trim(), text: criterion.description }));

const criterion = (name: string) => name.trim().match(GROUPED_NAME)![1].trim();

/** How this task is self-marked, or null when it isn't (a closed task, no CKE criteria, or a scheme that doesn't add up). */
export function markScheme(question: Question): MarkScheme | null {
  const criteria = (question.cke?.reveal?.criteria ?? []) as Criterion[];
  if (!criteria.length) return null;
  const scored = criteria.filter((criterion): criterion is Criterion & { points: number } => typeof criterion.points === "number");
  const notes = notesOf(criteria);

  // One scale: "2 pkt" / "1 pkt" / "0 pkt", lowest first.
  if (scored.length && scored.every((criterion) => LEVEL_NAME.test(criterion.name.trim()))) {
    const options = [...scored].sort((a, b) => a.points - b.points).map((level) => ({ points: level.points, description: level.description }));
    return { kind: "levels", rows: [{ name: "", description: "", options }], max: question.points, notes };
  }

  // Levels per criterion: "Treść i forma: 2 pkt", "Treść i forma: 1 pkt", … each criterion its own scale.
  if (scored.length && scored.every((criterion) => GROUPED_NAME.test(criterion.name.trim()))) {
    const groups = new Map<string, MarkOption[]>();
    for (const level of scored) {
      const name = criterion(level.name);
      groups.set(name, [...(groups.get(name) ?? []), { points: level.points, description: level.description }]);
    }
    const rows = [...groups].map(([name, options]) => ({ name, description: "", options: options.sort((a, b) => a.points - b.points) }));
    const sum = rows.reduce((total, row) => total + (row.options.at(-1)?.points ?? 0), 0);
    return sum === question.points ? { kind: "grouped", rows, max: sum, notes } : null;
  }

  // A staged solution, its stages in one criterion's text.
  const staged = criteria.find((criterion) => criterion.points === null && STAGE.test(criterion.description));
  if (staged) {
    const rows = stagesOf(staged.description);
    const sum = rows.reduce((total, row) => total + (row.options.at(-1)?.points ?? 0), 0);
    return rows.length && sum === question.points ? { kind: "stages", rows, max: sum, notes: notesOf(criteria, staged) } : null;
  }

  // Criteria with their own maximum, adding up to the task's points.
  const sum = scored.reduce((total, criterion) => total + criterion.points, 0);
  if (scored.length > 1 && sum === question.points) {
    return { kind: "criteria", rows: scored.map((criterion) => ({ name: criterion.name, description: criterion.description, options: range(criterion.points) })), max: sum, notes };
  }
  return null;
}

/** The task's points from the picks, once every row has one; null while any is missing. */
export function sumOfPicks(scheme: MarkScheme, picks: ReadonlyArray<number | null | undefined>): number | null {
  if (scheme.kind === "levels") return picks[0] ?? null;
  if (scheme.rows.some((_, index) => typeof picks[index] !== "number")) return null;
  return scheme.rows.reduce((total, _, index) => total + (picks[index] as number), 0);
}
