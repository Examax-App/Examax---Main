import { expect, test } from "./fixtures";
import { safeNext } from "@/lib/auth/redirect";

/** SEC2, F14 (21 Dec 2026): the address to go to after signing in never leaves the site, whatever dots it is written with. */

const HOME = safeNext(null);

test("safeNext: an address that ends up on another site falls back", () => {
  for (const next of ["/..//evil.example", "/.//evil.example", "/dashboard/..//evil.example", "/%2e%2e//evil.example", "//evil.example", "/\\evil.example", "https://evil.example"]) expect(safeNext(next), next).toBe(HOME);
});

test("safeNext: the site's own addresses stay", () => {
  for (const next of ["/dashboard?tab=1#x", "/pricing"]) expect(safeNext(next)).toBe(next);
});
