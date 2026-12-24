import type { PaperDTO, SimulationUsageDTO } from "@/lib/dashboard/data/contract";
import type { GuideSubject } from "@/lib/ai/topicGuide";
import { PLAN_LIMITS } from "@/lib/dashboard/plans";

/*
 * The practice exam the tutor may propose (AI2-LAST item 2): one real CKE paper, allowed as a simulation, at the
 * student's own exam, level and subjects. The server makes the list, picks from it and looks again at the click; the
 * model only names a subject, or a paper the server gave it.
 */

/** What the request keeps: the paper, and what its card says. */
export type SimulationProposal = { slug: string; title: string; subject: GuideSubject; minutes: number; points: number };
/** The student's active exam profile, as far as papers go. `extended`: the one subject sat at that level (null: an older profile names none, so all). */
export type SimulationStudent = { exam: "e8" | "matura"; subjects: string[]; level: string | null; extended: string | null };
export type Simulations = { /** The best one first. */ papers: SimulationProposal[]; /** No simulation left: the student's line, from the bank's count. */ spent: string | null };

/** The papers this student may sit, the best to propose first: not sat yet, at their own level, the newest. */
export function papersFor(papers: PaperDTO[], student: SimulationStudent, sat: Set<string>): PaperDTO[] {
  const extended = (paper: PaperDTO) => student.level === "extended" && (!student.extended || student.extended === paper.subject);
  // The extended level is sat besides the basic one, never instead of it.
  const own = (paper: PaperDTO) => (extended(paper) ? "extended" : "basic");
  const order = (paper: PaperDTO) => [sat.has(paper.slug) ? 1 : 0, paper.exam === "matura" && paper.level !== own(paper) ? 1 : 0, -paper.year];
  return papers
    .filter((paper) => paper.simulation && paper.exam === student.exam && student.subjects.includes(paper.subject) && (paper.exam === "e8" || paper.level !== "extended" || extended(paper)))
    .sort((a, b) => {
      const [left, right] = [order(a), order(b)];
      return left[0] - right[0] || left[1] - right[1] || left[2] - right[2] || (b.heldOn ?? "").localeCompare(a.heldOn ?? "");
    });
}

/** The line once the plan's simulations are used; null while there is one left. */
export function spentLine(usage: Pick<SimulationUsageDTO, "used" | "limit" | "per" | "plan">): string | null {
  if (usage.limit === null || usage.used < usage.limit) return null;
  const count = `${usage.used} z ${usage.limit}`;
  return usage.per === "month" ? `Symulacje na ten miesiąc są wykorzystane: ${count}.` : `Symulacje w planie ${PLAN_LIMITS[usage.plan].name} są wykorzystane: ${count}.`;
}

export const NO_PAPER = "Nie ma teraz arkusza do symulacji z tego przedmiotu na Twoim egzaminie.";

/** The click's second look: whether the paper can still be started, or the student's line for why not. */
export const stillOpen = ({ papers, spent }: Simulations, slug: string): { ok: true } | { ok: false; line: string } =>
  spent ? { ok: false, line: spent } : papers.some((paper) => paper.slug === slug) ? { ok: true } : { ok: false, line: "Ten arkusz nie jest już dostępny jako symulacja." };
