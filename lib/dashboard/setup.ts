import { lacks } from "@/lib/dashboard/plans";
import type { PlanTier, PracticeConfig, PracticeMode, TrainingSetup } from "@/lib/dashboard/types";

/*
 * A training's own settings from the builder (BUILDER, 23 Dec 2026): Zadania's papers and years, Proporcje, Ustawienia
 * zaawansowane and Pomoc AI. Only what differs from the default is kept, so a training without them stays as it was.
 * One reader checks them wherever they come from: a share link, a saved training, a session's filters.
 */

const HELP = { explain: ["steps", "short", "examples", "off"], hints: ["3", "2", "1", "off"], similar: ["on", "off"], chat: ["during", "after", "off"] } as const;
/** As start_session takes them. */
export const MAX_PAPERS = 20;
const MAX_YEARS = 12;

const oneOf = <T extends string>(values: readonly T[], value: unknown): value is T => values.includes(value as T);
const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

/** A setup read from outside, field by field: what isn't known is left out. Undefined when nothing is left. */
export function readSetup(value: unknown, topicCount: number): TrainingSetup | undefined {
  const raw = record(value);
  const setup: TrainingSetup = {};
  const papers = Array.isArray(raw.papers) ? [...new Set(raw.papers.filter((slug): slug is string => typeof slug === "string" && /^[\w.-]{1,80}$/.test(slug)))].slice(0, MAX_PAPERS) : [];
  if (papers.length) setup.papers = papers;
  const years = Array.isArray(raw.years) ? [...new Set(raw.years.filter((year): year is number => Number.isInteger(year) && (year as number) >= 2000 && (year as number) <= 2100))].slice(0, MAX_YEARS) : [];
  if (years.length) setup.years = years;
  const split = record(raw.split);
  if (Array.isArray(split.shares) && split.shares.length === topicCount && topicCount > 1 && oneOf(["mixed", "sequence"], split.order)) {
    const shares = split.shares.filter((share): share is number => Number.isInteger(share) && (share as number) > 0 && (share as number) <= 100);
    if (shares.length === topicCount && shares.reduce((sum, share) => sum + share, 0) === 100) setup.split = { shares, order: split.order };
  }
  if (oneOf(["random", "paper"], raw.order)) setup.order = raw.order;
  if (raw.onlyNew === true) setup.onlyNew = true;
  if (raw.formulas === "hidden") setup.formulas = "hidden";
  if (raw.points === "hidden") setup.points = "hidden";
  const help = record(raw.help);
  if (oneOf(HELP.explain, help.explain) && oneOf(HELP.hints, help.hints) && oneOf(HELP.similar, help.similar) && oneOf(HELP.chat, help.chat)) {
    setup.help = { explain: help.explain, hints: help.hints, similar: help.similar, chat: help.chat };
  }
  return Object.keys(setup).length ? setup : undefined;
}

/** The setup as the plan allows it: papers, years, shares and Pomoc AI are Pro (start_session refuses the first three). */
export function setupWithin(setup: TrainingSetup | undefined, plan: PlanTier): TrainingSetup | undefined {
  if (!setup || !lacks(plan, "pro")) return setup;
  const { papers: _papers, years: _years, split: _split, help: _help, ...rest } = setup;
  void [_papers, _years, _split, _help];
  return Object.keys(rest).length ? rest : undefined;
}

/** What the session shows, kept with it by start_session (filters.settings). A Test has no AI help, whatever was chosen. */
export function sessionSettings(setup: TrainingSetup | undefined, mode: PracticeMode): Record<string, string> | undefined {
  const settings = {
    ...(setup?.formulas ? { formulas: setup.formulas } : {}),
    ...(setup?.points ? { points: setup.points } : {}),
    ...(setup?.help && mode !== "test" ? setup.help : {}),
  };
  return Object.keys(settings).length ? settings : undefined;
}

/** A training's settings as the start request carries them. `chosen`: its tasks are already picked, so only what the screen follows goes. */
export function setupRequest(config: Pick<PracticeConfig, "setup" | "mode" | "topicIds">, plan: PlanTier, chosen = false) {
  const setup = setupWithin(config.setup, plan);
  const settings = sessionSettings(setup, config.mode);
  return {
    ...(settings ? { settings } : {}),
    ...(chosen || !setup
      ? {}
      : {
          ...(setup.papers ? { papers: setup.papers } : {}),
          ...(setup.years ? { years: setup.years } : {}),
          ...(setup.split && setup.split.shares.length === config.topicIds.length ? { split: setup.split } : {}),
          ...(setup.order ? { order: setup.order } : {}),
          ...(setup.onlyNew ? { onlyNew: true as const } : {}),
        }),
  };
}

/** The setup of a session read from the server: start_session keeps the request's filters as they were sent. */
export function setupOfFilters(filters: Record<string, unknown>, topicCount: number): TrainingSetup | undefined {
  const settings = record(filters.settings);
  return readSetup(
    {
      papers: filters.papers,
      years: filters.years,
      split: { shares: filters.shares, order: filters.split_order },
      order: filters.order,
      onlyNew: filters.solved === "new_only",
      formulas: settings.formulas,
      points: settings.points,
      help: settings,
    },
    topicCount,
  );
}
