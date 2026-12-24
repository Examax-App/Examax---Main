/*
 * Sending one payload to a student's push subscriptions, with the transport passed in (web-push in lib/notify/push.server.ts,
 * a fake in tests/n4-push.spec.ts). Only to a browser's push service (lib/notify/pushHosts.ts): any other address gets
 * nothing and is reported as gone. A subscription the push service no longer knows (404 or 410) is reported in `gone`
 * so the caller deletes it; any other failure is logged by status only and kept. `sent` is how many took the message.
 * `retry`: nobody took it and a push service was only busy (429, 5xx). Never after no answer: it may have arrived.
 */

import { isPushEndpoint } from "@/lib/notify/pushHosts";

export type PushTarget = { endpoint: string; p256dh: string; auth: string };
export type PushTransport = (target: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string) => Promise<unknown>;

export async function pushToAll(subscriptions: PushTarget[], payload: string, transport: PushTransport) {
  const gone: string[] = [];
  let sent = 0;
  let busy = false;
  await Promise.all(
    subscriptions.map(async (row) => {
      if (!isPushEndpoint(row.endpoint)) return void gone.push(row.endpoint);
      try {
        await transport({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload);
        sent += 1;
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) gone.push(row.endpoint);
        else {
          if (status === 429 || (status !== undefined && status >= 500)) busy = true;
          console.error(`[notify] push failed (${status ?? "network"})`);
        }
      }
    }),
  );
  return { sent, gone, retry: busy && !sent };
}
