"use client";

import { cn } from "@/lib/cn";

/*
 * Task content that isn't for copying (training and simulation): the stem, figures, options, tables, the
 * revealed key and solutions, the transcript. Nothing in it can be selected, copied, cut or dragged out; a
 * long press opens no callout. It stays in the accessibility tree, so a screen reader reads all of it, and the
 * page's context menu is left alone. The student's own fields inside it stay selectable and copyable.
 */

const OWN_FIELD = "input, textarea, [contenteditable=true]";

/** Whether an event starts in one of the student's own fields. */
const inOwnField = (event: React.SyntheticEvent) => !!(event.target as HTMLElement | null)?.closest?.(OWN_FIELD);

export const PROTECTED = "select-none [-webkit-touch-callout:none] [&_img]:[-webkit-user-drag:none] [&_input]:select-text [&_textarea]:select-text";

export function ProtectedContent({ as: Tag = "div", className, children, ...rest }: { as?: "div" | "section"; className?: string; children: React.ReactNode } & Omit<React.HTMLAttributes<HTMLElement>, "onCopy" | "onCut" | "onDragStart">) {
  const block = (event: React.SyntheticEvent) => {
    if (!inOwnField(event)) event.preventDefault();
  };
  return (
    <Tag {...rest} data-protected="" onCopy={block} onCut={block} onDragStart={block} className={cn(PROTECTED, className)}>
      {children}
    </Tag>
  );
}
