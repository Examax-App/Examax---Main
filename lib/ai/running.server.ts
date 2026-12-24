import "server-only";

/*
 * The replies being written by this server right now, by conversation, so "Zatrzymaj" can end one (AI-TEACH item 5).
 * This process only: the fast way. A reply on another server is reached through its row in the database, which the
 * server writing it reads about once a second (`stoppedElsewhere`; lib/ai/store.server.ts).
 */
const holder = globalThis as unknown as { examaxReplies?: Map<string, Set<AbortController>>; examaxConsents?: Map<string, Promise<unknown>>; examaxAnswering?: Set<string> };
const running: Map<string, Set<AbortController>> = (holder.examaxReplies ??= new Map());
const consents = (holder.examaxConsents ??= new Map());
const answering = (holder.examaxAnswering ??= new Set());

/** How often a reply being written asks whether another server was told to stop it. */
const ASK_MS = 1000;

export function beginReply(chatId: string, stoppedElsewhere?: () => Promise<boolean>) {
  const controller = new AbortController();
  // Two tabs can have two replies in one conversation: "Zatrzymaj" ends both.
  const own = running.get(chatId) ?? new Set();
  running.set(chatId, own.add(controller));
  let asking: ReturnType<typeof setTimeout> | undefined;
  let over = false;
  const ask = async () => {
    const stopped = await stoppedElsewhere?.().catch(() => false);
    if (over) return;
    if (stopped) controller.abort();
    else asking = setTimeout(ask, ASK_MS);
  };
  if (stoppedElsewhere) asking = setTimeout(ask, ASK_MS);
  return {
    signal: controller.signal,
    end: () => {
      over = true;
      clearTimeout(asking);
      own.delete(controller);
      if (!own.size && running.get(chatId) === own) running.delete(chatId);
    },
  };
}

/** Whether there was a reply to stop. */
export function stopReply(chatId: string) {
  const own = running.get(chatId);
  own?.forEach((controller) => controller.abort());
  return !!own?.size;
}

/**
 * The clicks on one message's requests, one after another (S5): each sees what the one before it settled and saved.
 * In this process only, as above; the database settles every request once whatever the number of servers.
 */
export function inTurn<T>(messageId: string, work: () => Promise<T>): Promise<T> {
  const mine = (consents.get(messageId) ?? Promise.resolve()).then(work, work);
  const settled = mine.then(() => {}, () => {});
  consents.set(messageId, settled);
  void settled.then(() => void (consents.get(messageId) === settled && consents.delete(messageId)));
  return mine;
}

/** The tutor's next words after a message's requests are one reply: null while another call writes it. Call the result once it is saved or lost. */
export function claimAnswer(messageId: string) {
  if (answering.has(messageId)) return null;
  answering.add(messageId);
  return () => void answering.delete(messageId);
}
