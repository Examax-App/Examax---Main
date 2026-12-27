"use client";

import {
  CalendarDays,
  ChevronDown,
  FileText,
  ListFilter,
  NotebookText,
  RefreshCcw,
  Sparkles,
  TrendingUp,
  Unlock,
} from "lucide-react";
import type { FilmPart } from "@/components/hero-film/part";
import { ramp, settle } from "@/components/hero-film/motion";
import { s } from "@/components/hero-film/timeline";
import {
  AreaChart,
  CONTENT_X,
  CONTENT_Y,
  Chip,
  Page,
  PrimaryButton,
  Roll,
  StatusFlip,
  StatusPill,
  hovering,
} from "@/components/hero-film/kit";
import { ROADMAP } from "@/components/hero-film/demoData";

/**
 * Roadmapa — the reference's Partner Program loop, beat for beat.
 *
 *   0.0  Roadmapa: date range, the mastery chart, today's tasks
 *   3.4  click "Powtórz błędne zadania" → Powtórki: the queue and the topics
 *   5.9  click "Powtórz wszystkie" → the four topics flip to Opanowane, the
 *        scores and counters roll
 *   9.3  the cursor opens Postępy in the sidebar
 */
const T = {
  review: s(3.4),
  reviewAll: s(5.9),
  flip: s(6.1),
};
/** The page changes on the frames right after its click. */
const OPENED = T.review + 2;

const TASK_ICONS = [RefreshCcw, NotebookText, Unlock];
const SHORTCUT_ICONS = [FileText, CalendarDays, TrendingUp];

function RoadmapPage({ frame }: { frame: number }) {
  if (frame < OPENED) return <Overview frame={frame} taskHover={hovering(frame, T.review - 9, T.review)} />;
  return <Review frame={frame - OPENED} flip={T.flip - OPENED} pressed={frame >= T.reviewAll && frame < T.reviewAll + 6} />;
}

export const roadmapPart: FilmPart = {
  row: "Roadmapa",
  active: (frame) => (frame < OPENED ? "Roadmapa" : "Powtórki"),
  Page: RoadmapPage,
  targets: [
    { at: T.review, x: CONTENT_X + 596 + 90, y: CONTENT_Y + 44 + 58, click: true },
    { at: T.reviewAll, x: CONTENT_X + 380, y: CONTENT_Y + 30, click: true },
  ],
};

/* Roadmapa (overview) ----------------------------------------------------- */

