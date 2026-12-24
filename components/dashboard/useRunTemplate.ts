"use client";

import { useDashboard } from "@/components/dashboard/DashboardShell";
import { sayShort } from "@/components/dashboard/pieces";
import { useOpenSession } from "@/components/dashboard/useStarting";
import { BANK_ON, pickBankTasks } from "@/lib/dashboard/data/source";
import { practiceLimit } from "@/lib/dashboard/engine";
import { practiceRefusal } from "@/lib/dashboard/limits";
import { startUnderWay } from "@/lib/dashboard/starting";
import { getState, runTemplate, templateConfig } from "@/lib/dashboard/store";
import type { PracticeTemplate } from "@/lib/dashboard/types";

/**
 * Starts a saved training (Zapisane, Zaplanowane): with the bank on, on the bank's tasks for its settings (the shared
 * fallbacks); without it, picked locally. Its id, or null when nothing started. Either way the plan's limits come first (lib/dashboard/limits.ts).
 */
export function useRunTemplate() {
  const open = useOpenSession();
  const { notify, notifyLimit } = useDashboard();
  return async (template: PracticeTemplate): Promise<string | null> => {
    const under = startUnderWay();
    const refuse = (say: () => void) => {
      say();
      return null;
    };
    const state = getState();
    const local = practiceRefusal(state, { count: Math.min(template.count, practiceLimit(state)) });
    if (local) return refuse(() => notifyLimit(local));
    const config = BANK_ON ? templateConfig(template.id) : null;
    if (!config) return open(runTemplate(template.id), under);
    const picked = await pickBankTasks(config);
    if (typeof picked === "string") return refuse(() => notify(picked === "no_tasks" ? "Nie ma jeszcze zadań dla tych ustawień." : "Nie udało się wczytać zadań. Spróbuj ponownie.", "error"));
    if ("reason" in picked) return refuse(() => notifyLimit(picked));
    sayShort(picked.ids.length, Math.min(template.count, practiceLimit(state)), notify);
    return open(runTemplate(template.id, picked.ids), under);
  };
}
