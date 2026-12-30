"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Eraser, Hand, PenLine, Plus, Square, Trash2 } from "lucide-react";
import { CARD_AFTER, MENU_AFTER, MID, pace, PICK_AFTER, SCRIPTS, TALL, WIDE, writeLesson, type Who } from "@/components/tutors/board-script";
import { STUDENTS } from "@/components/tutors/data";
import { fitCanvas, PauseButton, useFrames } from "@/components/tutors/kit";
import { EnglishLesson, INK, MathsLesson, PolishLesson, type Size } from "@/components/tutors/lessons";
import { type CardKind, KINDS, MOST_CARDS, Own, type OwnCard, OwnMenu } from "@/components/tutors/visitor";
import { cn } from "@/lib/cn";

/*
 * The board: Marta and a student work on it together, on one clock, about 20
 * seconds a lesson. The visitor can draw too, and nothing they do stops the
 * lesson; their ink and their cards (visitor.tsx) stay until they clear them.
 *
 * React draws every part once (lessons.tsx); the clock then moves them
 * directly, so a frame never re-renders anything. The visitor's ink is on a
 * canvas over the rest.
 */

type Tool = "hand" | "pen" | "eraser" | "shape";
type Spot = [number, number];
type Ink = { node: SVGPathElement; who: Who; from: number; to: number; length: number };
type Stop = { from: number; to: number; at: (now: number) => Spot };
type Scene = { inks: Ink[]; shows: { node: HTMLElement; from: number; to: number }[]; stops: Record<Who, Stop[]> };
const VISITOR = "#171717";
const TOOLS = [
  { key: "hand", label: "Wskaźnik", icon: Hand },
  { key: "pen", label: "Pióro", icon: PenLine },
  { key: "eraser", label: "Gumka", icon: Eraser },
  { key: "shape", label: "Prostokąt", icon: Square },
] as const;
/** Marta's drawn menu and the visitor's own open in the same place. */
const MENU = "absolute bottom-full right-0 mb-2 w-[148px] rounded-[10px] border border-ash bg-white p-1 shadow-md sm:bottom-0 sm:left-full sm:right-auto sm:mb-0 sm:ml-2";
/** Where the visitor's cards land, in parts of the board: near its middle, beside what the lesson draws. */
const LANDS: Record<Size, Spot[]> = {
  wide: [[0.352, 0.7], [0.09, 0.7], [0.75, 0.47]],
  /* No room beside it there: one under another, each held by its top line. */
  mid: [[0.2, 0.42], [0.28, 0.52], [0.36, 0.62]],
  tall: [[0.06, 0.4], [0.18, 0.49], [0.3, 0.58]],
};
const LAYOUT = { wide: WIDE, mid: MID, tall: TALL };
/** Where a pointer waits in the second and third lesson, as a share of the board. */
const RESTS: Record<Who, Spot> = { marta: [0.5, 0.52], student: [0.78, 0.44] };
/** What the lesson's clock says when the picture starts. */
const LESSON_STARTS = 23 * 60 + 41;
const ease = (t: number) => {
  const p = Math.min(1, Math.max(0, t));
  return p * p * (3 - 2 * p);
};

