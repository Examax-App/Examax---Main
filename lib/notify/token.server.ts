import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import type { NotifyCategory } from "@/lib/notify/categories";

/*
 * The unsubscribe link's token: the student's id and one category, signed with NOTIFY_SECRET (HMAC-SHA256), so the link
 * flips exactly that setting for exactly that student and nothing can be forged from it. No expiry: a mail's link keeps
 * working, as RFC 8058 expects. Without the secret no link is made (and no e-mail is sent).
 */

const secret = () => {
  const value = process.env.NOTIFY_SECRET;
  return value && value.length >= 16 ? value : null;
};

const sign = (payload: string, key: string) => createHmac("sha256", key).update(payload).digest("base64url");

export function unsubscribeToken(userId: string, category: NotifyCategory) {
  const key = secret();
  if (!key) return null;
  const payload = Buffer.from(JSON.stringify({ u: userId, c: category })).toString("base64url");
  return `${payload}.${sign(payload, key)}`;
}

export function readUnsubscribeToken(token: string): { userId: string; category: NotifyCategory } | null {
  const key = secret();
  const [payload, signature] = token.split(".");
  if (!key || !payload || !signature || token.length > 400) return null;
  const expected = Buffer.from(sign(payload, key));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { u, c } = JSON.parse(Buffer.from(payload, "base64url").toString()) as { u?: unknown; c?: unknown };
    if (typeof u !== "string" || !/^[0-9a-f-]{36}$/.test(u) || typeof c !== "string") return null;
    return { userId: u, category: c as NotifyCategory };
  } catch {
    return null;
  }
}
