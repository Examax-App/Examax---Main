"use client";

import { useEffect, useState, type InputHTMLAttributes, type Ref } from "react";
import { Field, field } from "@/components/dashboard/kit";

const KINDS = {
  first: { label: "Imię", autoComplete: "given-name", wrong: "Wpisz prawidłowe imię." },
  last: { label: "Nazwisko", autoComplete: "family-name", wrong: "Wpisz prawidłowe nazwisko." },
} as const;

/**
 * Imię or Nazwisko. A wrong one is called out once typing pauses, never mid-word. Not on blur: the line
 * would push the form's button down between the press and the release, and the click would be lost.
 */
export function NameField({
  id,
  kind,
  value,
  onValue,
  wrong,
  error = null,
  size,
  tone,
  ref,
  ...input
}: {
  id: string;
  kind: keyof typeof KINDS;
  value: string;
  onValue: (value: string) => void;
  wrong: boolean;
  /** Another problem with the value (too long), said at once. */
  error?: string | null;
  size?: string;
  tone?: string;
  ref?: Ref<HTMLInputElement>;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "value" | "size" | "onChange" | "onBlur" | "className">) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), 600);
    return () => window.clearTimeout(timer);
  }, [value]);
  const said = error ?? (wrong && settled === value ? KINDS[kind].wrong : null);
  return (
    <Field label={KINDS[kind].label} optional={kind === "last"} htmlFor={id} error={said ? <span id={`${id}-error`}>{said}</span> : null}>
      <input
        ref={ref}
        id={id}
        autoComplete={KINDS[kind].autoComplete}
        value={value}
        aria-invalid={said !== null}
        aria-describedby={said ? `${id}-error` : undefined}
        onChange={(event) => onValue(event.target.value)}
        className={field({ size, tone: said ? "border-alert-red focus-visible:border-alert-red" : tone })}
        {...input}
      />
    </Field>
  );
}
