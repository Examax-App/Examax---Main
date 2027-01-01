"use client";

import { useEffect, useRef, useState } from "react";
import { ChartNoAxesColumn, ClipboardCheck, PencilLine } from "lucide-react";
import { glue } from "@/components/enterprise/pieces";
import { cursorAt, LEAVE, LENGTH, popUp, SchoolsFilm, START, STILL, type Screen } from "@/components/enterprise/SchoolsFilm";
import { SchoolsWindow } from "@/components/enterprise/SchoolsWindow";
import type { Point } from "@/components/hero-film/pointer";
import { FeatureTriad, type TriadItem } from "@/components/sections/FeatureTriad";
import { useInView, useMediaQuery, useReducedMotion } from "@/lib/hooks";

const ICON = { className: "size-4", strokeWidth: 2, "aria-hidden": true } as const;

const ITEMS: TriadItem[] = [
  {
    iconNode: <PencilLine {...ICON} />,
    title: "Praca domowa w minutę",
    description: glue("Napisz jedno zdanie, a AI dobierze zadania i pokaże, co dostanie klasa."),
    href: "/training",
  },
  {
    iconNode: <ClipboardCheck {...ICON} />,
    title: "AI sprawdza, Ty decydujesz",
    description: glue("Każda odpowiedź ma już punkty i uwagę. Nauczyciel tylko je zatwierdza."),
    href: "/agents",
  },
  {
    iconNode: <ChartNoAxesColumn {...ICON} />,
    title: "Zapytaj o wyniki klasy",
    description: glue("AI odpowiada, kto ma jaki wynik i który temat trzeba powtórzyć."),
    href: "/progress",
  },
];

/** `origin` is where the cursor stood when the screen opened. */
type Moment = { screen: Screen; frame: number; origin: Point };

/** After a stall the film goes on from where it was instead of leaping ahead. */
const LONGEST_STEP = 100;

/**
 * The teacher's window and the homepage's text boxes under it, on one clock.
 * The film goes from screen to screen by itself; a box under the pointer (or
 * in focus) opens its own screen, which then repeats until the pointer leaves.
 */
export function SchoolsStage() {
  const [moment, setMoment] = useState<Moment>({ screen: 0, frame: 0, origin: START });
  const held = useRef(false);
  const still = useReducedMotion();
  const narrow = useMediaQuery("(max-width: 767px)");
  const { ref, inView } = useInView<HTMLDivElement>(0.15);

  useEffect(() => {
    if (still || !inView) return;
    let last = 0;
    let request = requestAnimationFrame(function tick(time) {
      request = requestAnimationFrame(tick);
      const passed = last ? Math.min(time - last, LONGEST_STEP) : 0;
      last = time;
      const stay = held.current;
      setMoment((now) => {
        const frame = now.frame + (passed / 1000) * 30;
        const over = stay ? frame >= LEAVE[now.screen] && now.frame < LEAVE[now.screen] : frame >= LENGTH[now.screen];
        if (!over && frame < LENGTH[now.screen]) return { ...now, frame };
        const screen = stay ? now.screen : (((now.screen + 1) % 3) as Screen);
        return { screen, frame: 0, origin: cursorAt(now.screen, now.frame, now.origin, narrow) };
      });
    });
    return () => cancelAnimationFrame(request);
  }, [still, inView, narrow]);

  const open = (index: number) =>
    setMoment((now) => (index === now.screen ? now : { screen: index as Screen, frame: 0, origin: cursorAt(now.screen, now.frame, now.origin, narrow) }));

  const { screen, origin } = moment;
  const frame = still ? STILL[screen] : moment.frame;
  return (
    <>
      <SchoolsWindow ref={ref} busy={popUp(screen, frame)}>
        <SchoolsFilm screen={screen} frame={frame} origin={origin} narrow={narrow} still={still} />
      </SchoolsWindow>
      <div className="relative border-t border-ash bg-white">
        <h2 className="sr-only">Examax dla nauczyciela</h2>
        <FeatureTriad
          items={ITEMS}
          initialIndex={0}
          active={screen}
          onActiveChange={open}
          progress={frame / LENGTH[screen]}
          onHold={(hold) => {
            held.current = hold;
          }}
        />
      </div>
    </>
  );
}
