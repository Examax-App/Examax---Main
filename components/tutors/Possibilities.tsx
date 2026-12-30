"use client";

import { Fragment, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Copy, Plus } from "lucide-react";
import { Band } from "@/components/enterprise/pieces";
import { Frost, type FrostSide } from "@/components/tutors/Frost";
import { GlobePicture } from "@/components/tutors/GlobePicture";
import { Heading } from "@/components/tutors/Heading";
import { useNear, useTurn } from "@/components/tutors/kit";
import { CalendarPicture, EarningsPicture, HomePicture, MaterialsPicture, StudentPicture } from "@/components/tutors/pictures";
import { cn } from "@/lib/cn";

/* Loaded the first time a cell is opened. */
const CellDialog = dynamic(() => import("@/components/tutors/CellDialog").then((module) => module.CellDialog), { ssr: false });
const Globe = dynamic(() => import("@/components/tutors/Globe").then((module) => module.Globe), { ssr: false, loading: () => <GlobePicture /> });

export type CellKey = "home" | "calendar" | "student" | "earnings" | "invite" | "materials";

/* A zigzag of two thirds and one from 1024 px, two across on a tablet, one on a phone; every cell as tall as its picture needs there. */
const CELLS: { name: CellKey; anchor?: string; title: string; from: FrostSide; className: string }[] = [
  { name: "home", title: "Ekran główny", from: "below", className: "h-[560px] sm:h-[460px] md:col-span-2" },
  { name: "student", anchor: "uczniowie", title: "Strona każdego ucznia", from: "right", className: "h-[410px] md:h-[440px] lg:h-[460px]" },
  { name: "earnings", title: "Szacunek zarobków", from: "below", className: "h-[400px] md:h-[440px] lg:h-[460px]" },
  { name: "calendar", anchor: "kalendarz", title: "Kalendarz lekcji", from: "corners", className: "h-[460px] md:col-span-2" },
  { name: "materials", anchor: "materialy", title: "Materiały", from: "corners", className: "h-[560px] md:col-span-2 md:h-[440px]" },
  { name: "invite", title: "Uczeń dołącza z linku", from: "below", className: "h-[440px] sm:max-lg:h-[500px] md:max-lg:col-span-2" },
];

/** Section 2: the six things a tutor does, as cells of one ruled grid. */
export function Possibilities() {
  return (
    <Band id="mozliwosci" labelledBy="possibilities-heading">
      <Heading id="possibilities-heading" lines={["Co będzie", "w środku"]}>
        Kalendarz, uczniowie, materiały i postępy.
      </Heading>
      {/* Every cell draws its own top and left line; the first column's falls under the column's own. */}
      <div className="grid grid-cols-1 overflow-hidden md:grid-cols-2 lg:grid-cols-3">
        {CELLS.map((cell) => (
          <GridCell key={cell.name} {...cell} />
        ))}
      </div>
    </Band>
  );
}

function GridCell({ name, anchor, title, from, className }: (typeof CELLS)[number]) {
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(false);
  const cell = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={cell}
      id={anchor}
      onPointerEnter={(event) => event.pointerType === "mouse" && setOn(true)}
      onPointerLeave={() => setOn(false)}
      onFocus={(event) => event.target.matches(":focus-visible") && setOn(true)}
      onBlur={() => setOn(false)}
      className={cn("group/cell relative -ml-px flex min-w-0 scroll-mt-20 flex-col overflow-hidden border-l border-t border-ash px-5 pt-5 sm:px-8 sm:pt-8", className)}
    >
      <Frost from={from} />
      <div className="relative z-[1] pr-12">
        <h3 className="pt-0.5 text-subheading font-medium text-charcoal">
          {title.split("\n").map((line, index) => (
            <Fragment key={line}>
              {/* Only a phone breaks the line, where it reads best. */}
              {index ? <br className="sm:hidden" /> : null}
              {index ? " " : null}
              {line}
            </Fragment>
          ))}
        </h3>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={(event) => {
            /* Safari doesn't focus a clicked button, and the dialog gives the focus back to what had it. */
            event.currentTarget.focus();
            setOpen(true);
          }}
          aria-label={`${title.replace("\n", " ")}: zobacz więcej`}
          className="group/open absolute right-0 top-0 flex h-8 w-8 cursor-pointer items-center justify-center rounded-buttons border border-ash bg-white text-steel outline-none transition-[width,background-color,color,border-color] duration-[180ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none [@media(hover:hover)]:group-hover/cell:w-[66px] focus-visible:w-[66px]  group-hover/cell:border-midnight-ink group-hover/cell:bg-primary-action-fill group-hover/cell:text-white focus-visible:border-midnight-ink focus-visible:bg-primary-action-fill focus-visible:text-white focus-visible:ring-4 focus-visible:ring-electric-blue/30"
        >
          {/* The whole cell answers, not only the button. */}
          <span className="absolute -right-8 -top-8 h-[640px] w-[1200px]" />
          <Plus className="absolute size-4 transition-opacity duration-100 [@media(hover:hover)]:group-hover/cell:opacity-0 group-focus-visible/open:opacity-0" strokeWidth={2} aria-hidden />
          <span aria-hidden className="absolute whitespace-nowrap text-body-sm font-medium opacity-0 transition-opacity duration-150 group-focus-visible/open:opacity-100 [@media(hover:hover)]:group-hover/cell:opacity-100">
            Zobacz
          </span>
        </button>
      </div>
      <div aria-hidden className="pointer-events-none relative mt-6 min-h-0 flex-1 select-none">
        {name === "home" ? <HomePicture on={on} /> : null}
        {name === "calendar" ? <CalendarPicture on={on} /> : null}
        {name === "student" ? <StudentPicture on={on} /> : null}
        {name === "earnings" ? <EarningsPicture on={on} /> : null}
        {name === "invite" ? <InvitePicture on={on} /> : null}
        {name === "materials" ? <MaterialsPicture on={on} /> : null}
      </div>
      {open ? <CellDialog name={name} title={title.replace("\n", " ")} from={cell} onClosed={() => setOpen(false)} /> : null}
    </div>
  );
}

/** E: the globe, and the link that was sent. */
function InvitePicture({ on }: { on: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const near = useNear(box);
  const turn = useTurn(box);
  return (
    <div ref={box} className="absolute -inset-x-5 bottom-0 top-0 sm:-inset-x-8">
      <div className="absolute left-1/2 top-[-8px] w-[360px] -translate-x-1/2 sm:max-lg:w-[440px] sm:max-lg:[mask-image:linear-gradient(to_right,transparent,#000_18%,#000_82%,transparent)]">{near ? <Globe running={turn} fast={on} /> : <GlobePicture />}</div>
      <div className="absolute inset-x-0 bottom-0 px-5 pb-5 sm:px-8 sm:pb-8">
        <span className="flex h-11 items-center justify-between rounded-buttons border border-white/80 bg-white/95 pl-3.5 pr-3 text-body-sm font-medium text-charcoal shadow-[0_14px_36px_-18px_rgb(15_23_42/0.28)]">
          examax.app/z/marta-lis
          <Copy className="size-4 text-fog" strokeWidth={1.75} />
        </span>
      </div>
    </div>
  );
}
