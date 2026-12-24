"use client";

import { BotAvatar, botAvatarPalette, type BotAvatarType } from "bot-avatars";
import { useDashboardDark } from "@/components/dashboard/DashboardShell";
import type { Agent } from "@/lib/dashboard/types";
import { cn } from "@/lib/cn";

/*
 * The faces of Korepetytor AI's section: the bot-avatars bodies the landing
 * page's agent window and /agents use (components/mockups/AgentShowcase.tsx),
 * drawn in the library's own plastic. Korepetytor AI is the lavender circle
 * the landing page gives it; a student's agent wears the body and colour
 * picked in its builder (Grok Bot's "Create New Bot": shapes, then swatches).
 */

/** Korepetytor AI's own body, as the landing page's agent window draws it. */
export const TUTOR_FACE: { type: BotAvatarType; color?: string } = { type: "circle" };

/** The bodies offered in the builder, in Grok's grid order. */
export const FACE_TYPES: BotAvatarType[] = ["circle", "cloud", "square", "star", "blob", "pebble", "flower", "drop", "pill", "triangle", "clover", "puddle", "hexagon", "ghost", "cat", "droid", "mech", "alien"];

/** Grok's swatches; `undefined` keeps the body's own colour. */
export const FACE_COLORS: Array<{ label: string; value: string | undefined }> = [
  { label: "Własny", value: undefined },
  { label: "Biały", value: "#f5f5f4" },
  { label: "Brązowy", value: "#a16207" },
  { label: "Czerwony", value: "#ef4444" },
  { label: "Pomarańczowy", value: "#f97316" },
  { label: "Żółty", value: "#f59e0b" },
  { label: "Zielony", value: "#22c55e" },
  { label: "Morski", value: "#14b8a6" },
  { label: "Niebieski", value: "#3b82f6" },
  { label: "Fioletowy", value: "#8b5cf6" },
  { label: "Różowy", value: "#ec4899" },
  { label: "Szary", value: "#71717a" },
];

/*
 * On the dark theme the plastic keeps its form but loses the white hot spot
 * and rim — a light reflection reads as a glare against black. What is left
 * is lit by the body's own colour, so the face still turns and shades. The
 * colour itself is stepped down too: at full saturation and lightness it
 * glows like a sweet against black rather than sitting on it.
 */
const DARK_LIGHTING = { highlight: 0.12, rim: 0, spread: 0.6, shadow: 0.45, brightness: 0.8, saturation: 0.6 };

export type FaceState = "default" | "working" | "sleeping";

/** Bodies too pale to tint a page with; they lend it Korepetytor AI's lavender instead. */
const PALE = new Set<BotAvatarType>(["ghost", "droid", "cloud", "mech"]);

/**
 * The colour a tutor brings to its conversation — the glow at the top, the
 * ticks of its steps: its picked swatch, else its body's own colour.
 */
export function faceColor(agent: Agent | null | undefined): string {
  const type = (agent?.face as BotAvatarType | undefined) ?? TUTOR_FACE.type;
  const color = agent?.color ?? botAvatarPalette[type];
  if (!agent?.color && PALE.has(type)) return botAvatarPalette.circle;
  if (color === "#f5f5f4" || color === "#71717a") return botAvatarPalette.circle;
  return color;
}

/**
 * An agent's face, or Korepetytor AI's when `agent` is null. It sits on its
 * own layer so a hop never hides under the next row (the canvas spills past
 * its box by design). `still` freezes it for small marks in long lists;
 * `snapshot` draws it flat and frozen, no plastic and no motion — the
 * tutor's mark beside a conversation's name in the sidebar.
 */
export function AgentFace({ agent, type, color, size = 28, state = "default", still = false, snapshot = false, interactive = false, jumpEvery, seed, className }: { agent?: Agent | null; type?: BotAvatarType; color?: string; size?: number; state?: FaceState; still?: boolean; snapshot?: boolean; interactive?: boolean; jumpEvery?: number; seed?: number; className?: string }) {
  const body = type ?? ((agent?.face as BotAvatarType | undefined) ?? TUTOR_FACE.type);
  const tint = type ? color : agent ? agent.color : TUTOR_FACE.color;
  const dark = useDashboardDark();
  const lit = dark && !snapshot ? DARK_LIGHTING : null;
  return (
    <span aria-hidden className={cn("relative z-[1] inline-flex shrink-0", className)}>
      <BotAvatar type={body} color={tint} size={size} state={state} paused={still || snapshot} interactive={interactive && !snapshot} jumpEvery={jumpEvery} seed={snapshot ? 0 : seed} shading={snapshot ? "flat" : undefined} turn={snapshot ? 0 : undefined} theme={dark ? "dark" : "light"} {...lit} />
    </span>
  );
}

/** A face's shadow on the frost: a soft grey oval under it, never its colour; none on the dark theme, where it would glow. */
export function GroundShadow({ faint = false }: { faint?: boolean }) {
  return <span aria-hidden className={cn("absolute -bottom-3 h-5 w-20 rounded-[50%] blur-md [html[data-dashboard-theme=dark]_&]:hidden", faint ? "bg-[rgb(0_0_0/0.07)]" : "bg-[rgb(0_0_0/0.13)]")} />;
}
