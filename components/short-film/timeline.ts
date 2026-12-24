/*
 * The short's clock — one place for every cut, every typed line and every
 * sound, so picture and audio can never drift apart (as in the launch film,
 * components/launch-film/timeline.ts).
 *
 * The soundtrack (remotion/audio/short.py) runs at 120 BPM: a bar is two
 * seconds, 60 frames. Every scene starts on a bar line, so each cut lands on
 * a downbeat, and the music's sections change where the story does.
 */

export const SHORT = { fps: 30, width: 1080, height: 1920, frames: 45 * 60 };

/** One bar of the soundtrack, in frames. */
export const BAR = 60;

export const SCENES = {
  intro: { from: 0, frames: 2 * BAR },
  hook: { from: 2 * BAR, frames: 3 * BAR },
  dashboard: { from: 5 * BAR, frames: 3 * BAR },
  diagnostic: { from: 8 * BAR, frames: 3 * BAR },
  roadmap: { from: 11 * BAR, frames: 3 * BAR },
  practice: { from: 14 * BAR, frames: 3 * BAR },
  tutor: { from: 17 * BAR, frames: 4 * BAR },
  agents: { from: 21 * BAR, frames: 5 * BAR },
  simulation: { from: 26 * BAR, frames: 4 * BAR },
  progress: { from: 30 * BAR, frames: 3 * BAR },
  value: { from: 33 * BAR, frames: 3 * BAR },
  exams: { from: 36 * BAR, frames: 2 * BAR },
  launch: { from: 38 * BAR, frames: 3 * BAR },
  outro: { from: 41 * BAR, frames: 4 * BAR },
} as const;

export type SceneKey = keyof typeof SCENES;

/** A line typed on screen: scene-local start frame, frames per character. */
export type Typing = { scene: SceneKey; at: number; text: string; every: number };

export const TYPING = {
  place: { scene: "hook", at: 76, text: "w jednym miejscu", every: 2 },
  question: { scene: "tutor", at: 14, text: "Nie wiem, jak zacząć zadanie 10.", every: 2 },
  agentName: { scene: "agents", at: 34, text: "Trener matury", every: 2 },
  agentBrief: { scene: "agents", at: 62, text: "Ćwiczy ze mną zadania z matury i sprawdza moje rozwiązania.", every: 1 },
  request: { scene: "agents", at: 178, text: "Za 3 tygodnie mam próbną maturę. Ułóż mi plan.", every: 1 },
  url: { scene: "outro", at: 60, text: "examax.app", every: 3 },
} satisfies Record<string, Typing>;

/** The characters of a typed line visible at a scene-local frame. */
export function typed(line: Typing, frame: number): string {
  const count = Math.max(0, Math.floor((frame - line.at) / line.every) + 1);
  return line.text.slice(0, Math.min(line.text.length, count));
}

/** The frame a typed line finishes on, scene-local. */
export function typedEnd(line: Typing): number {
  return line.at + (line.text.length - 1) * line.every;
}

/* Beats inside scenes that both the picture and the sound hang on (scene-local frames). */
export const BEATS = {
  introWord: 2,
  introTile: 40,
  introSlide: 62,
  hookPill: 64,
  hookChips: [112, 118, 124, 130, 136],
  dashboardStats: [92, 106],
  diagnosticDone: 92,
  diagnosticPill: 140,
  roadmapReorder: 72,
  roadmapCards: [116, 130],
  practiceClick: 74,
  practiceCorrect: 82,
  practiceChips: [104, 118, 132],
  tutorSend: 80,
  tutorChoice: 168,
  tutorReply: 190,
  agentFace: 24,
  agentToggles: [102, 116],
  agentCreate: 140,
  agentSend: 228,
  agentApprove: 270,
  simulationClick: 150,
  simulationScore: 162,
  simulationResult: 184,
  progressTip: 104,
  valueCards: [18, 46],
  valueTicks: [70, 82, 94],
  valueSpin: 108,
  examsMarks: [10, 16, 22, 28],
  launchCard: 66,
  launchTicks: [96, 108, 120],
  launchClick: 150,
  outroCards: [0, 4, 8, 12],
} as const;

/** Where a scene-local frame sits on the film's own clock. */
export const at = (scene: SceneKey, frame: number) => SCENES[scene].from + frame;