export function Board({
  lesson,
  running,
  still,
  onClock,
  paused,
  onPause,
  onEnd,
}: {
  /** Which of the three lessons is on it. */
  lesson: number;
  running: boolean;
  still: boolean;
  /** Gets the lesson's clock, "23:41", for the window's title bar. */
  onClock: (text: string) => void;
  paused: boolean;
  onPause: () => void;
  onEnd: () => void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  const cursors = useRef<Record<Who | "you", HTMLDivElement | null>>({ marta: null, student: null, you: null });
  const ink = useRef<HTMLCanvasElement>(null);
  const marks = useRef<{ points: Spot[] }[]>([]);
  const drawing = useRef<{ from: Spot } | null>(null);

  const time = useRef(0);
  const passed = useRef(0);
  const [size, setSize] = useState<Spot>([0, 0]);
  const [tool, setTool] = useState<Tool>("pen");
  /* On a phone a finger scrolls the page until "Rysuj" is on. */
  const [touchDraws, setTouchDraws] = useState(false);
  const [inked, setInked] = useState(false);
  const [menu, setMenu] = useState(false);
  const [cards, setCards] = useState<OwnCard[]>([]);
  const made = useRef(0);
  const opener = useRef<HTMLButtonElement>(null);

  const script = SCRIPTS[lesson];
  const kind: Size = size[0] >= 900 ? "wide" : size[0] >= 600 ? "mid" : "tall";
  const layout = LAYOUT[kind];
  const strokes = useMemo(() => writeLesson(layout), [layout]);
  const fit = useMemo(() => {
    const scale = Math.min(size[0] / layout.width, size[1] / layout.height, 1.2) || 1;
    return { scale, x: (size[0] - layout.width * scale) / 2, y: (size[1] - layout.height * scale) / 2 };
  }, [size, layout]);

  /** Finds what moves in the lesson on the board, and works out both pointers' ways. */
  const collect = useCallback((): Scene | null => {
    const board = area.current;
    if (!board) return null;
    const home = () => board.getBoundingClientRect();
    const place = (who: Who): Spot => (lesson === 0 ? [fit.x + layout.rest[who][0] * fit.scale, fit.y + layout.rest[who][1] * fit.scale] : [Math.min(size[0] * RESTS[who][0], size[0] - 104), size[1] * RESTS[who][1]]);
    const inks = [...board.querySelectorAll<SVGPathElement>("[data-ink]")].map((node): Ink => {
      const length = node.getTotalLength();
      node.style.strokeDasharray = `${length} ${length + 10}`;
      return { node, who: node.dataset.ink as Who, from: Number(node.dataset.from), to: Number(node.dataset.to), length };
    });
    const shows = [...board.querySelectorAll<HTMLElement>("[data-shows]")].map((node) => ({ node, from: Number(node.dataset.shows), to: Number(node.dataset.hides ?? Infinity) }));
    const stops = Object.fromEntries(
      (["marta", "student"] as const).map((who) => {
        const all: Stop[] = inks
          .filter((stroke) => stroke.who === who)
          .map(({ node, from, to, length }) => ({
            from,
            to,
            at: (moment) => {
              const point = node.getPointAtLength(length * pace((moment - from) / (to - from)));
              const matrix = node.getScreenCTM();
              const box = home();
              const spot = matrix ? point.matrixTransform(matrix) : point;
              return [spot.x - box.left, spot.y - box.top];
            },
          }));
        for (const node of board.querySelectorAll<HTMLElement>(`[data-hand="${who}"]`)) {
          const at = Number(node.dataset.at);
          all.push({
            from: at - 0.15,
            to: at + 0.3,
            at: () => {
              const [box, own] = [home(), node.getBoundingClientRect()];
              return [own.left - box.left + own.width / 2, own.top - box.top + own.height * 0.6];
            },
          });
        }
        all.sort((a, b) => a.from - b.from);
        const rest = () => place(who);
        const way: Stop[] = [{ from: 0, to: 0, at: rest }];
        all.forEach((stop, index) => {
          way.push(stop);
          /* With nothing to do for a while, a hand moves off what it has just written. */
          if ((all[index + 1]?.from ?? script.end) - stop.to > 2) way.push({ from: stop.to + 0.9, to: stop.to + 0.9, at: rest });
        });
        way.push({ from: script.end - 0.4, to: script.end, at: rest });
        return [who, way];
      }),
    ) as Scene["stops"];
    return { inks, shows, stops };
  }, [lesson, script, layout, fit, size]);

  /** Puts everything where it is at the clock's time. */
  const show = useCallback(() => {
    if (!scene.current || !size[0]) return;
    const now = time.current;
    for (const { node, from, to, length } of scene.current.inks) {
      node.style.opacity = now <= from ? "0" : "1";
      node.style.strokeDashoffset = String(length * (1 - pace((now - from) / (to - from))));
    }
    for (const { node, from, to } of scene.current.shows) node.dataset.on = String(now >= from && now < to);

    /* Each hand goes from the end of one thing to the start of the next. */
    for (const who of ["marta", "student"] as const) {
      const stops = scene.current.stops[who];
      const past = stops.findLastIndex((stop) => now >= stop.from);
      const here = stops[Math.max(0, past)];
      let spot = here.at(Math.min(now, here.to));
      const next = stops[past + 1];
      if (next) {
        /* It waits, and leaves for the next thing at most 0.9 s ahead. */
        const leaves = Math.max(here.to, next.from - 0.9);
        if (now > leaves) {
          const t = ease((now - leaves) / (next.from - leaves));
          const to = next.at(next.from);
          spot = [spot[0] + (to[0] - spot[0]) * t, spot[1] + (to[1] - spot[1]) * t - Math.sin(t * Math.PI) * 8];
        }
      }
      const cursor = cursors.current[who];
      if (cursor) cursor.style.transform = `translate(${spot[0]}px, ${spot[1]}px)`;
    }

    if (layer.current) {
      const wiped = ease((now - script.wipe) / 0.9);
      layer.current.style.maskImage = wiped > 0 ? `linear-gradient(90deg, transparent ${wiped * 120 - 20}%, #000 ${wiped * 120}%)` : "";
    }
    const seconds = LESSON_STARTS + Math.floor(passed.current);
    onClock(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`);
  }, [script, size, onClock]);

  useFrames(running, (milliseconds) => {
    time.current += milliseconds / 1000;
    passed.current += milliseconds / 1000;
    if (time.current < script.end) return show();
    time.current = 0;
    onEnd();
  });

  const redraw = useCallback(() => {
    if (!ink.current) return;
    const { context } = fitCanvas(ink.current);
    if (!context) return;
    context.strokeStyle = VISITOR;
    context.lineWidth = 3;
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const { points } of marks.current) {
      context.beginPath();
      points.forEach(([x, y], index) => {
        if (!index) return context.moveTo(x, y);
        const [bx, by] = points[index - 1];
        context.quadraticCurveTo(bx, by, (x + bx) / 2, (y + by) / 2);
      });
      const [x, y] = points[points.length - 1];
      context.lineTo(x + 0.01, y);
      context.stroke();
    }
  }, []);

  /* Another lesson starts from its beginning; standing still, it is shown finished. */
  useLayoutEffect(() => {
    time.current = still ? script.finished : 0;
  }, [script, still]);
  useLayoutEffect(() => {
    scene.current = collect();
    show();
  }, [collect, show]);
  useLayoutEffect(redraw, [size, redraw]);

  useEffect(() => {
    const node = area.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setSize([node.clientWidth, node.clientHeight]));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  /* ── The visitor: none of this touches the lesson's clock ── */

  const spotOf = (event: React.PointerEvent): Spot => {
    const box = event.currentTarget.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };
  const draws = (event: React.PointerEvent) => event.pointerType !== "touch" || touchDraws;
  const erase = ([x, y]: Spot) => {
    const kept = marks.current.filter(({ points }) => !points.some(([px, py]) => Math.hypot(px - x, py - y) < 16));
    if (kept.length === marks.current.length) return;
    marks.current = kept;
    setInked(kept.length > 0);
    redraw();
  };
  const down = (event: React.PointerEvent) => {
    if (!draws(event) || event.button !== 0) return;
    if (tool === "hand") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const spot = spotOf(event);
    drawing.current = { from: spot };
    if (tool === "eraser") return erase(spot);
    marks.current.push({ points: [spot] });
    setInked(true);
    redraw();
  };
  const move = (event: React.PointerEvent) => {
    if (!draws(event)) return;
    const spot = spotOf(event);
    const you = cursors.current.you;
    if (you) {
      you.style.transform = `translate(${spot[0]}px, ${spot[1]}px)`;
      you.style.opacity = event.pointerType === "touch" ? "0" : "1";
    }
    if (!drawing.current) return;
    if (tool === "eraser") return erase(spot);
    const mark = marks.current[marks.current.length - 1];
    if (!mark) return;
    if (tool === "shape") {
      const [x, y] = drawing.current.from;
      /* Corners twice, so the rounding leaves them sharp. */
      mark.points = [[x, y], [spot[0], y], [spot[0], y], spot, spot, [x, spot[1]], [x, spot[1]], [x, y], [x, y]];
    } else mark.points.push(spot);
    redraw();
  };
  const up = () => {
    drawing.current = null;
  };
  const leave = () => {
    up();
    if (cursors.current.you) cursors.current.you.style.opacity = "0";
  };
  const clear = () => {
    marks.current = [];
    setInked(false);
    setCards([]);
    redraw();
  };
  const put = (chosen: CardKind) => {
    const place = LANDS[kind][cards.length % MOST_CARDS];
    setCards([...cards, { id: (made.current += 1), kind: chosen, lesson, at: [Math.round(size[0] * place[0]), Math.round(size[1] * place[1])] }]);
    setMenu(false);
    /* A note is written in at once. */
    if (chosen !== "note") opener.current?.focus({ preventScroll: true });
  };

  return (
    <div
      ref={area}
      data-board
      data-running={running}
      className={cn("relative h-full select-none overflow-hidden bg-canvas-muted [background-image:radial-gradient(#d4d4d4_1px,transparent_1px)] [background-size:20px_20px]", touchDraws ? "touch-none" : "touch-pan-y")}
    >
      {/* What the two of them put on the board; the clock wipes it away. */}
      <div ref={layer} aria-hidden className="absolute inset-0">
        {size[0] && lesson === 0 ? <MathsLesson key={kind} layout={layout} strokes={strokes} fit={fit} /> : null}
        {size[0] && lesson === 1 ? <PolishLesson key={kind} size={kind} /> : null}
        {size[0] && lesson === 2 ? <EnglishLesson key={kind} size={kind} /> : null}
      </div>

      <canvas ref={ink} aria-hidden className="pointer-events-none absolute inset-0 size-full" />

      {/* Where the visitor's pointer is caught. */}
      <div
        role="img"
        aria-label={`Wspólna tablica: ${script.about} Możesz też rysować po niej myszą.`}
        data-board-sheet
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={leave}
        className="absolute inset-0 [@media(hover:hover)]:cursor-none"
      />

      {cards.map((card) => (
        <Own key={card.id} card={card} onMove={(at) => setCards((all) => all.map((other) => (other.id === card.id ? { ...other, at } : other)))} onRemove={() => setCards((all) => all.filter(({ id }) => id !== card.id))} />
      ))}

      {(["marta", "student"] as const).map((who) => (
        <Cursor key={who} name={who === "marta" ? "Marta" : STUDENTS[script.who].name} colour={INK[who]} hold={(node) => (cursors.current[who] = node)} />
      ))}
      <Cursor name="Ty" colour={VISITOR} hidden hold={(node) => (cursors.current.you = node)} />

      <div className="absolute bottom-3 left-3 sm:bottom-auto sm:left-5 sm:top-1/2 sm:-translate-y-1/2">
        <div role="group" aria-label="Przybory" className="flex items-center gap-0.5 rounded-[10px] border border-ash bg-white p-1 shadow-sm sm:flex-col">
          <button
            type="button"
            aria-pressed={touchDraws}
            onClick={() => setTouchDraws((value) => !value)}
            className={cn("focus-ring flex h-10 cursor-pointer items-center gap-2 rounded-buttons px-3 text-body-sm font-medium [@media(hover:hover)]:hidden", touchDraws ? "bg-charcoal text-white" : "text-charcoal")}
          >
            <PenLine className="size-4" strokeWidth={1.75} aria-hidden />
            Rysuj
          </button>
          {TOOLS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              aria-label={label}
              title={label}
              aria-pressed={tool === key}
              onClick={() => setTool(key)}
              className={cn(
                "focus-ring size-10 cursor-pointer place-items-center rounded-buttons transition-colors duration-150",
                key === "eraser" ? "grid" : "hidden [@media(hover:hover)]:grid",
                tool === key ? "bg-paper-mist text-charcoal" : "text-fog hover:text-charcoal",
              )}
            >
              <Icon className="size-4" strokeWidth={1.75} aria-hidden />
            </button>
          ))}
          {inked || cards.length ? (
            <button type="button" aria-label="Wyczyść mój rysunek" title="Wyczyść mój rysunek" onClick={clear} className="focus-ring grid size-10 cursor-pointer place-items-center rounded-buttons text-fog transition-colors duration-150 hover:text-charcoal">
              <Trash2 className="size-4" strokeWidth={1.75} aria-hidden />
            </button>
          ) : null}
          <span aria-hidden className="mx-1 h-6 w-px bg-ash sm:mx-0 sm:my-1 sm:h-px sm:w-6" />
          <button
            ref={opener}
            type="button"
            data-add
            aria-haspopup="menu"
            aria-expanded={menu}
            data-shows={script.add}
            data-hides={script.add + CARD_AFTER}
            data-hand="marta"
            data-at={script.add}
            data-on="false"
            onClick={() => setMenu(!menu)}
            className="focus-ring flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-buttons px-3 text-xs font-medium text-charcoal transition-colors duration-150 hover:bg-paper-mist aria-expanded:bg-paper-mist data-[on=true]:bg-paper-mist sm:h-12 sm:w-12 sm:flex-col sm:gap-0.5 sm:px-0"
          >
            <Plus className="size-4" strokeWidth={2} aria-hidden />
            Dodaj
          </button>
        </div>
        <div
          aria-hidden
          data-shows={script.add + MENU_AFTER}
          data-hides={script.add + CARD_AFTER}
          data-on="false"
          className={cn(MENU, "pointer-events-none transition-[transform,opacity] duration-150 data-[on=false]:translate-y-1 data-[on=false]:opacity-0", menu && "invisible")}
        >
          {KINDS.map(({ label, icon: Icon }) => (
            <span
              key={label}
              {...(label === "Quiz" ? { "data-shows": script.add + PICK_AFTER - 0.3, "data-hand": "marta", "data-at": script.add + PICK_AFTER } : {})}
              data-on="false"
              className="flex h-9 items-center gap-2 rounded-md px-2.5 text-body-sm text-charcoal data-[on=true]:bg-soft-blue/70"
            >
              <Icon className="size-4 text-fog" strokeWidth={1.75} />
              {label}
            </span>
          ))}
        </div>
        {menu ? (
          <OwnMenu
            full={cards.length >= MOST_CARDS}
            onChoose={put}
            onClose={(back) => {
              setMenu(false);
              if (back) opener.current?.focus({ preventScroll: true });
            }}
            className={cn(MENU, "z-20")}
          />
        ) : null}
      </div>
      <PauseButton paused={paused} onToggle={onPause} className="absolute bottom-3 right-3 sm:bottom-auto sm:top-2 sm:right-2" />
    </div>
  );
}

const ARROW = "M3.900 4.700Q3.300 3 5 3.600L16 7.700Q17.700 8.400 16 9.200L12 10.800Q11.300 11.100 11 11.800L9.300 15.800Q8.500 17.400 7.900 15.700Z";

function Cursor({ name, colour, hidden = false, hold }: { name: string; colour: string; hidden?: boolean; hold: (node: HTMLDivElement | null) => void }) {
  return (
    <div
      ref={(node) => {
        hold(node);
      }}
      aria-hidden
      data-cursor={name}
      className="pointer-events-none absolute left-0 top-0 z-10 transition-opacity duration-150"
      style={hidden ? { opacity: 0 } : undefined}
    >
      {/* The homepage film's arrow (components/hero-film/pointer.tsx), its tip on the spot it points at. */}
      <svg width="19" height="19" viewBox="0 0 20 20" className="-ml-[3.6px] -mt-[3.6px] [filter:drop-shadow(0_3px_5px_rgba(0,0,0,0.16))_drop-shadow(0_1px_1px_rgba(0,0,0,0.1))]">
        <path d={ARROW} fill="none" stroke="#fff" strokeWidth="3.2" strokeLinejoin="round" />
        <path d={ARROW} fill={colour} stroke={colour} strokeWidth="0.8" strokeLinejoin="round" />
      </svg>
      <span className="absolute left-3 top-[15px] rounded-full px-2 py-0.5 text-xs font-medium text-white" style={{ backgroundColor: colour }}>
        {name}
      </span>
    </div>
  );
}
