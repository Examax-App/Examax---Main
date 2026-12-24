import { readTopicsQuery, topicsOf } from "@/lib/dashboard/data/map";
import { dashboardOff, fail, guard, json, notFound } from "@/lib/dashboard/data/http";

/* GET ?subject=&exam=&level= → TopicDTO[]. Development only; later a select on `topics` ⋈ `topic_exams`. */
export async function GET(request: Request) {
  if (dashboardOff()) return notFound();
  const refused = guard(request, "topics", { perIp: 600 });
  if (refused) return refused;
  const checked = readTopicsQuery(new URL(request.url).searchParams);
  if (!checked.ok) return fail(checked.error);
  return json(topicsOf(checked.value.subject, checked.value.exam, checked.value.level));
}
