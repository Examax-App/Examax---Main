"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DownloadButton } from "@/components/brand/AssetCard";
import { BlueprintSlide } from "@/components/brand/Blueprint";
import { Viewer } from "@/components/brand/Viewer";
import type { BrandSlide } from "@/lib/brand";
import { cn } from "@/lib/cn";

const ARROW = "focus-ring grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-[#171717] transition-colors hover:bg-[#f5f5f5] disabled:cursor-default disabled:text-[#d4d4d4] disabled:hover:bg-transparent";

/**
 * Pictures side by side, the neighbours fading at the section's edges, with a pill of arrows and a dot for each; on a phone the pill is under the picture.
 * The row scrolls by itself (swipe, trackpad, arrow keys) and the pill follows it. A click on a picture opens it larger (Viewer); its corner button downloads it.
 */
export function Slider({ label, slides, dark = false }: { label: string; slides: BrandSlide[]; dark?: boolean }) {
  const row = useRef<HTMLUListElement>(null);
  const [current, setCurrent] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  /** Where the press began: a drag that ends on the same picture is not a click. */
  const press = useRef(0);

  useEffect(() => {
    const list = row.current;
    if (!list) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const step = (list.children[1] as HTMLElement | undefined)?.offsetLeft ?? 0;
      const first = (list.children[0] as HTMLElement).offsetLeft;
      if (step > first) setCurrent(Math.round(list.scrollLeft / (step - first)));
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(read);
    };
    list.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      list.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  const go = (index: number) => {
    const list = row.current;
    const target = list?.children[index] as HTMLElement | undefined;
    if (!list || !target) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({ left: target.offsetLeft - (list.children[0] as HTMLElement).offsetLeft, behavior: still ? "auto" : "smooth" });
  };

  const close = (index: number) => {
    setOpen(null);
    go(index);
    row.current?.children[index]?.querySelector("button")?.focus({ preventScroll: true });
  };

  return (
    <div role="group" aria-roledescription="karuzela" aria-label={label} className="relative -mx-8 mt-12 sm:-mx-12">
      <ul
        ref={row}
        tabIndex={0}
        aria-label={`${label}: przewijaj strzałkami`}
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain scroll-px-8 px-8 outline-none [-webkit-mask-image:linear-gradient(90deg,transparent,black_2rem,black_calc(100%-2rem),transparent)] [mask-image:linear-gradient(90deg,transparent,black_2rem,black_calc(100%-2rem),transparent)] [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-electric-blue sm:scroll-px-12 sm:px-12 sm:[-webkit-mask-image:linear-gradient(90deg,transparent,black_3rem,black_calc(100%-3rem),transparent)] sm:[mask-image:linear-gradient(90deg,transparent,black_3rem,black_calc(100%-3rem),transparent)] [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((slide, index) => (
          <li key={slide.file} aria-label={`${index + 1} z ${slides.length}`} className="relative w-full shrink-0 snap-start">
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={`Powiększ: ${slide.alt}`}
              onPointerDown={(event) => {
                press.current = event.clientX;
              }}
              onClick={(event) => {
                // A click by key has no pointer (detail 0).
                if (event.detail === 0 || Math.abs(event.clientX - press.current) < 8) setOpen(index);
              }}
              className={cn("focus-ring relative block aspect-[40/21] w-full cursor-zoom-in overflow-hidden rounded-largecards border", dark ? "border-black bg-black" : "border-ash bg-white")}
            >
              {slide.blueprint ? (
                <BlueprintSlide art={slide.blueprint} />
              ) : (
                <Image src={slide.file} alt="" fill quality={90} sizes="(min-width: 1112px) 712px, 100vw" className="object-cover" />
              )}
            </button>
            <DownloadButton href={slide.file} label={`Pobierz: ${slide.alt}`} dark={dark} compact />
          </li>
        ))}
      </ul>

      <div className="mx-auto mt-4 flex h-10 w-fit items-center gap-2 rounded-full border border-black/10 bg-white px-1 sm:absolute sm:bottom-4 sm:left-1/2 sm:mt-0 sm:h-[34px] sm:-translate-x-1/2 sm:gap-2 sm:px-0 md:gap-6">
        <button type="button" aria-label="Poprzedni slajd" disabled={current === 0} onClick={() => go(current - 1)} className={ARROW}>
          <ChevronLeft className="size-4" strokeWidth={2} aria-hidden />
        </button>
        <div className="flex items-center sm:gap-1">
          {slides.map((slide, index) => (
            <button
              key={slide.file}
              type="button"
              aria-label={`Slajd ${index + 1} z ${slides.length}`}
              aria-current={index === current ? "true" : undefined}
              onClick={() => go(index)}
              className="focus-ring cursor-pointer rounded-full p-1"
            >
              <span aria-hidden className={cn("block h-1.5 rounded-full transition-all duration-300 motion-reduce:transition-none sm:h-2", index === current ? "w-5 bg-[#171717] sm:w-6" : "w-1.5 bg-[#d4d4d4] sm:w-2")} />
            </button>
          ))}
        </div>
        <button type="button" aria-label="Następny slajd" disabled={current === slides.length - 1} onClick={() => go(current + 1)} className={ARROW}>
          <ChevronRight className="size-4" strokeWidth={2} aria-hidden />
        </button>
      </div>

      {open !== null ? <Viewer label={label} slides={slides} start={open} dark={dark} onClose={close} /> : null}
    </div>
  );
}