export type Sound = "click" | "pop" | "whoosh" | "success" | "key-1" | "key-2" | "key-3" | "tick";
export type Cue = { at: number; sound: Sound; volume: number };

function keys(line: Typing, volume = 0.28): Cue[] {
  // Fast lines (a character a frame) tick on every other key, as a real burst of typing sounds.
  const stride = line.every === 1 ? 2 : 1;
  return Array.from(line.text, (char, i) => ({ char, i }))
    .filter(({ char, i }) => char !== " " && i % stride === 0)
    .map(({ i }) => ({
      at: at(line.scene, line.at + i * line.every),
      sound: (["key-1", "key-2", "key-3"] as const)[(i * 7) % 3],
      volume,
    }));
}

const whoosh = (scene: SceneKey, volume = 0.28): Cue => ({ at: at(scene, 0), sound: "whoosh", volume });
const pop = (scene: SceneKey, frame: number, volume = 0.32): Cue => ({ at: at(scene, frame), sound: "pop", volume });
const click = (scene: SceneKey, frame: number, volume = 0.55): Cue => ({ at: at(scene, frame), sound: "click", volume });
const success = (scene: SceneKey, frame: number, volume = 0.45): Cue => ({ at: at(scene, frame), sound: "success", volume });

/** Every sound effect in the short, on the film's clock. The music runs underneath, start to end. */
export const CUES: Cue[] = [
  pop("intro", BEATS.introTile, 0.45),
  { at: at("intro", BEATS.introSlide), sound: "whoosh", volume: 0.3 },
  whoosh("hook"),
  pop("hook", BEATS.hookPill, 0.35),
  ...keys(TYPING.place),
  ...BEATS.hookChips.map((frame) => pop("hook", frame, 0.22)),
  whoosh("dashboard", 0.3),
  ...BEATS.dashboardStats.map((frame) => pop("dashboard", frame, 0.3)),
  whoosh("diagnostic"),
  success("diagnostic", BEATS.diagnosticDone, 0.35),
  pop("diagnostic", BEATS.diagnosticPill),
  whoosh("roadmap"),
  { at: at("roadmap", BEATS.roadmapReorder), sound: "whoosh", volume: 0.22 },
  ...BEATS.roadmapCards.map((frame) => pop("roadmap", frame, 0.28)),
  whoosh("practice"),
  click("practice", BEATS.practiceClick),
  success("practice", BEATS.practiceCorrect),
  ...BEATS.practiceChips.map((frame) => pop("practice", frame, 0.26)),
  whoosh("tutor"),
  ...keys(TYPING.question),
  click("tutor", BEATS.tutorSend),
  click("tutor", BEATS.tutorChoice),
  pop("tutor", BEATS.tutorReply, 0.3),
  whoosh("agents"),
  click("agents", BEATS.agentFace),
  ...keys(TYPING.agentName),
  ...keys(TYPING.agentBrief, 0.2),
  ...BEATS.agentToggles.map((frame) => click("agents", frame, 0.45)),
  click("agents", BEATS.agentCreate),
  pop("agents", BEATS.agentCreate + 8, 0.35),
  ...keys(TYPING.request, 0.22),
  click("agents", BEATS.agentSend),
  click("agents", BEATS.agentApprove),
  success("agents", BEATS.agentApprove + 6),
  whoosh("simulation"),
  click("simulation", BEATS.simulationClick),
  pop("simulation", BEATS.simulationScore, 0.36),
  success("simulation", BEATS.simulationResult),
  whoosh("progress", 0.22),
  pop("progress", BEATS.progressTip, 0.28),
  whoosh("value", 0.24),
  ...BEATS.valueCards.map((frame) => pop("value", frame, 0.3)),
  ...BEATS.valueTicks.map((frame) => ({ at: at("value", frame), sound: "tick" as const, volume: 0.4 })),
  success("value", BEATS.valueSpin + 22, 0.4),
  ...BEATS.examsMarks.map((frame) => pop("exams", frame, 0.24)),
  whoosh("launch", 0.26),
  pop("launch", BEATS.launchCard, 0.34),
  ...BEATS.launchTicks.map((frame) => ({ at: at("launch", frame), sound: "tick" as const, volume: 0.4 })),
  click("launch", BEATS.launchClick),
  success("launch", BEATS.launchClick + 6, 0.42),
  ...keys(TYPING.url),
];
