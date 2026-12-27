"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import { BlueprintSlide } from "@/components/brand/Blueprint";
import type { BrandSlide } from "@/lib/brand";
import { cn } from "@/lib/cn";

const ROUND = "focus-ring grid size-10 shrink-0 cursor-pointer place-items-center rounded-buttons border border-white/15 bg-black text-white transition-colors hover:bg-[#262626] aria-disabled:cursor-default aria-disabled:text-white/30 aria-disabled:hover:bg-black";

/**
 * A slider's picture, larger, in the middle of the screen: the close over its corner, its name, the arrows and the download under it.
 * A native modal dialog, so the focus stays inside and Esc closes it; `onClose` gets the picture last shown.
 */
export function Viewer({ label, slides, start, dark, onClose }: { label: string; slides: BrandSlide[]; start: number; dark: boolean; onClose: (index: number) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const download = useRef<HTMLAnchorElement>(null);
  const [index, setIndex] = useState(start);
  const slide = slides[index];
  // At an end the arrow stays focusable (aria-disabled), so the keys go on working.
  const step = (by: number) => setIndex((now) => Math.min(slides.length - 1, Math.max(0, now + by)));

  useEffect(() => {
    const element = dialog.current;
    if (!element?.open) element?.showModal();
    download.current?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onClose={() => onClose(index)}
      // The dialog has no padding, so a click on the element itself is a click on the backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") step(-1);
        if (event.key === "ArrowRight") step(1);
      }}
      // As wide as fits: 1200px, the screen less 24px a side, or what its height leaves with the rows over and under it.
      className="brand-view m-auto w-[min(1200px,calc(100vw-48px),calc((100dvh-184px)*40/21))] max-w-none overflow-visible bg-transparent text-white outline-none backdrop:bg-black/90 backdrop:backdrop-blur-sm max-sm:w-[calc(100vw-48px)]"
    >
      <button type="button" aria-label="Zamknij" onClick={() => dialog.current?.close()} className={cn(ROUND, "absolute -top-[52px] right-0")}>
        <X className="size-4" strokeWidth={2} aria-hidden />
      </button>
      <div className={cn("relative aspect-[40/21] overflow-hidden rounded-cards", dark ? "bg-black" : "bg-white")}>
        {slide.blueprint ? (
          <BlueprintSlide art={slide.blueprint} />
        ) : (
          <Image key={slide.file} src={slide.file} alt={slide.alt} fill loading="eager" quality={90} sizes="(min-width: 1248px) 1200px, calc(100vw - 48px)" className="object-cover" />
        )}
      </div>
      <div className="mt-4 flex items-center gap-2 max-sm:flex-wrap">
        <p aria-live="polite" className="min-w-0 flex-1 text-body text-white max-sm:mb-2 max-sm:basis-full">
          {slide.alt}
        </p>
        <button type="button" aria-label="Poprzedni" aria-disabled={index === 0} onClick={() => step(-1)} className={ROUND}>
          <ChevronLeft className="size-4" strokeWidth={2} aria-hidden />
        </button>
        <button type="button" aria-label="Następny" aria-disabled={index === slides.length - 1} onClick={() => step(1)} className={ROUND}>
          <ChevronRight className="size-4" strokeWidth={2} aria-hidden />
        </button>
        <a
          href={slide.file}
          download
          ref={download}
          className="focus-ring inline-flex h-10 items-center gap-2 rounded-buttons border border-white bg-white px-4 text-body font-medium text-charcoal transition-colors hover:bg-[#e5e5e5] max-sm:ml-auto"
        >
          <Download className="size-4" strokeWidth={1.75} aria-hidden />
          Pobierz
        </a>
      </div>
    </dialog>
  );
}
