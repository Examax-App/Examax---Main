"use client";

import { useState } from "react";
import { Dialog, Select } from "@/components/dashboard/kit";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { Button } from "@/components/dashboard/ui";
import { Sheet } from "@/components/ui/Sheet";
import { REPORT_CATEGORIES, REPORT_TEXT_MAX, sendReport, type ReportCategory } from "@/lib/dashboard/report";

/*
 * The help menu's two panels: the keyboard shortcuts that already exist in
 * the panel, and "Zgłoś problem" — a short report sent to Examax
 * (lib/dashboard/report.ts), acknowledged with a toast once it is accepted.
 */

const SHORTCUTS: Array<{ group: string; rows: Array<[string, string]> }> = [
  { group: "Wszędzie", rows: [["?", "Skróty klawiszowe"], ["⌘ J", "Korepetytor AI w panelu"],] },
  { group: "Trening", rows: [["A – D", "Wybierz odpowiedź"], ["↵", "Sprawdź i dalej"], ["←", "Poprzednie pytanie"]] },
  { group: "Symulacja", rows: [["V", "Kursor"], ["P", "Długopis"], ["F", "Pióro"], ["E", "Gumka"], ["Esc", "Zamknij kartę wzorów"]] },
];

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Skróty klawiszowe">
      <div className="flex flex-col gap-5">
        {SHORTCUTS.map((section) => (
          <section key={section.group}>
            <h3 className="text-sm font-semibold text-charcoal">{section.group}</h3>
            <dl className="mt-2 divide-y divide-ash rounded-lg border border-ash">
              {section.rows.map(([keys, label]) => (
                <div key={label} className="flex items-center justify-between gap-4 px-3 py-2 text-sm">
                  <dt className="text-charcoal">{label}</dt>
                  <dd>
                    <kbd className="rounded-md border border-ash bg-paper-mist px-1.5 py-0.5 font-sans text-xs text-steel">{keys}</kbd>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}

const REPORTS_KEY = "examax:dashboard:reports";

/** A sent report as this browser remembers it, so its flag stays used; `messageId` marks one about a tutor's answer, `taskId` (with its paper and the session it was sent from) one about a task. */
export type KeptReport = { category: string; text: string; page: string | null; at: string; messageId?: string; taskId?: string; paperSlug?: string | null; sessionId?: string };

/** The reports kept so far, newest first; empty when storage is blocked. */
export function keptReports(): KeptReport[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(REPORTS_KEY) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

/** Remembers a sent report in this browser. Blocked storage: it is sent all the same, only not remembered. */
export function keepReport(report: Omit<KeptReport, "at">) {
  try {
    window.localStorage.setItem(REPORTS_KEY, JSON.stringify([{ ...report, at: new Date().toISOString() }, ...keptReports()].slice(0, 50)));
  } catch {
    // Sent, not remembered.
  }
}

/** "Zgłoś problem": a category and a few words. A failed send says so and keeps them. */
export function ReportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { notify } = useDashboard();
  const [category, setCategory] = useState<ReportCategory>("bug");
  const [text, setText] = useState("");
  const [page, setPage] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    if (sending) return;
    setSending(true);
    setError(null);
    const failed = await sendReport({ kind: "problem", category, text: text.trim(), page: page ? window.location.pathname : null });
    setSending(false);
    if (failed) return setError(failed);
    notify("Dziękujemy za zgłoszenie.");
    setText("");
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Zgłoś problem"
      bar
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Anuluj
          </Button>
          <Button disabled={!text.trim() || sending} aria-busy={sending} onClick={() => void send()}>
            Wyślij
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 p-5">
        <label className="flex flex-col gap-1.5 text-sm font-medium text-charcoal">
          Rodzaj
          <Select label="Rodzaj zgłoszenia" value={category} onChange={(value) => setCategory(value as ReportCategory)} options={[...REPORT_CATEGORIES]} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-charcoal">
          Co się stało?
          <textarea value={text} onChange={(event) => setText(event.target.value)} rows={6} maxLength={REPORT_TEXT_MAX} placeholder="Opisz krótko, co widzisz i co miało się stać." className="w-full resize-y rounded-lg border border-ash bg-white px-3 py-2 text-sm font-normal text-charcoal outline-none placeholder:text-silver focus-visible:border-steel focus-visible:ring-1 focus-visible:ring-steel" />
        </label>
        <label className="flex items-center gap-2.5 text-sm text-charcoal">
          <input type="checkbox" checked={page} onChange={(event) => setPage(event.target.checked)} className="size-4 accent-electric-blue" />
          Dołącz adres tej strony
        </label>
        {error ? (
          <p role="alert" className="text-sm text-alert-red">
            {error}
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}
