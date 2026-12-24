import { redirect } from "next/navigation";

/** The subjects' list lives in the roadmap; each subject has its own page under this path. */
export default function SubjectsPage() {
  redirect("/dashboard/roadmap/subjects");
}
