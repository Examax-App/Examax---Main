"use client";

import { useEffect, useState } from "react";
import { AppWindow, Images, Palette, Shapes, SpellCheck, Type } from "lucide-react";
import { cn } from "@/lib/cn";

const ICONS = { nazwa: SpellCheck, logotyp: Type, znak: Shapes, kolory: Palette, "zrzuty-ekranu": AppWindow, mockupy: Images };
export type BrandSectionId = keyof typeof ICONS;

/** A section counts as reached once its top passes this line. */
const REACHED_AT = 160;

/** The page's side menu: sticky, the section being read in black and the others faded. Hidden on phones and tablets. */
export function BrandNav({ items }: { items: Array<{ id: BrandSectionId; title: string }> }) {
  const [active, setActive] = useState(items[0].id);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const reached = items.filter(({ id }) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= REACHED_AT);
      setActive((reached.at(-1) ?? items[0]).id);
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, [items]);

  return (
    <nav aria-label="Na tej stronie" className="sticky top-10 flex flex-col gap-3 px-10 py-12">
      {items.map(({ id, title }) => {
        const Icon = ICONS[id];
        return (
          <a
            key={id}
            href={`#${id}`}
            aria-current={id === active ? "location" : undefined}
            className={cn("focus-ring flex h-7 items-center gap-2.5 rounded-[4px] text-body font-medium transition-colors", id === active ? "text-charcoal" : "text-fog hover:text-charcoal")}
          >
            <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
            {title}
          </a>
        );
      })}
    </nav>
  );
}
