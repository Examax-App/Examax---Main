import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { Stage } from "@/components/launch-film/parts";
import { CUES, SCENES, SHORT, type SceneKey } from "@/components/short-film/timeline";
import { OVERLAP } from "@/components/short-film/parts";
import { Hook, Intro } from "@/components/short-film/scenes/Opening";
import { Dashboard, Diagnostic, Roadmap } from "@/components/short-film/scenes/Platform";
import { Practice, Tutor } from "@/components/short-film/scenes/Learning";
import { Agents } from "@/components/short-film/scenes/Agents";
import { Progress, Simulation } from "@/components/short-film/scenes/Exam";
import { Exams, Launch, Outro, Value } from "@/components/short-film/scenes/Closing";

/*
 * Examax's short — the whole platform in ninety seconds, portrait
 * (1080×1920, 30 fps) for Instagram, TikTok and X, with its own soundtrack.
 * The launch film's language (components/launch-film), after dub.co's
 * product film: kinetic type and floating product pieces on a white grid,
 * cut to the music.
 *
 *    0–4 s    Intro       "Poznaj", the lockup
 *    4–10 s   Hook        "Cała nauka do egzaminu" → "w jednym miejscu"
 *   10–16 s   Dashboard   the panel, tilted and gliding, on the drop
 *   16–22 s   Diagnostic  the first quiz and what it finds
 *   22–28 s   Roadmap     the plan, weak sections moved to the front
 *   28–34 s   Practice    a CKE task, answered and marked right
 *   34–42 s   Tutor       Korepetytor AI, a step at a time
 *   42–52 s   Agents      building an agent; its plan waits for a yes
 *   52–60 s   Simulation  a paper on the clock, handed in, 42 / 50
 *   60–66 s   Progress    the year's readiness, climbing
 *   66–72 s   Value       against tutoring: nawet 4× taniej
 *   72–76 s   Exams       E8, both maturas, the subjects
 *   76–82 s   Launch      "Startujemy już wkrótce", early access
 *   82–90 s   Outro       the collage, the name, examax.app
 *
 * Rendered by `pnpm short:render` to remotion/out/ (not committed); the dev
 * panel's Eksporty menu downloads it on localhost. Sound: remotion/public/
 * short/*.wav, made by remotion/audio/short.py.
 */

const SCENE_COMPONENTS: Record<SceneKey, () => React.ReactNode> = {
  intro: Intro,
  hook: Hook,
  dashboard: Dashboard,
  diagnostic: Diagnostic,
  roadmap: Roadmap,
  practice: Practice,
  tutor: Tutor,
  agents: Agents,
  simulation: Simulation,
  progress: Progress,
  value: Value,
  exams: Exams,
  launch: Launch,
  outro: Outro,
};

export function ShortFilm() {
  return (
    <AbsoluteFill className="overflow-hidden bg-white font-inter text-charcoal antialiased">
      <Stage />
      {(Object.keys(SCENES) as SceneKey[]).map((key) => {
        const Scene = SCENE_COMPONENTS[key];
        return (
          // Each scene runs on past its cut while its exit overlaps the next one's arrival.
          <Sequence key={key} from={SCENES[key].from} durationInFrames={Math.min(SCENES[key].frames + OVERLAP + 2, SHORT.frames - SCENES[key].from)} name={key}>
            <Scene />
          </Sequence>
        );
      })}

      <Audio src={staticFile("short/music.wav")} volume={0.86} />
      {CUES.map((cue, i) => (
        <Sequence key={i} from={cue.at} durationInFrames={45} name={`sfx ${cue.sound}`}>
          <Audio src={staticFile(`short/${cue.sound}.wav`)} volume={cue.volume} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
}