function Overview({ frame: f, taskHover }: { frame: number; taskHover: number }) {
  return (
    <Page>
      <div style={settle(f)}>
        <Chip icon={CalendarDays} caret>
          Ostatnie 30 dni
        </Chip>
      </div>

      <div className="mt-4 grid grid-cols-[580px_1fr] gap-4">
        {/* Mastery card */}
        <div className="h-[296px] rounded-[12px] border border-ash p-[18px]" style={settle(f)}>
          <div className="flex items-start justify-between">
            <div>
              <p className="flex items-center gap-1 text-[12px] leading-none text-fog">
                {ROADMAP.mastery.label}
                <ChevronDown className="size-3" strokeWidth={1.75} />
              </p>
              <p className="mt-2 text-[24px] font-medium leading-none tracking-[-0.01em] text-charcoal">
                {ROADMAP.mastery.value}
              </p>
            </div>
            <Chip>Pokaż wszystko</Chip>
          </div>
          <div className="mt-5 flex gap-3">
            <div className="flex h-[176px] flex-col justify-between pb-[2px] text-right text-[9.5px] leading-none text-silver">
              {["100%", "75%", "50%", "25%", "0%"].map((tick) => (
                <span key={tick}>{tick}</span>
              ))}
            </div>
            <div className="relative h-[176px] flex-1">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="absolute inset-x-0 border-t border-dashed border-ash" style={{ top: `${i * 25}%` }} />
              ))}
              <div className="absolute inset-x-0 top-[6px]">
                <AreaChart id="rm" values={[...ROADMAP.curve]} width={484} height={164} color="#2563eb" draw={ramp(f, -2, 10)} />
              </div>
            </div>
          </div>
          <div className="ml-[42px] mt-2 flex justify-between text-[9.5px] leading-none text-silver">
            <span>{ROADMAP.range[0]}</span>
            <span>{ROADMAP.range[1]}</span>
          </div>
        </div>

        <div className="space-y-4">
          {/* Today */}
          <div className="rounded-[12px] border border-ash px-[14px] pb-[8px] pt-[14px]" style={settle(f)}>
            <p className="text-[12px] font-medium leading-none text-charcoal">Na dziś</p>
            <ul className="mt-2">
              {ROADMAP.today.map((task, i) => {
                const Icon = TASK_ICONS[i];
                return (
                  <li
                    key={task.label}
                    className="-mx-1.5 flex h-[38px] items-center gap-2.5 rounded-[8px] px-1.5 text-[11.5px] text-charcoal"
                    style={{ backgroundColor: i === 0 ? `rgba(0,0,0,${0.035 * taskHover})` : undefined }}
                  >
                    <Icon className="size-[13px] text-slate" strokeWidth={1.75} />
                    {task.label}
                    <span className="ml-auto grid h-[22px] min-w-[22px] place-items-center rounded-[6px] bg-[#eff6ff] px-1.5 text-[10.5px] font-medium tabular-nums text-[#1d63d8]">
                      {task.count}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Shortcuts */}
          <div className="rounded-[12px] border border-ash px-[14px] pb-[10px] pt-[14px]" style={settle(f)}>
            <div className="flex items-center justify-between">
              <p className="text-[12px] font-medium leading-none text-charcoal">Skróty</p>
              <Chip icon={Sparkles}>Dostosuj</Chip>
            </div>
            <ul className="mt-1.5 space-y-1">
              {ROADMAP.shortcuts.map((item, i) => {
                const Icon = SHORTCUT_ICONS[i];
                return (
                  <li key={item.label} className="flex h-[40px] items-center gap-2.5">
                    <span className="grid size-[28px] place-items-center rounded-[7px] border border-ash">
                      <Icon className="size-[13px] text-slate" strokeWidth={1.75} />
                    </span>
                    <span className="leading-none">
                      <span className="block text-[11.5px] font-medium text-charcoal">{item.label}</span>
                      <span className="mt-1 block text-[10px] text-silver">{item.meta}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>

      {/* Lower cards, cut by the window's bottom edge as in the reference */}
      <div className="mt-4 grid grid-cols-3 gap-4" style={settle(f)}>
        {["Najmocniejsze tematy", "Źródła zadań", "Ostatnie sesje"].map((heading) => (
          <div key={heading} className="h-[140px] rounded-[12px] border border-ash px-[14px] pt-[14px]">
            <div className="flex items-center justify-between">
              <p className="text-[12px] font-medium leading-none text-charcoal">{heading}</p>
              <Chip>Pokaż</Chip>
            </div>
          </div>
        ))}
      </div>
    </Page>
  );
}

/* Powtórki ---------------------------------------------------------------- */

function Review({ frame: f, flip, pressed }: { frame: number; flip: number; pressed: boolean }) {
  const pendingIndex = (i: number) => ROADMAP.topics.slice(0, i).filter((t) => t.status === "pending").length;
  return (
    <Page>
      {/* Queue summary, the reference's pending / paid pair */}
      <div className="grid grid-cols-2 overflow-hidden rounded-[12px] border border-ash bg-canvas-muted" style={settle(f)}>
        <div className="flex items-start justify-between border-r border-ash px-4 py-3.5">
          <div>
            <p className="text-[11px] leading-none text-fog">Do powtórki</p>
            <p className="mt-2 text-[19px] font-medium leading-none text-charcoal">
              <Roll frame={f} at={flip} from={String(ROADMAP.review.pending)} to="0" />{" "}
              {f >= flip + 8 ? "tematów" : "tematy"}
            </p>
          </div>
          <PrimaryButton pressed={pressed}>Powtórz wszystkie</PrimaryButton>
        </div>
        <div className="flex items-start justify-between px-4 py-3.5">
          <div>
            <p className="text-[11px] leading-none text-fog">Opanowane</p>
            <p className="mt-2 text-[19px] font-medium leading-none text-charcoal">
              <Roll frame={f} at={flip + 10} from={ROADMAP.review.mastered.from} to={ROADMAP.review.mastered.to} /> tematów
            </p>
          </div>
          <Chip>Raport</Chip>
        </div>
      </div>

      <div className="mt-4" style={settle(f)}>
        <Chip icon={ListFilter} caret>
          Filtr
        </Chip>
      </div>

      <div className="mt-3.5 overflow-hidden rounded-[12px] border border-ash" style={settle(f)}>
        <div className="grid h-[32px] grid-cols-[1.6fr_1fr_1fr_0.8fr_0.6fr] items-center border-b border-ash px-3.5 text-[11px] font-medium leading-none text-charcoal">
          <span>Temat</span>
          <span>Dział</span>
          <span>Status</span>
          <span>Ostatnio</span>
          <span className="text-right">Wynik</span>
        </div>
        {ROADMAP.topics.map((row, i) => {
          const pending = row.status === "pending";
          const k = pendingIndex(i);
          const at = flip + k * 4;
          return (
            <div
              key={row.topic}
              className="grid h-[34px] grid-cols-[1.6fr_1fr_1fr_0.8fr_0.6fr] items-center border-b border-ash/70 px-3.5 text-[11px] leading-none text-charcoal last:border-b-0"
            >
              <span className="font-medium">{row.topic}</span>
              <span className="text-steel">{row.unit}</span>
              <span>
                {pending ? <StatusFlip frame={f} flipAt={at} from="pending" to="done" /> : <StatusPill status="done" />}
              </span>
              <span className="text-silver">{pending && f >= at ? "Dzisiaj" : pending ? "3 dni temu" : "Tydzień temu"}</span>
              <span className="text-right tabular-nums">
                {pending ? <Roll frame={f} at={at + 2} from={row.score} to={ROADMAP.reviewed[k]} /> : row.score}
              </span>
            </div>
          );
        })}
      </div>
    </Page>
  );
}
