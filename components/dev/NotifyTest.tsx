"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, Loader2, Play } from "lucide-react";
import { EntryScreen } from "@/components/dashboard/EntryScreen";
import { requestPush } from "@/lib/dashboard/push";
import { cn } from "@/lib/cn";

/*
 * Two dev panel tools (2b, user 1 Dec 2026; localhost only — the dev panel is never in the production build):
 *
 *   "Powiadomienia"  a test push to this browser and a test e-mail to the signed-in account's own address, through
 *                    the real senders (app/api/dev/notify-test/route.dev.ts; e-mail 3 an hour, 10 a day; push 10 a
 *                    minute).
 *   "Ekran wejścia"  plays the arrival screen (components/dashboard/EntryScreen.tsx) over the page; Zamknij or Esc
 *                    fades it out; "Zwolnij ×4" stretches its timing for review.
 */

type Outcome = "sent" | "not_sent" | "skipped" | "limited" | "no_address" | "not_set_up";

const OUTCOME: Record<Outcome, string> = {
  sent: "Wysłano",
  not_sent: "Nie wysłano",
  skipped: "",
  limited: "Limit wyczerpany",
  no_address: "Konto testowe nie ma adresu do wysyłki",
  not_set_up: "Nie skonfigurowano na tym komputerze",
};

/** Closes a popover on Esc or a click outside it. */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    const onPointer = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open, close]);
  return ref;
}

const ACTION = "flex h-8 items-center justify-center gap-1.5 rounded-lg border border-ash bg-white px-3 text-sm font-medium text-charcoal transition-colors hover:bg-paper-mist disabled:cursor-wait disabled:text-fog";

export function NotifyTestMenu({ pill }: { pill: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<"push" | "email" | null>(null);
  const [result, setResult] = useState<{ channel: "push" | "email"; line: string } | null>(null);
  const ref = useDismiss(open, () => setOpen(false));

  const send = async (channel: "push" | "email") => {
    setBusy(channel);
    setResult(null);
    try {
      // Push needs this browser subscribed first: asked from this click, as the real switches do.
      if (channel === "push") {
        const outcome = await requestPush();
        if (outcome !== "on") {
          setResult({ channel, line: outcome === "denied" ? "Powiadomienia są zablokowane w przeglądarce" : outcome === "unsupported" ? "Ta przeglądarka nie obsługuje push" : "Nie udało się włączyć push" });
          return;
        }
      }
      const response = await fetch("/api/dev/notify-test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ [channel]: true }) });
      const body = (await response.json().catch(() => null)) as Record<"push" | "email", Outcome> | null;
      setResult({ channel, line: response.ok && body ? OUTCOME[body[channel]] : "Nie wysłano" });
    } catch {
      setResult({ channel, line: "Nie wysłano" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog" title="Test powiadomień (tylko localhost)" className={pill}>
        <Bell className="size-4" strokeWidth={1.75} aria-hidden />
        Powiadomienia
      </button>
      {open ? (
        <div role="dialog" aria-label="Powiadomienia" className="absolute bottom-12 right-0 w-[20rem] rounded-xl border border-ash bg-white p-3 shadow-xl">
          <p className="pb-2 text-sm font-semibold text-charcoal">Test powiadomień</p>
          <div className="grid grid-cols-2 gap-2">
            {(["push", "email"] as const).map((channel) => (
              <button key={channel} type="button" disabled={busy !== null} aria-busy={busy === channel} onClick={() => void send(channel)} className={ACTION}>
                {busy === channel ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                {channel === "push" ? "Wyślij push" : "Wyślij e-mail"}
              </button>
            ))}
          </div>
          {result ? (
            <p role="status" className="mt-2 text-xs text-steel">
              {result.channel === "push" ? "Push" : "E-mail"}: {result.line}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function EntryScreenMenu({ pill }: { pill: string }) {
  const [open, setOpen] = useState(false);
  const [slow, setSlow] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));

  const close = () => {
    setLeaving(true);
    window.setTimeout(() => {
      setPlaying(false);
      setLeaving(false);
    }, 200);
  };

  useEffect(() => {
    if (!playing) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [playing]);

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog" title="Ekran wejścia (tylko localhost)" className={pill}>
        <Play className="size-4" strokeWidth={1.75} aria-hidden />
        Ekran wejścia
      </button>
      {open ? (
        <div role="dialog" aria-label="Ekran wejścia" className="absolute bottom-12 right-0 w-[16rem] rounded-xl border border-ash bg-white p-3 shadow-xl">
          <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-charcoal">
            Zwolnij ×4
            <input type="checkbox" checked={slow} onChange={(event) => setSlow(event.target.checked)} className="size-4 accent-black" />
          </label>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setLeaving(false);
              setPlaying(true);
            }}
            className={cn(ACTION, "mt-3 w-full")}
          >
            Pokaż
          </button>
        </div>
      ) : null}
      {playing
        ? createPortal(
            <div className={cn("fixed inset-0 z-[70] transition-opacity duration-200 ease-out", leaving ? "opacity-0" : "opacity-100")}>
              <EntryScreen slow={slow ? 4 : 1} theme={document.documentElement.dataset.dashboardTheme === "dark" ? "dark" : "light"} />
              <button type="button" onClick={close} className={cn(ACTION, "fixed right-5 top-5 z-[2]")}>
                Zamknij
              </button>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
