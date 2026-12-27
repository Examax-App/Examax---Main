"use client";

import { CalendarDays, FileText, ListChecks, LockOpen, RefreshCcw } from "lucide-react";
import { appNav, ROADMAP } from "@/components/hero-film/demoData";
import { AreaChart, Chip, Shell } from "@/components/hero-film/kit";
import { FrameAt } from "@/components/hero-film/frame";
import { CardFeed } from "@/components/enterprise/CardFeed";
import { SampleNote } from "@/components/enterprise/pieces";

/* A client file because the film's kit is one: its icons can't be handed over from the server. The cards are CardFeed. */

/**
 * The student's Roadmapa, drawn at the film's 1200px and scaled to 710px, with
 * what the student did arriving over its lower right corner. On a phone the
 * window is moved left past its sidebar, so the chart is what shows, with one
 * card over its foot.
 */
export function SchoolsWindow() {
  return (
    <div aria-hidden inert className="relative mx-auto h-[322px] w-full select-none md:h-[372px] md:w-[710px]">
      {/* The soft outer frame, and the window in it: both fade out at the foot. */}
      <div className="absolute inset-0 max-md:overflow-hidden md:-inset-x-3 md:-top-3 [mask-image:linear-gradient(to_bottom,#000_62%,transparent_97%)]">
        <div className="absolute inset-0 hidden rounded-t-[20px] border border-b-0 border-white bg-white/50 shadow-[0_0_0_1px_rgb(0_0_0/0.04)] md:block" />
        <div className="absolute left-[-128px] top-0 h-[640px] w-[1200px] origin-top-left scale-[0.55] md:left-3 md:top-3 md:scale-[0.5917]">
          <FrameAt frame={600}>
            <Shell nav={appNav(3)} active="Roadmapa" title="Roadmapa" titleKey="roadmap">
              <div className="absolute inset-0 px-[30px] pt-[18px]">
                <Chip icon={CalendarDays} caret>
                  Ostatnie 30 dni
                </Chip>
                <div className="mt-4 flex gap-4">
                  <Mastery />
                  <div className="w-[297px] shrink-0 space-y-4">
                    <div className="rounded-[12px] border border-ash p-[16px]">
                      <p className="text-[14px] font-medium leading-none text-charcoal">Na dziś</p>
                      {TODAY.map((row) => (
                        <p key={row.label} className="mt-[17px] flex items-center gap-2.5 text-[13px] leading-none text-slate">
                          <row.icon className="size-[14px]" strokeWidth={1.75} />
                          {row.label}
                        </p>
                      ))}
                    </div>
                    {/* Its right side lies under the cards, so the rows are short. */}
                    <div className="h-[230px] rounded-[12px] border border-ash p-[16px]">
                      <p className="text-[14px] font-medium leading-none text-charcoal">Skróty</p>
                      {SHORTCUTS.map((row) => (
                        <p key={row.label} className="max-lg:hidden mt-[14px] flex items-center gap-2.5 text-[13px] leading-none text-slate">
                          <span className="grid size-[28px] place-items-center rounded-[7px] border border-ash">
                            <row.icon className="size-[14px]" strokeWidth={1.75} />
                          </span>
                          {row.label}
                        </p>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="-mt-[70px] flex w-[580px] gap-4">
                  {FOOT.map((panel) => (
                    <div key={panel.title} className="h-[150px] flex-1 rounded-[12px] border border-ash p-[16px] text-[13px] leading-none text-slate">
                      <p className="font-medium text-charcoal">{panel.title}</p>
                      {panel.rows.map(([label, value]) => (
                        <p key={label} className="mt-[13px] flex justify-between">
                          {label}
                          <span className="tabular-nums text-steel">{value}</span>
                        </p>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </Shell>
          </FrameAt>
        </div>
      </div>
      <SampleNote className="absolute right-4 top-2.5 text-[8px] leading-4" />
      <div className="absolute bottom-0 left-[595px] z-10 hidden w-[240px] [mask-image:linear-gradient(to_bottom,#000_58%,transparent_96%)] md:block md:max-lg:left-[480px]">
        <CardFeed of="student" show={2} className="pb-[8px]" />
      </div>
      <div className="absolute inset-x-0 bottom-3 z-20 mx-auto w-[240px] md:hidden">
        <CardFeed of="student" show={1} />
      </div>
    </div>
  );
}

const TODAY = [
  { icon: RefreshCcw, label: "Powtórz błędne zadania" },
  { icon: ListChecks, label: "Dokończ dział: Funkcje" },
  { icon: LockOpen, label: "Odblokuj nowe tematy" },
];

const SHORTCUTS = [
  { icon: FileText, label: "Arkusze CKE" },
  { icon: CalendarDays, label: "Zaplanowane" },
];

const FOOT = [
  { title: "Najmocniejsze tematy", rows: [["Równania liniowe", "94%"], ["Potęgi", "91%"]] },
  { title: "Źródła zadań", rows: [["Matura, maj 2025", "24"], ["Matura, maj 2024", "18"]] },
];

function Mastery() {
  return (
    <div className="h-[290px] w-[580px] shrink-0 rounded-[12px] border border-ash p-[18px]">
      <p className="text-[13px] leading-none text-fog">{ROADMAP.mastery.label}</p>
      <p className="mt-2 text-[24px] font-medium leading-none text-charcoal">{ROADMAP.mastery.value}</p>
      <div className="mt-5 flex gap-3">
        <div className="flex h-[176px] flex-col justify-between text-right text-[10px] leading-none text-fog">
          {["100%", "75%", "50%", "25%", "0%"].map((tick) => (
            <span key={tick}>{tick}</span>
          ))}
        </div>
        <div className="relative h-[176px] flex-1">
          {[0, 25, 50, 75, 100].map((top) => (
            <div key={top} className="absolute inset-x-0 border-t border-dashed border-ash" style={{ top: `${top}%` }} />
          ))}
          <div className="absolute inset-x-0 top-[6px]">
            <AreaChart id="schools-hero" values={[...ROADMAP.curve]} width={492} height={164} color="#2563eb" draw={1} />
          </div>
        </div>
      </div>
    </div>
  );
}
