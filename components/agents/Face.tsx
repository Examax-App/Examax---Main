"use client";

import { useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import type { BotAvatarType } from "bot-avatars";

const BotAvatar = dynamic(() => import("bot-avatars").then((m) => m.BotAvatar), { ssr: false });

/** An agent's face, Korepetytor AI's lavender circle unless told otherwise. Its box is there from the start; the drawing's code comes after the page. */
export function Face({ type = "circle", color, size, working = false, still = false, follow = false, seed }: { type?: BotAvatarType; color?: string; size: number; working?: boolean; still?: boolean; follow?: boolean; seed?: number }) {
  const box = useRef<HTMLSpanElement>(null);

  // The library looks only at a pointer within three of its own widths, and reads it from `pointermove` on the document. While this
  // face is on screen, a mouse farther away is passed on as one at the same angle, close enough to be looked at.
  useEffect(() => {
    const node = box.current;
    if (!follow || !node) return;
    const look = (event: PointerEvent) => {
      if (!event.isTrusted || event.pointerType !== "mouse") return;
      const { left, top, bottom, width, height } = node.getBoundingClientRect();
      if (bottom < 0 || top > window.innerHeight) return;
      const [x, y] = [left + width / 2, top + height / 2];
      const away = Math.hypot(event.clientX - x, event.clientY - y) / size;
      if (away <= 1) return;
      document.dispatchEvent(new PointerEvent("pointermove", { clientX: x + (event.clientX - x) / away, clientY: y + (event.clientY - y) / away }));
    };
    window.addEventListener("pointermove", look, { passive: true });
    return () => window.removeEventListener("pointermove", look);
  }, [follow, size]);

  return (
    <span ref={box} aria-hidden className="relative z-[1] block shrink-0" style={{ width: size, height: size }}>
      <BotAvatar type={type} color={color} size={size} state={working ? "working" : "default"} paused={still} interactive={follow} turn={still ? 0 : undefined} jumpEvery={follow ? 12 : 0} seed={seed} theme="light" />
    </span>
  );
}
