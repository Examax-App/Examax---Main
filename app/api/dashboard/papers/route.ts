import { dashboardOff, fail, json, notFound } from "@/lib/dashboard/data/http";

/*
 * GET ?exam=&subject= → PaperDTO[] (exam: e8, matura, mp for the basic level only, or mr for the extended level only): the published papers (`list_papers` as the dev test student). Development only;
 * without the dev test student it proves the wire format from the sample papers, as the questions route does.
 */
const EXAMS = new Set(["e8", "matura", "mp", "mr"]);
const SUBJECTS = new Set(["math", "polish", "english"]);

export async function GET(request: Request) {
  if (dashboardOff()) return notFound();
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "papers", { perIp: 600, perUser: 60 });
  if (refused) return refused;
  const query = new URL(request.url).searchParams;
  const exam = query.get("exam") ?? undefined;
  const subject = query.get("subject") ?? undefined;
  if ((exam && !EXAMS.has(exam)) || (subject && !SUBJECTS.has(subject))) return fail({ code: "EX422", message: "Unknown exam or subject." });
  const bank = await import("@/lib/dashboard/data/devBankRoute.server");
  if (!(await bank.bankReady())) {
    if (!bank.SAMPLES) return bank.bankDown();
    const [{ PAPERS }, { paperOf }] = await Promise.all([import("@/lib/dashboard/papers"), import("@/lib/dashboard/data/map")]);
    const kind = exam === "mp" || exam === "mr" ? "matura" : exam;
    const level = exam === "mp" ? "basic" : exam === "mr" ? "extended" : null;
    return json(PAPERS.filter((paper) => (!kind || paper.exam === kind) && (!level || paper.level === level) && (!subject || paper.subject === subject)).map(paperOf));
  }
  const { listPapers } = await import("@/lib/dashboard/data/devBank.server");
  return bank.answer(() => listPapers(exam, subject));
}
