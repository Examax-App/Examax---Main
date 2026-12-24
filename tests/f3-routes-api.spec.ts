import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { expect, test } from "./fixtures";
import { revealOf, taskOf } from "@/lib/dashboard/data/map";
import { getQuestion } from "@/lib/dashboard/bank";

/*
 * F3 (6 Dec 2026): the dashboard routes' edges. A budget answers 429 with Retry-After; a body is capped at 16 KB in
 * bytes as it streams, with or without a Content-Length; the sample bank's hints come in order and its listening
 * transcript only with the reveal. Each 429 check uses its own made-up IP, so no other test's budget is spent.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !existsSync("app/dashboard"), "dev-only routes, on the local dev server");

const ip = () => `test-${randomBytes(8).toString("hex")}`;

test.describe("budgets, signed out", () => {
  // Signed out, so the dev student's own budget (60 a minute) isn't spent: the IP budget alone answers.
  test.use({ devStudent: false });

  test("/api/dashboard/session: 300 a minute per IP, then 429 with Retry-After, before Main is asked", async ({ request, baseURL }) => {
    const from = { origin: new URL(baseURL!).origin, "sec-fetch-site": "same-origin", "x-real-ip": ip() };
    for (let i = 0; i < 300; i++) expect((await request.get("/api/dashboard/session", { headers: from })).status()).toBe(404);
    const over = await request.get("/api/dashboard/session", { headers: from });
    expect(over.status()).toBe(429);
    expect(await over.json()).toEqual({ code: "EX429", message: "rate_limited" });
    expect(Number(over.headers()["retry-after"])).toBeGreaterThan(0);
  });
});

test.describe("budgets", () => {

  test("/api/dashboard/account: 300 a minute per IP, then 429", async ({ request, baseURL }) => {
    const from = { origin: new URL(baseURL!).origin, "sec-fetch-site": "same-origin", "x-real-ip": ip() };
    for (let i = 0; i < 300; i++) expect((await request.get("/api/dashboard/account", { headers: from })).status()).toBe(200);
    expect((await request.get("/api/dashboard/account", { headers: from })).status()).toBe(429);
  });

  // The numbers per student (SEC2 item 5) of questions and paper starts were proven once on 21 Dec 2026: spending them here would refuse the dev student's next start.
  test("the write routes refuse another site (403)", async ({ request }) => {
    for (const path of ["/api/dashboard/attempts", "/api/dashboard/questions", "/api/dashboard/papers/none/start"]) {
      const response = await request.post(path, { headers: { "sec-fetch-site": "cross-site", "x-real-ip": ip() }, data: {} });
      expect(response.status(), path).toBe(403);
    }
  });

  test("the read routes refuse another site (403) and need the app's own pages", async ({ request }) => {
    for (const path of ["/api/dashboard/papers", "/api/dashboard/practice/usage", "/api/dashboard/simulations/usage", "/api/dashboard/topics/counts?subject=math", "/api/dashboard/topics/total?subject=math", `/api/dashboard/sessions/${crypto.randomUUID()}/tasks`, `/api/dashboard/files/${crypto.randomUUID()}`]) {
      const response = await request.get(path, { headers: { "sec-fetch-site": "cross-site", "x-real-ip": ip() } });
      expect(response.status(), path).toBe(403);
    }
  });
});

test.describe("bodies", () => {
  /** A POST to /api/dashboard/me as the dev student, straight from Node so the body can stream with no Content-Length. */
  const post = (baseURL: string, body: BodyInit, length?: number) =>
    fetch(new URL("/api/dashboard/me", baseURL), {
      method: "POST",
      headers: { origin: new URL(baseURL).origin, cookie: "examax-dev-student=1", "content-type": "application/json", "x-real-ip": ip(), ...(length ? { "content-length": String(length) } : {}) },
      body,
      duplex: "half",
    } as RequestInit);

  /** A body sent in chunks of `size` bytes, `count` times: chunked, no Content-Length. */
  const stream = (count: number, size: number) => {
    let sent = 0;
    return new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent++ === count) return controller.close();
        controller.enqueue(new TextEncoder().encode(sent === 1 ? `{"ops":["${"x".repeat(size - 9)}` : "x".repeat(size)));
      },
    });
  };

  test("a chunked body past 16 KB is refused at the cap with EX413", async ({ baseURL }) => {
    const response = await post(baseURL!, stream(40, 1024));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ code: "EX413", message: "Body over 16 KB." });
  });

  test("16 KB is counted in bytes: 9 000 Polish letters (18 000 bytes) are over it", async ({ baseURL }) => {
    const text = JSON.stringify({ ops: ["ą".repeat(9000)] });
    expect(text.length).toBeLessThan(16 * 1024);
    const response = await post(baseURL!, new Blob([text]).stream());
    expect(response.status).toBe(413);
  });

  test("a declared Content-Length past 16 KB is refused before reading", async ({ baseURL }) => {
    const text = JSON.stringify({ ops: ["x".repeat(17_000)] });
    expect((await post(baseURL!, text, Buffer.byteLength(text))).status).toBe(413);
  });
});

test.describe("sample bank", () => {
  test("hints follow the order: 2 before 1 is EX422; 1 then 2 then 3 answer", async ({ request, baseURL }) => {
    const headers = { origin: new URL(baseURL!).origin, "x-real-ip": ip() };
    const sessionTaskId = `f3-${randomBytes(6).toString("hex")}:e-listen-station`;
    const hint = (n: number) => request.post("/api/dashboard/hints", { headers, data: { sessionTaskId, n } });
    const early = await hint(2);
    expect(early.status()).toBe(422);
    expect(await early.json()).toEqual({ code: "EX422", message: "invalid_hint" });
    for (const n of [1, 2, 3]) expect((await hint(n)).status(), `hint ${n}`).toBe(200);
  });

  test("a listening task carries no transcript; the reveal does", () => {
    const question = getQuestion("e-listen-station")!;
    expect(question.listening?.transcript).toBeTruthy();
    expect(taskOf(question).listening).toEqual({ transcript: null, audioUrl: null, lang: "en-GB" });
    expect(revealOf(question).transcriptMd).toBe(question.listening!.transcript);
  });
});
