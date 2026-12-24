"use client";

import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/cn";
import { Toast, useToast } from "@/components/ui/Toast";
import { Toggle } from "@/components/ui/Toggle";
import { REAL_COOKIE, REAL_FOR_MS, SCENARIOS, realUntil } from "@/lib/ai/testTags";
import { reprobeTutor } from "@/lib/dashboard/ai/remote";
import { clearAiLimits } from "@/lib/dashboard/store";
import { refreshAiUsage } from "@/lib/dashboard/sync";

/*
 * The dev panel's "AI" pill (round 2026-11-21, C9; localhost only): whether
 * Korepetytor AI's gateway works, checked without spending a token
 * (app/api/dev/ai-health/route.dev.ts asks for the account's credits).
 *
 * "Prawdziwy model AI" (22 Dec 2026): in development the tutor answers with the scripted model (lib/ai/testModel.server.ts),
 * which costs nothing; a #hashtag in the message picks its scenario. This switch asks for the real, paid model for one
 * hour, or until the browser closes. Development only: this file is reached only through DevToolsLoader, which
 * app/layout.tsx imports only under `next dev`, and the cookie means nothing anywhere else.
 */

/** Asks for the real model for the next hour, or stops at once. No Max-Age: the cookie also goes when the browser closes. */
function writeReal(on: boolean) {
  document.cookie = `${REAL_COOKIE}=${on ? `${Date.now() + REAL_FOR_MS}; path=/; SameSite=Strict` : "; path=/; SameSite=Strict; Max-Age=0"}`;
}

/** Until when the real model answers here (0: the scripted one). It turns itself off when that moment comes. */
function useRealModel() {
  // The dev panel is mounted on the client only (DevToolsLoader), so the cookie can be read at once.
  const [until, setUntil] = useState(() => (typeof document === "undefined" ? 0 : realUntil(document.cookie)));
  const change = (on: boolean) => {
    writeReal(on);
    setUntil(realUntil(document.cookie));
    reprobeTutor();
  };
  useEffect(() => {
    if (!until) return;
    const timer = window.setTimeout(() => {
      writeReal(false);
      setUntil(0);
      reprobeTutor();
    }, Math.max(0, until - Date.now()));
    return () => window.clearTimeout(timer);
  }, [until]);
  return [until, change] as const;
}

type AiHealth =
  | { status: "ok"; model: string; balance: string | null; last: { ok: true } | { ok: false; status: number | null; reason: string } | null }
  | { status: "no_key"; keySet: boolean; modelSet: boolean }
  | { status: "rejected"; model: string | null }
  | { status: "unreachable"; model: string | null };

function line(health: AiHealth) {
  switch (health.status) {
    case "ok":
      // The credits check alone proves only the key: the last real call says whether chats get through (AI1).
      return health.last?.ok ? `AI działa · model ${health.model}` : health.last ? "Bramka odrzuca rozmowy" : `Klucz przyjęty, bez rozmów od startu · model ${health.model}`;
    case "no_key":
      return "Brak klucza";
    case "rejected":
      return "Klucz odrzucony";
    case "unreachable":
      return "Brak połączenia z bramką";
  }
}

export function AiHealthMenu({ pill }: { pill: string }) {
  const [open, setOpen] = useState(false);
  const [health, setHealth] = useState<AiHealth | null>(null);
  const [attempt, setAttempt] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const [real, setReal] = useRealModel();
  const { toast, show } = useToast();
  // The server's count first, then this browser's marks, then the numbers read again.
  const resetLimits = async () => {
    const done = await fetch("/api/dev/ai-limits", { method: "POST" }).then((response) => response.ok, () => false);
    if (!done) return show("Nie udało się wyzerować limitów AI.", "error");
    clearAiLimits();
    void refreshAiUsage();
    show("Limity AI wyzerowane.", "success");
  };

  useEffect(() => {
    if (!open) return;
    let live = true;
    fetch("/api/dev/ai-health", { method: "POST", cache: "no-store" })
      .then((response) => response.json() as Promise<AiHealth>)
      .then((result) => live && setHealth(result))
      .catch(() => live && setHealth({ status: "unreachable", model: null }));
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    const onPointer = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      live = false;
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open, attempt]);

  const ok = health?.status === "ok" && health.last?.ok !== false;
  return (
    <div ref={ref} className="relative">
      <Toast toast={toast} />
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog" title="Stan Korepetytora AI (tylko localhost)" className={pill}>
        <Sparkles className="size-4" strokeWidth={1.75} aria-hidden />
        AI
        {real ? <span aria-label="Prawdziwy model włączony" className="size-1.5 rounded-full bg-alert-red" /> : null}
      </button>
      {open ? (
        <div role="dialog" aria-label="AI" className="absolute bottom-12 right-0 w-[20rem] rounded-xl border border-ash bg-white p-3 shadow-xl">
          <div className="flex items-center justify-between pb-2">
            <p className="text-sm font-semibold text-charcoal">Korepetytor AI</p>
            
          </div>
          {health === null ? (
            <p className="py-1 text-sm text-fog">Sprawdzam…</p>
          ) : (
            <>
              <p className="flex items-center gap-2 text-sm text-charcoal">
                <span aria-hidden className={cn("size-2 shrink-0 rounded-full", ok ? "bg-vivid-green" : "bg-alert-red")} />
                {line(health)}
              </p>
              {health.status === "ok" && health.last && !health.last.ok ? (
                <p className="mt-1 break-words pl-4 text-xs text-steel">
                  {health.last.status ?? "Bez statusu"} · {health.last.reason}
                </p>
              ) : null}
              {health.status === "ok" && health.balance !== null ? <p className="mt-1 pl-4 text-xs tabular-nums text-steel">Saldo: {health.balance} USD</p> : null}
              {health.status === "no_key" ? (
                <p className="mt-1 pl-4 text-xs text-steel">
                  AI_GATEWAY_API_KEY: {health.keySet ? "jest" : "brak"} · Model: {health.modelSet ? "jest" : "odrzucony"}
                </p>
              ) : null}
              <button type="button" onClick={() => { setHealth(null); setAttempt((value) => value + 1); }} className="mt-3 text-xs font-medium text-charcoal underline decoration-ash underline-offset-4 hover:decoration-charcoal">
                Sprawdź ponownie
              </button>
            </>
          )}
          <div className="mt-3 border-t border-ash pt-3">
            <label className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium text-charcoal">Prawdziwy model AI</span>
              <Toggle size="sm" label="Prawdziwy model AI" checked={!!real} onChange={setReal} />
            </label>
            <p className="mt-1 text-xs text-steel">{real ? `Każda wiadomość kosztuje. Wyłączy się o ${new Date(real).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })}.` : "Każda wiadomość kosztuje. Teraz odpowiadają gotowe teksty, za darmo."}</p>
            {!real ? <p className="mt-1.5 text-xs leading-5 text-fog">{SCENARIOS.map((tag) => `#${tag}`).join(" ")}</p> : null}
            <button type="button" onClick={resetLimits} className="mt-3 text-xs font-medium text-charcoal underline decoration-ash underline-offset-4 hover:decoration-charcoal">
              Wyzeruj limity AI
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
