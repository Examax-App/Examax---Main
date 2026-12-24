import { Composition } from "remotion";
import { loadFont } from "@remotion/google-fonts/Inter";
import { LaunchFilm } from "@/components/launch-film/LaunchFilm";
import { FILM } from "@/components/launch-film/timeline";
import { ShortFilm } from "@/components/short-film/ShortFilm";
import { SHORT } from "@/components/short-film/timeline";
import "./film.css";

loadFont("normal", { weights: ["400", "500", "600", "700"], subsets: ["latin", "latin-ext"] });

export function RemotionRoot() {
  return (
    <>
      <Composition
        id="LaunchFilm"
        component={LaunchFilm}
        durationInFrames={FILM.frames}
        fps={FILM.fps}
        width={FILM.width}
        height={FILM.height}
      />
      {/* The portrait short for Instagram, TikTok and X */}
      <Composition
        id="ExamaxShort"
        component={ShortFilm}
        durationInFrames={SHORT.frames}
        fps={SHORT.fps}
        width={SHORT.width}
        height={SHORT.height}
      />
    </>
  );
}
