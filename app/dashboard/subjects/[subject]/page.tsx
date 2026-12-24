import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SubjectView } from "@/components/dashboard/views/SubjectView";
import { SUBJECT_DATA } from "@/lib/dashboard/curriculum";
import type { SubjectId } from "@/lib/dashboard/types";

export async function generateMetadata({ params }: PageProps<"/dashboard/subjects/[subject]">): Promise<Metadata> {
  const { subject } = await params;
  return { title: SUBJECT_DATA[subject as SubjectId]?.name ?? "Przedmiot" };
}

/** A subject's hub; the tab is the URL's (`?tab=roadmap`). */
export default async function SubjectPage({ params, searchParams }: PageProps<"/dashboard/subjects/[subject]">) {
  const { subject } = await params;
  const { tab } = await searchParams;
  if (!(subject in SUBJECT_DATA)) notFound();
  return <SubjectView subject={subject as SubjectId} tab={typeof tab === "string" ? tab : "overview"} />;
}
