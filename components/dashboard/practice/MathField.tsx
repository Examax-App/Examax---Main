"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { CkeInline } from "@/lib/cke/markdown";
import { accept, openBrackets, pasteMath, spokenMath, storeMath, suggest, typedMath, typeInput } from "@/lib/cke/mathInput";

/*
 * A maths answer field (brief M1, 14 Dec 2026): one plain field, the maths set in the text itself as it is typed.
 * "x^2" reads x², "sqrt(16)" √16, "3/4" 3⁄4, "<=" ≤, "pi" π (lib/cke/mathInput.ts). A plain input keeps the caret,
 * selection, IME and every soft keyboard native on every platform; Backspace right after a conversion gives back
 * what was typed, and a paste is converted the same way. What reaches `onChange` is the stored form, its maths in
 * $…$, which every CKE text renderer already shows. A screen reader hears the maths in words (aria-describedby).
 *
 * M1b (15 Dec 2026): with the caret at the end, one suggestion shows in grey after it while a maths word is being
 * started ("sq" → "rt → √("); Tab, → or a tap takes it, any other key ignores it. A bracket still open shows its ")"
 * in grey; → steps over it. Both are drawn over the field (a mirror of its text), never part of its value.
 */

type FieldProps = {
  /** The stored answer (its maths in $…$). */
  value: string;
  onChange: (stored: string) => void;
  /** Several lines (the sheet's "Rozwiązanie"); one line otherwise, with Enter as `onEnter`. */
  multiline?: boolean;
  rows?: number;
  locked?: boolean;
  onEnter?: () => void;
  /** The arkusz's own look: literal paper colours, no tokens. */
  sheet?: boolean;
  id?: string;
  "aria-label"?: string;
  className?: string;
};

/** Keys that move the caret: they end a raised exponent ("the caret leaves it on → or a click"). */
const MOVES = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "Tab", "PageUp", "PageDown"]);

/** What the grey overlay copies from the field, so its text sits exactly where the field's does. */
const MIRRORED = ["font-family", "font-size", "font-weight", "font-style", "font-feature-settings", "font-variation-settings", "letter-spacing", "word-spacing", "line-height", "text-indent", "text-transform", "padding-top", "padding-right", "padding-bottom", "padding-left", "border-top-width", "border-right-width", "border-bottom-width", "border-left-width", "box-sizing", "tab-size"];

