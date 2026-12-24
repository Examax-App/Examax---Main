"use client";

import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/cn";

/*
 * How much of a study session's context is used (the user, 2026-11-13: "a
 * mini limit display showing how much of the context limit is left… the same
 * for either a quiz or the chat"): a 16px ring left of the send key, filling
 * as the conversation grows — grey, then amber past 70%, then red past 90%,
 * the ring alone. The same one in every composer (Composer, ai/Thread.tsx).
 * Before the first message it is empty and says what sending will start.
 * Hover, focus or a tap names the share.
 */

const SIZE = 16;
const STROKE = 2;
const RADIUS = (SIZE - STROKE) / 2;
const LENGTH = 2 * Math.PI * RADIUS;

export function ContextMeter({ share, fresh, left, limit }: { share: number; /** No message sent yet: the next one opens a session. */ fresh: boolean; left: number; limit: number }) {
  const percent = Math.round(share * 100);
  const tone = share > 0.9 ? "text-alert-red" : share >= 0.7 ? "text-[#d97706] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]" : "text-steel";
  const label = fresh ? `Nowa sesja nauki · zostało ${left} z ${limit} dziś` : `Kontekst sesji: ${percent}% wykorzystane`;
  return (
    <Tooltip content={label}>
      <button type="button" aria-label={label} className="grid size-8 shrink-0 place-items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-black/50">
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className={cn("size-4 -rotate-90", tone)} aria-hidden>
          <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" strokeWidth={STROKE} className="stroke-ash" />
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={LENGTH}
            strokeDashoffset={LENGTH * (1 - (fresh ? 0 : share))}
            className={cn("motion-safe:transition-[stroke-dashoffset] motion-safe:duration-300 motion-safe:ease-out", (fresh || share === 0) && "opacity-0")}
          />
        </svg>
      </button>
    </Tooltip>
  );
}
