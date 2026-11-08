"use server";

import { revalidatePath } from "next/cache";
import { approvePaper, approvePublishedTask, approveTask, publishPaper, publishTask, requestChanges } from "@/lib/cke/review.server";

/*
 * The review tool's buttons (dev only; see lib/cke/review.server.ts). Each
 * answers { error } rather than throwing, so the page can say what went wrong.
 */

type Result = { error: string | null };

async function run(change: () => Promise<void>): Promise<Result> {
  try {
    await change();
    revalidatePath("/dashboard/review");
    return { error: null };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Nie udało się zapisać." };
  }
}

export const approveTaskAction = async (id: string) => run(() => approveTask(id));
export const approvePublishedTaskAction = async (id: string) => run(() => approvePublishedTask(id));
export const requestChangesAction = async (id: string, note: string) => run(() => requestChanges(id, note));
export const publishTaskAction = async (id: string) => run(() => publishTask(id));
export const approvePaperAction = async (id: string) => run(() => approvePaper(id));
export const publishPaperAction = async (id: string) => run(() => publishPaper(id));
