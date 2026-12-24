"use client";

import { useState } from "react";
import { INK_DARK } from "@/components/dashboard/ui";
import { cn } from "@/lib/cn";

/*
 * Kalkulator prosty — the simple calculator CKE allows on the matura's maths
 * papers: the four operations, a percent, a square root and a sign change,
 * worked one step at a time like the one on the desk. Typing works too while
 * it has focus (digits, + − * /, Enter, Backspace, Escape).
 */

type Op = "+" | "−" | "×" | "÷";

function apply(a: number, b: number, op: Op) {
  if (op === "+") return a + b;
  if (op === "−") return a - b;
  if (op === "×") return a * b;
  return b === 0 ? Number.NaN : a / b;
}

/** Ten significant digits, a Polish decimal comma, "Błąd" for what has no value. */
function show(value: number) {
  if (!Number.isFinite(value)) return "Błąd";
  return String(Number.parseFloat(value.toPrecision(10))).replace(".", ",");
}

export function Calculator() {
  const [display, setDisplay] = useState("0");
  const [stored, setStored] = useState<number | null>(null);
  const [op, setOp] = useState<Op | null>(null);
  const [fresh, setFresh] = useState(true);
  const value = () => Number(display.replace(",", "."));
  const failed = display === "Błąd";

  const digit = (key: string) => {
    if (fresh || failed) {
      setDisplay(key === "," ? "0," : key);
      setFresh(false);
      return;
    }
    if (key === "," && display.includes(",")) return;
    if (display.replace(/[-,]/g, "").length >= 12) return;
    setDisplay(display === "0" && key !== "," ? key : display + key);
  };
  const operate = (next: Op | null) => {
    if (failed) return;
    let result = value();
    if (op !== null && stored !== null && !fresh) {
      result = apply(stored, value(), op);
      setDisplay(show(result));
    }
    setStored(next ? result : null);
    setOp(next);
    setFresh(true);
  };
  const clear = () => {
    setDisplay("0");
    setStored(null);
    setOp(null);
    setFresh(true);
  };
  const unary = (fn: (x: number) => number) => {
    if (failed) return;
    setDisplay(show(fn(value())));
    setFresh(true);
  };
  const back = () => {
    if (fresh || failed) return;
    setDisplay(display.length > 1 ? display.slice(0, -1) : "0");
  };

  const onKey = (event: React.KeyboardEvent) => {
    const map: Record<string, () => void> = { "+": () => operate("+"), "-": () => operate("−"), "*": () => operate("×"), "/": () => operate("÷"), Enter: () => operate(null), "=": () => operate(null), Escape: clear, Backspace: back, ",": () => digit(","), ".": () => digit(","), "%": () => unary((x) => x / 100) };
    if (/^[0-9]$/.test(event.key)) digit(event.key);
    else if (map[event.key]) map[event.key]();
    else return;
    event.preventDefault();
  };

  const keys: Array<{ label: string; press: () => void; tone?: "op" | "act" | "eq"; wide?: boolean; aria?: string }> = [
    { label: "C", press: clear, tone: "act", aria: "Wyczyść" },
    { label: "±", press: () => unary((x) => -x), tone: "act", aria: "Zmień znak" },
    { label: "%", press: () => unary((x) => x / 100), tone: "act", aria: "Procent" },
    { label: "÷", press: () => operate("÷"), tone: "op", aria: "Podziel" },
    ...["7", "8", "9"].map((key) => ({ label: key, press: () => digit(key) })),
    { label: "×", press: () => operate("×"), tone: "op" as const, aria: "Pomnóż" },
    ...["4", "5", "6"].map((key) => ({ label: key, press: () => digit(key) })),
    { label: "−", press: () => operate("−"), tone: "op" as const, aria: "Odejmij" },
    ...["1", "2", "3"].map((key) => ({ label: key, press: () => digit(key) })),
    { label: "+", press: () => operate("+"), tone: "op" as const, aria: "Dodaj" },
    { label: "√", press: () => unary((x) => (x < 0 ? Number.NaN : Math.sqrt(x))), tone: "act" as const, aria: "Pierwiastek kwadratowy" },
    { label: "0", press: () => digit("0") },
    { label: ",", press: () => digit(","), aria: "Przecinek" },
    { label: "=", press: () => operate(null), tone: "eq" as const, aria: "Równa się" },
  ];

  return (
    <div tabIndex={0} onKeyDown={onKey} aria-label="Kalkulator prosty" className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-black/50">
      <output aria-live="polite" className="flex h-16 flex-col items-end justify-end rounded-lg border border-ash bg-canvas-muted px-3 py-2">
        <span className="h-4 text-[11px] tabular-nums text-fog">{stored !== null && op ? `${show(stored)} ${op}` : ""}</span>
        <span className={cn("max-w-full truncate text-2xl font-medium tabular-nums text-charcoal", failed && "text-alert-red")}>{display}</span>
      </output>
      <div className="mt-2 grid grid-cols-4 gap-1.5">
        {keys.map((key) => (
          <button
            key={key.label}
            type="button"
            tabIndex={-1}
            aria-label={key.aria ?? key.label}
            onClick={key.press}
            className={cn(
              "h-10 rounded-lg text-[15px] font-medium tabular-nums outline-none transition-colors active:scale-[0.97]",
              key.tone === "eq" ? cn("border border-midnight-ink bg-midnight-ink text-white hover:bg-graphite", INK_DARK) : key.tone === "op" ? (op === key.label && fresh ? "bg-soft-blue text-electric-blue" : "bg-paper-mist text-charcoal hover:bg-ash") : key.tone === "act" ? "bg-paper-mist text-steel hover:bg-ash" : "border border-ash bg-white text-charcoal hover:bg-canvas-muted",
            )}
          >
            {key.label}
          </button>
        ))}
      </div>
    </div>
  );
}