export function MathField({ value, onChange, multiline = false, rows, locked = false, onEnter, sheet = false, id, className, ...rest }: FieldProps) {
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const mirror = useRef<HTMLSpanElement>(null);
  // The overlay shows only while the field has focus and the caret stands at the end of its text.
  const [atEnd, setAtEnd] = useState(false);
  const caret = useRef<number | null>(null);
  const script = useRef(false);
  const undo = useRef<{ text: string; caret: number; before: { text: string; caret: number } } | null>(null);
  const spokenId = useId();
  const [typed, setTyped] = useState(() => typedMath(value));
  const [seen, setSeen] = useState(value);
  // A new value from outside (another task, a restored draft) replaces what the field shows; its own echo doesn't.
  if (value !== seen) {
    setSeen(value);
    if (value !== storeMath(typed)) setTyped(typedMath(value));
  }

  useLayoutEffect(() => {
    if (caret.current === null || !field.current) return;
    field.current.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });

  const show = (text: string, at: number) => {
    caret.current = at;
    setAtEnd(at === text.length && document.activeElement === field.current);
    setTyped(text);
    const stored = storeMath(text);
    setSeen(stored);
    onChange(stored);
  };

  const change = (text: string, at: number) => {
    const next = typeInput(typed, multiline ? text : text.replace(/\n/g, " "), at, script.current);
    script.current = next.script;
    undo.current = next.undo ? { text: next.text, caret: next.caret, before: next.undo } : null;
    show(next.text, next.caret);
  };

  const spoken = spokenMath(typed);
  const Tag = multiline ? "textarea" : "input";

  const suggestion = atEnd && !locked ? suggest(typed) : null;
  const closing = atEnd && !locked && !suggestion ? openBrackets(typed) : 0;
  const ghost = suggestion ? `${suggestion.rest} → ${suggestion.sign}` : ")".repeat(closing);

  const take = () => {
    if (!suggestion) return;
    const text = accept(typed, suggestion);
    script.current = false;
    // Backspace right after it gives back the letters, as after any conversion.
    undo.current = { text, caret: text.length, before: { text: typed, caret: typed.length } };
    show(text, text.length);
  };

  const track = (element: HTMLInputElement | HTMLTextAreaElement) => setAtEnd(element.selectionStart === element.selectionEnd && element.selectionEnd === element.value.length && document.activeElement === element);

  // The overlay sits over the field, with its box and type, scrolled as the field is.
  useLayoutEffect(() => {
    const element = field.current;
    const over = mirror.current;
    if (!element || !over) return;
    const style = getComputedStyle(element);
    for (const property of MIRRORED) over.style.setProperty(property, style.getPropertyValue(property));
    Object.assign(over.style, { top: `${element.offsetTop}px`, left: `${element.offsetLeft}px`, width: `${element.offsetWidth}px`, height: `${element.offsetHeight}px` });
    over.scrollTop = element.scrollTop;
    over.scrollLeft = element.scrollLeft;
  });

  return (
    <span className="relative block min-w-0">
      <Tag
        ref={field}
        id={id}
        aria-label={rest["aria-label"]}
        aria-describedby={spoken !== typed ? spokenId : undefined}
        autoComplete="off"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        rows={multiline ? rows : undefined}
        // A locked sheet stays readable in the report; a locked practice line is disabled, as before.
        readOnly={sheet && locked}
        disabled={!sheet && locked}
        value={typed}
        onChange={(event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(event.target.value, event.target.selectionStart ?? event.target.value.length)}
        onPaste={(event: React.ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
          const pasted = event.clipboardData.getData("text/plain");
          if (!pasted || locked) return;
          event.preventDefault();
          const element = event.currentTarget;
          const start = element.selectionStart ?? typed.length;
          const end = element.selectionEnd ?? start;
          const piece = pasteMath(multiline ? pasted : pasted.replace(/\s*\n\s*/g, " "));
          script.current = false;
          undo.current = null;
          show(typed.slice(0, start) + piece + typed.slice(end), start + piece.length);
        }}
        onSelect={(event: React.SyntheticEvent<HTMLInputElement | HTMLTextAreaElement>) => track(event.currentTarget)}
        onFocus={(event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => track(event.currentTarget)}
        onKeyDown={(event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
          const plain = !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey && !event.nativeEvent.isComposing;
          // The suggestion is taken with Tab or →; with none, → steps over a grey ")".
          if (plain && suggestion && (event.key === "Tab" || event.key === "ArrowRight")) {
            event.preventDefault();
            take();
            return;
          }
          if (plain && closing > 0 && event.key === "ArrowRight") {
            event.preventDefault();
            script.current = false;
            change(`${typed})`, typed.length + 1);
            return;
          }
          if (MOVES.has(event.key)) script.current = false;
          const element = event.currentTarget;
          // Backspace right after a conversion: back to what was typed, in one step.
          if (event.key === "Backspace" && undo.current && element.value === undo.current.text && element.selectionStart === undo.current.caret && element.selectionEnd === undo.current.caret) {
            event.preventDefault();
            const { before } = undo.current;
            undo.current = null;
            script.current = false;
            show(before.text, before.caret);
            return;
          }
          if (!multiline && event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            onEnter?.();
          }
        }}
        onPointerDown={() => {
          script.current = false;
          undo.current = null;
        }}
        onBlur={() => {
          script.current = false;
          setAtEnd(false);
        }}
        // 16 px on a phone: no zoom on focus (iOS zooms into anything smaller); from sm up, the caller's own size.
        className={`${className ?? ""} max-sm:text-base`}
        // Inter's own maths signs first ("Inter Math", app/globals.css), so √ ≤ π ⁿ never come from another font.
        style={{ fontFamily: '"Inter Math", "Inter", "Inter Fallback", ui-sans-serif, system-ui, sans-serif' }}
      />
      <span ref={mirror} aria-hidden className={`pointer-events-none absolute overflow-hidden border-solid border-transparent ${multiline ? "whitespace-pre-wrap break-words" : "whitespace-pre"} ${ghost ? "" : "hidden"}`}>
        <span className="invisible">{typed}</span>
        <span
          data-math-ghost=""
          className={`pointer-events-auto cursor-pointer ${sheet ? "text-[#9a9a9a]" : "text-silver"}`}
          // A tap takes it without moving the caret or the focus. Only mousedown is prevented: WebKit drops a tap's
          // click when its pointerdown is.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => (suggestion ? take() : closing > 0 ? change(`${typed})`, typed.length + 1) : undefined)}
        >
          {ghost}
        </span>
      </span>
      {spoken !== typed ? (
        <span id={spokenId} className="sr-only">
          {spoken}
        </span>
      ) : null}
    </span>
  );
}

/** A student's answer where it is shown again (the key line, reports, review): its maths set as maths, an old plain answer as it is. */
export function MathAnswer({ value }: { value: string }) {
  return value.includes("$") ? <CkeInline text={value} /> : <>{value}</>;
}
