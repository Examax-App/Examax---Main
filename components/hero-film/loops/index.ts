import { roadmapPart } from "@/components/hero-film/loops/RoadmapLoop";
import { practicePart } from "@/components/hero-film/loops/PracticeLoop";
import { progressPart } from "@/components/hero-film/loops/ProgressLoop";
import type { FilmPart } from "@/components/hero-film/part";
import type { FilmTab } from "@/components/hero-film/timeline";

/** The film's three parts, one per hero tab. */
export const PARTS: Record<FilmTab, FilmPart> = {
  practice: practicePart,
  roadmap: roadmapPart,
  progress: progressPart,
};
