"use client";

import { CalendarDays, CircleHelp, ClipboardList, FolderOpen, Gift, House, PenLine, Presentation, TrendingUp, Users, Wallet } from "lucide-react";
import { NavHeading, NavRow, RAIL_W, SIDEBAR_W, type NavGroup } from "@/components/hero-film/kit";
import { BrandMark } from "@/components/ui/BrandMark";
import { cn } from "@/lib/cn";

/*
 * Examax's own window, as the homepage and /simulation draw it (Shell in
 * hero-film/kit.tsx), but live: what is inside answers the visitor. The strip
 * and the menu are a picture and leave below 1024 px, where only the white
 * panel stays.
 */

const MENU: Record<"tutor" | "student", NavGroup[]> = {
  tutor: [
    {
      heading: "",
      items: [
        { label: "Dziś", icon: House },
        { label: "Kalendarz", icon: CalendarDays },
        { label: "Uczniowie", icon: Users },
      ],
    },
    {
      heading: "Lekcje",
      items: [
        { label: "Tablice", icon: PenLine },
        { label: "Materiały", icon: FolderOpen },
        { label: "Prace domowe", icon: ClipboardList },
      ],
    },
    {
      heading: "Wgląd",
      items: [
        { label: "Postępy", icon: TrendingUp },
        { label: "Zarobki", icon: Wallet },
      ],
    },
  ],
  student: [
    {
      heading: "",
      items: [
        { label: "Lekcje", icon: CalendarDays },
        { label: "Prace domowe", icon: ClipboardList },
        { label: "Tablice", icon: PenLine },
        { label: "Postępy", icon: TrendingUp },
      ],
    },
  ],
};

export function AppWindow({
  menu = "tutor",
  active,
  person,
  title,
  right,
  className,
  children,
}: {
  menu?: keyof typeof MENU;
  /** The lit row of the menu. */
  active: string;
  /** Who is signed in, at the strip's foot. */
  person: React.ReactNode;
  title: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex font-inter text-charcoal lg:rounded-[14px] lg:border lg:border-smoke lg:bg-ash lg:py-[5px] lg:pr-[5px]", className)}>
      <div aria-hidden className="hidden shrink-0 select-none flex-col items-center pt-1 lg:flex" style={{ width: RAIL_W }}>
        <span className="grid size-8 place-items-center rounded-full bg-charcoal">
          <BrandMark className="size-[15px] text-white" />
        </span>
        <span className="mt-3 grid size-[34px] place-items-center rounded-[9px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
          <Presentation className="size-4 text-slate" strokeWidth={1.75} />
        </span>
        <span className="mt-auto flex flex-col items-center gap-3.5 pb-3">
          <Gift className="size-[15px] text-slate" strokeWidth={1.75} />
          <CircleHelp className="size-[15px] text-slate" strokeWidth={1.75} />
          {person}
        </span>
      </div>
      <div aria-hidden className="mr-[5px] hidden shrink-0 select-none rounded-[10px] bg-paper-mist px-2.5 pt-3.5 lg:block" style={{ width: SIDEBAR_W }}>
        <p className="flex h-[34px] items-start px-2 text-body font-medium leading-none">{menu === "tutor" ? "Korepetycje" : "Nauka"}</p>
        {MENU[menu].map(({ heading, items }) => (
          <div key={heading}>
            {heading ? <NavHeading>{heading}</NavHeading> : null}
            <ul className="space-y-0.5">
              {items.map((item) => (
                <NavRow key={item.label} item={item} on={item.label === active} />
              ))}
            </ul>
          </div>
        ))}
      </div>
      <AppPanel title={title} right={right} className="flex-1">
        {children}
      </AppPanel>
    </div>
  );
}

/** The window's white main panel by itself, with its title bar. */
export function AppPanel({ title, right, className, children }: { title: React.ReactNode; right?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex min-w-0 flex-col overflow-hidden rounded-[10px] border border-ash bg-white", className)}>
      <div className="flex h-[46px] shrink-0 items-center justify-between gap-3 border-b border-ash px-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-2 whitespace-nowrap text-body font-medium leading-6 text-charcoal">{title}</div>
        {right}
      </div>
      <div className="relative min-h-0 flex-1">{children}</div>
    </div>
  );
}
