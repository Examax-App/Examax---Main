"use client";

import { useEffect, useState } from "react";
import { Check, Copy, X } from "lucide-react";
import { CORNER, CORNER_DARK, CORNER_LIGHT } from "@/components/brand/AssetCard";
import { BRAND_COLORS } from "@/lib/brand";
import { cn } from "@/lib/cn";

type Copied = { hex: string; ok: boolean };

const RESULT = { idle: { icon: Copy, text: "Kopiuj" }, ok: { icon: Check, text: "Skopiowano" }, failed: { icon: X, text: "Nie udało się skopiować" } };

/** The two brand colours; a click copies the code, and says so, or says that the browser refused. */
export function ColorCards() {
  const [copied, setCopied] = useState<Copied | null>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 2_000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = async (hex: string) => {
    try {
      await navigator.clipboard.writeText(hex);
      setCopied({ hex, ok: true });
    } catch {
      setCopied({ hex, ok: false });
    }
  };

  return (
    <div className="mt-12 grid gap-6 sm:grid-cols-2">
      {BRAND_COLORS.map(({ name, rgb, hex }) => {
        const dark = hex === "#000000";
        const mine = copied?.hex === hex ? copied : null;
        const { icon: Icon, text } = RESULT[mine ? (mine.ok ? "ok" : "failed") : "idle"];
        return (
          <button
            key={hex}
            type="button"
            onClick={() => copy(hex)}
            aria-label={`Kopiuj kod koloru ${name}, ${hex}`}
            className={cn(
              "focus-ring group relative flex cursor-pointer items-center rounded-cards border px-6 py-4 text-left text-body leading-5 sm:h-60 sm:justify-center",
              dark ? "border-black bg-black text-white" : "border-ash bg-white text-black",
            )}
          >
            <span>
              <span className="block font-medium">{name}</span>
              <span className={cn("mt-1 block", dark ? "text-[#a3a3a3]" : "text-steel")}>RGB {rgb}</span>
              <span className={cn("block", dark ? "text-[#a3a3a3]" : "text-steel")}>{hex}</span>
            </span>
            <span aria-hidden className={cn(CORNER, mine && "max-sm:w-auto max-sm:px-3 sm:opacity-100", dark ? CORNER_DARK : CORNER_LIGHT)}>
              <Icon className="size-4" strokeWidth={1.75} />
              <span className={mine ? undefined : "max-sm:hidden"}>{text}</span>
            </span>
          </button>
        );
      })}
      <p role="status" className="sr-only">
        {copied ? (copied.ok ? `Skopiowano ${copied.hex}` : `Nie udało się skopiować ${copied.hex}`) : ""}
      </p>
    </div>
  );
}
