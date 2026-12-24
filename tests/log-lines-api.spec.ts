import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { errorLabel } from "@/lib/errorLabel";

/*
 * F4 (SEC1, 20 Dec 2026): a server log line says an error's code or name, never its message, because a database message
 * can quote a student's value. No browser and no database: PostgREST's answer is made up, and read by the real client.
 */

const VALUE = "tajne.dane@example.com";

/** A refusal as the database sends it, with a student's value in its message and details. */
async function databaseError() {
  const body = { code: "23505", message: `duplicate key value (${VALUE}) violates unique constraint`, details: `Key (email)=(${VALUE}) already exists.`, hint: null };
  const client = createClient("http://database.invalid", "test", { auth: { persistSession: false }, global: { fetch: async () => new Response(JSON.stringify(body), { status: 409, headers: { "content-type": "application/json" } }) } });
  const { error } = await client.from("profiles").select("*");
  expect(error?.message, "the value is in the error").toContain(VALUE);
  return error!;
}

test("a database error is logged as its code, also when another error wraps it", async () => {
  const error = await databaseError();
  expect(errorLabel(error)).toBe("23505");
  expect(errorLabel(new Error(`profile read failed: ${error.message}`, { cause: error }))).toBe("23505");
  expect(errorLabel(Object.assign(new Error(error.message), { code: error.code }))).toBe("23505");
});

test("without a code only the error's name is logged, and a value is never taken for a code", () => {
  expect(errorLabel(new TypeError(`fetch failed for ${VALUE}`))).toBe("TypeError");
  expect(errorLabel(Object.assign(new Error("x"), { code: `(${VALUE})` }))).toBe("Error");
  expect(errorLabel(VALUE)).toBe("error");
  expect(errorLabel(undefined)).toBe("error");
});

/* The five lines themselves: each goes through errorLabel and reads no message. */
const LINES: Array<[string, string, number]> = [
  ["app/api/dashboard/me/route.ts", "[me]", 2],
  ["lib/dashboard/data/me.server.ts", "[me]", 3],
  ["app/api/dashboard/me/avatar/route.ts", "[me/avatar]", 1],
  ["lib/dashboard/data/devBankRoute.server.ts", "[bank]", 1],
  ["lib/dashboard/data/account.server.ts", "[account]", 1],
  ["app/api/notify/tick/route.ts", "[notify] tick", 1],
];
for (const [file, tag, count] of LINES) {
  test(`${tag} in ${file} logs the label only`, () => {
    const lines = readFileSync(file, "utf8").split("\n").filter((line) => /console\.(error|warn)\(/.test(line) && line.includes(tag));
    expect(lines).toHaveLength(count);
    for (const line of lines) {
      // A fixed sentence with nothing put into it has nothing to hide.
      if (/console\.(error|warn)\("[^"]*"\);$/.test(line)) continue;
      expect(line).toContain("errorLabel(error)");
      expect(line).not.toMatch(/\.message|, error\)/);
    }
  });
}
