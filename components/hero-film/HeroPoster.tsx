import { HeroScene, OPENING } from "@/components/hero-film/HeroScene";
import { HEIGHT, POSTER_FRAME, WIDTH, type FilmTab } from "@/components/hero-film/timeline";

/**
 * The film's opening frame on a tab. It ships in the server HTML, so the hero
 * shows the product before any script runs, and it is what a reduced-motion
 * visitor sees. An SVG viewBox scales it to the container without a script.
 */
export function HeroPoster({ tab }: { tab: FilmTab }) {
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="block h-full w-full" aria-hidden>
      <foreignObject width={WIDTH} height={HEIGHT}>
        <div className="relative" style={{ width: WIDTH, height: HEIGHT }}>
          <HeroScene part={tab} frame={POSTER_FRAME[tab]} origin={OPENING} />
        </div>
      </foreignObject>
    </svg>
  );
}

/**
 * The window on its own, without the cursor, as plain HTML at the
 * composition's pixel size (WIDTH×HEIGHT), for a caller that scales it with
 * CSS. Surfaces that fade or move several stills at once use this:
 * foreignObject content inside animated, composited layers renders
 * unreliably (Safari especially).
 */
export function PosterScene({ tab }: { tab: FilmTab }) {
  return (
    <div className="relative" style={{ width: WIDTH, height: HEIGHT }}>
      <HeroScene part={tab} frame={POSTER_FRAME[tab]} still />
    </div>
  );
}
