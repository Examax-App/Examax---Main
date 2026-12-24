"use client";

import { useLayoutEffect, useRef } from "react";

/** The smallest scale a display formula is set at to fit its column; below it, the formula scrolls sideways instead. */
const MIN_SCALE = 0.7;

/**
 * A display formula that still doesn't fit after wrapping (one fraction wider than a phone's column) is scaled down
 * until it does, never below MIN_SCALE. The TeX and the font stay as they are; only the size changes, and it is measured
 * again whenever the column's width changes. A formula that fits is left at full size.
 */
export function FitMath({ html, className }: { html: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = "";
      const { scrollWidth, clientWidth } = el;
      if (clientWidth > 0 && scrollWidth > clientWidth + 1) el.style.fontSize = `${Math.max(MIN_SCALE, Math.floor((clientWidth / scrollWidth) * 100) / 100)}em`;
    };
    fit();
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      // Only a change of the column's width matters; the formula's own resize (from fit) is ignored.
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fit();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [html]);
  return <span ref={ref} className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}
