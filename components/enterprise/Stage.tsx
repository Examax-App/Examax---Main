"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Plays a picture's one movement the first time it comes on screen. The server
 * sends the finished picture; only a picture still below the screen is wound
 * back ("wait") and then let go ("play"), with CSS transitions the parts carry
 * (LATE and AWAY in pieces.tsx). With reduced motion it is never wound back.
 */
export function Stage({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<"wait" | "play">();
  useEffect(() => {
    const node = ref.current;
    if (!node || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (node.getBoundingClientRect().top < window.innerHeight) return;
    setStage("wait");
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setStage("play");
        observer.disconnect();
      },
      { threshold: 0.5 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} aria-hidden data-stage={stage} className={className}>
      {children}
    </div>
  );
}
