import { expect, test } from "@playwright/test";
import { deletionBlock, endAll, type DeletionDeps, type DeletionSubscription } from "@/lib/billing/deletion";

/* PAY10: an account Stripe would still charge is never deleted. The rule alone, on stand-ins: no browser, no Stripe. */

const END = 1_800_000_000;
const sub = (status: string, over: Partial<DeletionSubscription> = {}): DeletionSubscription => ({ id: `sub_${status}`, status, cancel_at_period_end: false, cancel_at: null, items: { data: [{ current_period_end: END }] }, ...over });

function deps(over: Partial<DeletionDeps> = {}) {
  const calls: string[] = [];
  const base: DeletionDeps = {
    customer: async () => "cus_1",
    openCheckouts: async () => [],
    expireCheckout: async (session) => void calls.push(`expire ${session}`),
    sync: async () => (calls.push("sync"), "synced"),
    subscriptions: async () => (calls.push("subscriptions"), []),
    stored: async () => null,
  };
  return { calls, deps: { ...base, ...over } };
}

test("paid but not stored yet: refused", async () => {
  expect(await deletionBlock(deps({ subscriptions: async () => [sub("active")] }).deps)).toEqual({ block: "renews" });
});

test("Stripe failing, at any step, or billing off: throws, so the account stays", async () => {
  const down = async () => Promise.reject(new Error("stripe down"));
  for (const over of [{ customer: down }, { openCheckouts: down }, { sync: down }, { subscriptions: down }, { stored: down }, { sync: async () => "off" as const }]) await expect(deletionBlock(deps(over).deps)).rejects.toThrow();
});

test("an open payment page is expired before anything is read", async () => {
  const { calls, deps: own } = deps({ openCheckouts: async () => ["cs_1", "cs_2"] });
  expect(await deletionBlock(own)).toEqual({ block: null, toEnd: [] });
  expect(calls).toEqual(["expire cs_1", "expire cs_2", "sync", "subscriptions"]);
});

test("a page paid at that moment can't be expired: throws, so the account stays", async () => {
  await expect(deletionBlock(deps({ openCheckouts: async () => ["cs_1"], expireCheckout: async () => Promise.reject(new Error("not open")) }).deps)).rejects.toThrow("not open");
});

test("a payment still processing: refused for now", async () => {
  expect(await deletionBlock(deps({ subscriptions: async () => [sub("incomplete")] }).deps)).toEqual({ block: "processing" });
});

test("cancelled with paid time left, through the API or the portal: may be deleted", async () => {
  for (const over of [{ cancel_at_period_end: true }, { cancel_at: END }]) expect(await deletionBlock(deps({ subscriptions: async () => [sub("active", over)] }).deps)).toEqual({ block: null, toEnd: ["sub_active"] });
});

test("a failed renewal, or a second subscription beside an ending one: refused", async () => {
  expect(await deletionBlock(deps({ subscriptions: async () => [sub("past_due", { cancel_at_period_end: true })] }).deps)).toEqual({ block: "renews" });
  expect(await deletionBlock(deps({ subscriptions: async () => [sub("active", { cancel_at_period_end: true }), sub("active")] }).deps)).toEqual({ block: "renews" });
});

test("no customer, or only ended subscriptions: may be deleted", async () => {
  expect(await deletionBlock(deps({ customer: async () => null, sync: async () => "no-customer" }).deps)).toEqual({ block: null, toEnd: [] });
  expect(await deletionBlock(deps({ subscriptions: async () => [sub("canceled"), sub("incomplete_expired")] }).deps)).toEqual({ block: null, toEnd: [] });
});

test("ending after deletion: one failure doesn't stop the rest, and nothing is thrown", async () => {
  const ended: string[] = [];
  expect(await endAll(["sub_1", "sub_2", "sub_3"], async (id) => (id === "sub_2" ? Promise.reject(new Error("stripe down")) : ended.push(id)))).toBe(1);
  expect(ended).toEqual(["sub_1", "sub_3"]);
});
