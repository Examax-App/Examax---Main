import { expect, test } from "@playwright/test";
import { registerSession } from "@/lib/dashboard/bank/cke";
import type { TaskDTO } from "@/lib/dashboard/data/contract";
import { pickTopics } from "@/lib/dashboard/picks";

/*
 * POL 14 (14–15 Dec 2026): a diagnostic's rows, and the topic each wrong task moves to the roadmap's front, come from
 * pickTopics (lib/dashboard/engine.ts). Maths and Polish name the topic the task was picked for, so two rows never read
 * the same topic in a one-per-topic quiz; English names the task's first tag, the skill the student got wrong, never a
 * second tag it was picked through. No browser and no server: bank tasks registered in memory.
 */

const task = (id: string, topicKeys: string[]) =>
  ({ id, sessionTaskId: null, number: "1", type: "open_short", contentMd: "Zadanie.", choices: null, answerSpec: null, maxPoints: 1, difficulty: null, topicKeys, source: null, group: null, assets: [] }) as unknown as TaskDTO;

const SUBJECTS = {
  math: ["math.liczby.ulamki-zwykle-i-dziesietne", "math.liczby.potegi-i-pierwiastki", "math.liczby.procenty"],
  polish: ["polish.lektury.lektury-na-egzamin-osmoklasisty", "polish.lektury.lektury-maturalne", "polish.lektury.pan-tadeusz"],
  english: ["english.czasy.present-simple-i-continuous", "english.czasy.past-simple-i-continuous", "english.czasy.present-perfect"],
} as const;

/** One quiz per subject: order [A, B]; the first task is tagged A, the second C first and B second, so it is picked for B. */
function quiz(subject: keyof typeof SUBJECTS) {
  const [a, b, c] = SUBJECTS[subject];
  const ids = [`pol14-${subject}-1`, `pol14-${subject}-2`];
  registerSession(`pol14-${subject}`, subject, [task(ids[0], [a]), task(ids[1], [c, b])]);
  return { picks: pickTopics({ pickOrder: [a, b], questionIds: ids }), ids, a, b, c };
}

for (const subject of ["math", "polish"] as const) {
  test(`${subject}: each row names the topic its task was picked for, so no two read the same`, () => {
    const { picks, ids, a, b } = quiz(subject);
    expect(picks).toEqual({ [ids[0]]: a, [ids[1]]: b });
  });
}

test("english: a row names the task's first tag, not a second tag it was picked through", () => {
  const { picks, ids, a, c } = quiz("english");
  expect(picks).toEqual({ [ids[0]]: a, [ids[1]]: c });
});

test("a quiz stored without its pick order names no pick (older quizzes fall back to the first tag)", () => {
  const { ids } = quiz("math");
  expect(pickTopics({ pickOrder: undefined, questionIds: ids })).toEqual({});
});
