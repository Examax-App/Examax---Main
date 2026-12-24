import type { Metadata } from "next";
import { OpenTrainingBuilder } from "@/components/dashboard/TrainingBuilderProvider";
import { TrainingLibraryView } from "@/components/dashboard/views/TrainingLibraryView";
import { decodeSharedTraining } from "@/lib/dashboard/engine";
import type { BuilderPrefill } from "@/components/dashboard/TrainingBuilder";
import type { Difficulty, PracticeMode } from "@/lib/dashboard/types";

export const metadata: Metadata = { title: "Nowy trening" };

/**
 * The training builder opens as a dialog from any page; this address opens it
 * over the library. Prefilled from the URL: `?subject=math&topic=…`,
 * `?template=…` to edit a saved practice, `?save=1` to keep it, and the
 * builder's QR code adds `topics=a,b&count=10&difficulty=mixed&mode=learning`
 * (the builder checks every value before using it). A share link carries
 * `?t=…`, the training's settings as base64url JSON, checked field by field
 * (engine `decodeSharedTraining`); one that can't be read opens the builder
 * empty with "Ten link jest nieprawidłowy."
 */
export default async function NewPracticePage({ searchParams }: PageProps<"/dashboard/training/new">) {
  const { subject, topic, template, save, topics, count, difficulty, mode, title, t } = await searchParams;
  const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);
  const number = Number(one(count));
  if (t !== undefined) {
    const shared = decodeSharedTraining(one(t) ?? "");
    const prefill: BuilderPrefill = shared ? { subject: shared.subject, topics: shared.topicIds, count: shared.count, difficulty: shared.difficulty, mode: shared.mode, split: shared.split, kinds: shared.kinds, setup: shared.setup } : { invalidLink: true };
    return (
      <>
        <TrainingLibraryView />
        <OpenTrainingBuilder prefill={prefill} />
      </>
    );
  }
  return (
    <>
      <TrainingLibraryView />
      <OpenTrainingBuilder
        prefill={{
          subject: one(subject),
          topic: one(topic),
          template: one(template),
          save: save === "1",
          topics: one(topics)?.split(",").filter(Boolean),
          count: Number.isFinite(number) && number > 0 ? number : undefined,
          difficulty: one(difficulty) as Difficulty | undefined,
          mode: one(mode) as PracticeMode | undefined,
          title: one(title),
        }}
      />
    </>
  );
}
