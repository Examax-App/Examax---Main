import "server-only";

import webpush from "web-push";
import type { Notice } from "@/lib/notify/categories";
import { pushToAll } from "@/lib/notify/pushSend";

/*
 * Standard Web Push from Next.js itself (node_modules/next/dist/docs/01-app/02-guides/progressive-web-apps.md), no
 * third-party push service: the browser's own push service, VAPID-signed with keys from env.
 *
 *   NEXT_PUBLIC_VAPID_PUBLIC_KEY   the public key (the browser subscribes with it)
 *   VAPID_PRIVATE_KEY              server-only
 *   VAPID_SUBJECT                  optional contact for the push services, "mailto:…" (default mailto:contact@examax.app)
 *
 * The payload is the notice's title, one short line and its URL: nothing else, never a name or an address.
 */

export type PushSubscriptionRow = { endpoint: string; p256dh: string; auth: string };

let configured: boolean | null = null;

export function pushReady() {
  if (configured !== null) return configured;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return (configured = false);
  try {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:contact@examax.app", publicKey, privateKey);
    configured = true;
  } catch {
    console.error("[notify] VAPID keys are not valid");
    configured = false;
  }
  return configured;
}

/** The push message's body: the notice, in the shape public/sw.js reads. */
export const pushPayload = (notice: Notice) => JSON.stringify({ title: notice.title.slice(0, 120), body: notice.body.slice(0, 200), url: notice.href });

/** Sends to every subscription of one student through web-push (lib/notify/pushSend.ts decides what a failure means). */
export function sendPush(subscriptions: PushSubscriptionRow[], notice: Notice) {
  return pushToAll(subscriptions, pushPayload(notice), (target, payload) => webpush.sendNotification(target, payload, { TTL: 60 * 60 * 12, urgency: "normal" }));
}
