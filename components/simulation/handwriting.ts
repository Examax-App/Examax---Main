/*
 * The /simulation hero's handwriting: every character is one pen stroke drawn
 * by us, laid out in a line and timed one after another, so the working is
 * written the way a hand would. Plain data, worked out on the server; the
 * drawing itself is CSS (SimulationHero.module.css).
 */

const GLYPHS: Record<string, string> = {
  "0": "M5 1C1 1 0 6 .5 10C1 15 8 16 9 9C9.6 4 8 1 4.6 1.2",
  "1": "M1 5L6 1L5.5 15",
  "2": "M1 4C2 0 8 0 8 4C8 8 3 11 .5 15C4 14 6 15 9 14.5",
  "3": "M1 2C4 0 8 1 7.5 4C7 7 4 7.5 3 7.5C7 7 9 10 7.5 13C6 16 2 15.5 .5 13.5",
  "4": "M6 1C4 5 2 8 .5 10.5L9 10M7 6L6 15.5",
  "6": "M7.5 .5C3 3 .5 8 1 12C1.5 16 8 16 8 11.5C8 8 3 8 1.2 11.5",
  "7": "M.5 1.5L8 1C6 5 4 10 3.5 15.5",
  "9": "M8 4C7 0 1 1 1 5C1 9 7 8.5 8 4L7 15",
  x: "M.5 7C3 6 4 9 5 11.5C6 14.5 7 15.5 9 14.5M9 6.5C6 8 4 13 .5 15.5",
  Δ: "M5 1L.5 15L10 14.5L5 1",
  "=": "M1 7L8 6.7M1 11L8 10.6",
  "-": "M1 9L8 8.7",
  "+": "M1 9L8.5 8.7M4.8 5L4.6 13",
  "<": "M8 4L1 9L8 13.5",
  "(": "M4 -1C0 4 0 12 4 17",
  ")": "M1 -1C5 4 5 12 1 17",
  ",": "M2 14L1 18",
  "∈": "M8 4C0 3 0 15 8 14M1 9L7 8.8",
};

/** How far the pen moves on after a character, before scaling; the narrow ones take less. */
const ADVANCE: Record<string, number> = { "1": 8.5, "(": 6.5, ")": 6.5, ",": 5 };
const DIGIT = 9;

export type Stroke = { d: string; transform: string; width: number; delay: number; duration: number };

const round = (value: number) => Math.round(value * 100) / 100;

/** How wide a stacked fraction comes out at `scale`, to centre one under a point. */
export const fractionWidth = (scale: number) => DIGIT * scale * 0.8;

/**
 * One hand with one clock. `write` takes a line where `^2` is raised, `_1`
 * lowered and `{1/3}` a stacked fraction, and moves the clock on.
 */
export function createHand(start: number) {
  let clock = start;

  const stroke = (d: string, x: number, y: number, scale: number, width: number, duration: number): Stroke => {
    const made = { d, transform: `translate(${round(x)} ${round(y)}) scale(${round(scale)})`, width: round(width / scale), delay: round(clock), duration };
    clock += duration * 0.8;
    return made;
  };

  const digits = (text: string, x: number, y: number, scale: number) => [...text].map((digit, index) => stroke(GLYPHS[digit], x + index * DIGIT * scale, y, scale, 2.1, 0.1));

  const write = (text: string, startX: number, y: number, scale: number) => {
    const out: Stroke[] = [];
    let x = startX;
    let written = 0;
    for (const token of text.match(/\{[^}]*\}|\^.|_.|./gu) ?? []) {
      if (token === " ") {
        x += 6 * scale;
      } else if (token[0] === "{") {
        const [top, bottom] = token.slice(1, -1).split("/");
        const small = scale * 0.8;
        const width = Math.max(top.length, bottom.length) * DIGIT * small;
        out.push(
          ...digits(top, x + (width - top.length * DIGIT * small) / 2, y - 9 * scale, small),
          stroke(`M0 0L${round(width / scale)} -.4`, x, y + 8 * scale, scale, 2.1, 0.12),
          ...digits(bottom, x + (width - bottom.length * DIGIT * small) / 2, y + 11.5 * scale, small),
        );
        x += width + 5 * scale;
      } else if (token.length === 2) {
        out.push(stroke(GLYPHS[token[1]], x - scale, y + (token[0] === "^" ? -5 : 10) * scale, scale * 0.55, 1.9, 0.1));
        x += 6.5 * scale;
      } else {
        /* A hair up or down from one character to the next: nobody writes on a ruler. */
        const wobble = (((written++ * 7) % 5) - 2) * 0.35;
        out.push(stroke(GLYPHS[token], x, y + wobble, scale, 2.2, 0.12));
        x += (ADVANCE[token] ?? 11.5) * scale;
      }
    }
    return out;
  };

  return {
    write,
    /** Leaves the pen idle for `seconds` and says when the pause began. */
    wait: (seconds: number) => {
      const from = round(clock);
      clock += seconds;
      return from;
    },
  };
}
