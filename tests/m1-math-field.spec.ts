import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/*
 * M1 (14 Dec 2026): the maths answer is one thin field, the maths set in the text itself as it is typed
 * (components/dashboard/practice/MathField.tsx, lib/cke/mathInput.ts). Each pattern shows its signs in the field and
 * stores the same $…$ as before M1 for the same keys (the checker reads only that); Backspace right after a conversion
 * gives back what was typed; a paste is converted; a screen reader gets the maths in words. Run on chromium, firefox,
 * webkit and mobile-chrome.
 *
 * M1b (15 Dec 2026): one grey suggestion while a maths word is started (Tab, → or a tap takes it), a grey ")" for each
 * open bracket, Δ end to end, the brief's six nested answers, and nothing guessed from digits.
 */

const KEY = "examax:dashboard:v1";
const TASK = "cke-m1-1";
const SHOTS = process.env.M1_SHOTS;

/** An open CKE maths task in a practice, as the bank registry keeps it (no blanks: the answer line takes it). */
const entry = [
  TASK,
  {
    subject: "math",
    sessionId: "s_m1",
    task: {
      id: TASK, sessionTaskId: `st_${TASK}`, number: "1", type: "open_short", contentMd: "Oblicz wartość wyrażenia $2^{2}+\\sqrt{16}$.", maxPoints: 1, difficulty: "easy", topicKeys: [],
      choices: null, answerSpec: null, source: { paperSlug: "test", page: 1, kind: "exam", ckeCode: "MMAP-P0-100-TEST", year: 2099 }, group: null, assets: [],
    },
    reveal: { answer: { model: "8" }, criteria: null, officialSolutionMd: null, steps: ["$4+4=8$."], explanationMd: null, hints: ["a", "b", "c"], mistakes: [] },
  },
];

/** The sample history through the dev "Dane" pill (at a desktop width: on a phone the toolbar folds away), then the practice. */
async function openField(page: Page) {
  const phone = page.viewportSize();
  if (phone && phone.width < 1024) await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/dashboard/onboarding");
  const pill = page.getByTitle("Dane podglądu panelu (tylko localhost)");
  const shown = await pill.waitFor({ timeout: 10_000 }).then(() => true, () => false);
  if (!shown) await page.keyboard.press("Alt+Shift+D");
  await pill.click();
  await page.getByRole("button", { name: "Wczytaj przykładową historię" }).click();
  await page.waitForURL(/\/dashboard$/);
  await page.waitForFunction((key) => !!JSON.parse(localStorage.getItem(key) ?? "null")?.practices?.length, KEY);
  await page.evaluate(
    ({ key, entry }) => {
      localStorage.setItem("examax:cke:v1", JSON.stringify([entry]));
      const state = JSON.parse(localStorage.getItem(key)!);
      const now = new Date().toISOString();
      state.practices.push({ id: "pr_m1", profileId: state.activeProfileId, origin: "custom", title: "Potęgi", subject: "math", topicIds: [], difficulty: "easy", mode: "learning", count: 1, questionIds: [entry[0]], answers: {}, current: 0, status: "in_progress", createdAt: now, updatedAt: now, elapsedMs: 0 });
      localStorage.setItem(key, JSON.stringify(state));
    },
    { key: KEY, entry },
  );
  await page.route("**/api/dashboard/sessions/s_m1/tasks", (route) => route.fulfill({ json: [(entry[1] as { task: unknown }).task] }));
  if (phone && phone.width < 1024) await page.setViewportSize(phone);
  await page.goto("/dashboard/training/session/pr_m1");
  const field = page.getByLabel("Odpowiedź");
  await expect(field).toBeVisible({ timeout: 30_000 });
  return field;
}

/** The field's stored form, as the practice keeps its draft (saved 400 ms after the last key). */
async function stored(page: Page, expected: string) {
  await expect.poll(() => page.evaluate(({ key, task }) => JSON.parse(localStorage.getItem(key)!).practices.find((practice: { id: string }) => practice.id === "pr_m1")?.drafts?.[task] ?? null, { key: KEY, task: TASK }), { timeout: 5_000 }).toBe(expected);
}

/** Keys as typed → what the field shows → what is stored (the same $…$ as before M1 for these keys). */
const PATTERNS: Array<[string, string, string]> = [
  ["x^2", "x²", "$x^{2}$"],
  ["x^3", "x³", "$x^{3}$"],
  ["x^n", "xⁿ", "$x^{n}$"],
  ["x^(n+1)", "xⁿ⁺¹", "$x^{n+1}$"],
  ["2^10", "2¹⁰", "$2^{10}$"],
  ["x^-1", "x⁻¹", "$x^{-1}$"],
  ["x^2 + 1", "x² + 1", "$x^{2} + 1$"],
  ["sqrt(16)", "√16", "$\\sqrt{16}$"],
  ["sqrt(x+1)", "√(x+1)", "$\\sqrt{x+1}$"],
  ["pierw(2)", "√2", "$\\sqrt{2}$"],
  ["v/9", "√9", "$\\sqrt{9}$"],
  ["3/4", "3⁄4", "$\\frac{3}{4}$"],
  ["(x+1)/2", "(x+1)/2", "$\\frac{x+1}{2}$"],
  ["x<=2", "x≤2", "$x\\le 2$"],
  ["x>=2", "x≥2", "$x\\ge 2$"],
  ["x!=2", "x≠2", "$x\\ne 2$"],
  ["2*3", "2·3", "$2\\cdot 3$"],
  ["pi r^2", "π r²", "$\\pi \\ r^{2}$"],
  ["30deg", "30°", "$30^{\\circ}$"],
  ["pisze", "pisze", "pisze"],
];

test.describe("M1: the maths answer field", () => {
  test("each pattern turns into maths in the field and stores the same $…$ as before", async ({ page }) => {
    const field = await openField(page);
    // One field, no row of signs, no preview line under it.
    await expect(page.getByRole("toolbar", { name: "Znaki matematyczne" })).toHaveCount(0);
    for (const [keys, shown, store] of PATTERNS) {
      await field.fill("");
      await field.pressSequentially(keys);
      await expect(field, keys).toHaveValue(shown);
      await stored(page, store);
    }
  });

  test("2ⁿ⁺¹/5 is one fraction: a plain slash in the field (never ¹⁄₅), one \\frac stored", async ({ page }) => {
    const field = await openField(page);
    await field.pressSequentially("2^(n+1)/5");
    await expect(field).toHaveValue("2ⁿ⁺¹/5");
    // The text never holds the fraction slash that the font would compose with the raised 1.
    expect(await field.inputValue()).not.toContain("⁄");
    await stored(page, "$\\frac{2^{n+1}}{5}$");
  });

  test("Backspace right after a conversion gives back what was typed", async ({ page }) => {
    const field = await openField(page);
    await field.pressSequentially("sqrt");
    await expect(field).toHaveValue("√");
    await field.press("Backspace");
    await expect(field).toHaveValue("sqrt");
    // What was given back stays as typed: the next key doesn't convert it again.
    await field.pressSequentially("(");
    await expect(field).toHaveValue("sqrt(");

    await field.fill("");
    await field.pressSequentially("x^2");
    await expect(field).toHaveValue("x²");
    await field.press("Backspace");
    await expect(field).toHaveValue("x^2");

    await field.fill("");
    await field.pressSequentially("a<=");
    await expect(field).toHaveValue("a≤");
    await field.press("Backspace");
    await expect(field).toHaveValue("a<=");
    // A plain Backspace, with no conversion just before it, deletes one character.
    await field.press("Backspace");
    await expect(field).toHaveValue("a<");
  });

  test("an arrow leaves the exponent: the next digit is not raised", async ({ page }) => {
    const field = await openField(page);
    await field.pressSequentially("x^2");
    await field.press("ArrowRight");
    await field.pressSequentially("3");
    await expect(field).toHaveValue("x²3");
    await field.fill("");
    await field.pressSequentially("2^1");
    await field.pressSequentially("0");
    await expect(field).toHaveValue("2¹⁰");
  });

  test("a pasted text is converted the same way", async ({ page }) => {
    const field = await openField(page);
    await field.focus();
    await field.evaluate((element, text) => {
      const data = new DataTransfer();
      data.setData("text/plain", text);
      const event = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
      // Firefox gives a synthetic event an empty clipboardData whatever the init says: set it on the event itself.
      Object.defineProperty(event, "clipboardData", { value: data });
      element.dispatchEvent(event);
    }, "2^2+sqrt(16) i 3/4");
    await expect(field).toHaveValue("2²+√16 i 3⁄4");
    await stored(page, "$2^{2}+\\sqrt{16}$ i $\\frac{3}{4}$");
  });

  test("a screen reader hears the maths in words, and the answer reaches the report as before", async ({ page }) => {
    const field = await openField(page);
    const sent: string[] = [];
    await page.route("**/api/dashboard/attempts", (route) => {
      sent.push((route.request().postDataJSON() as { answerRaw: string }).answerRaw);
      return route.fulfill({ json: { status: "awaiting_marking", reveal: (entry[1] as { reveal: unknown }).reveal } });
    });
    await field.pressSequentially("2^2+sqrt(16)");
    await expect(field).toHaveAccessibleDescription("2 do kwadratu+ pierwiastek z 16");
    // On a phone the field is 16 px: no zoom on focus.
    if ((page.viewportSize()?.width ?? 1280) < 640) expect(await field.evaluate((element) => getComputedStyle(element).fontSize)).toBe("16px");
    if (SHOTS) await shots(page, "m1-typing");
    await page.getByRole("button", { name: /^Sprawdź/ }).click();
    await expect.poll(() => sent).toEqual(["$2^{2}+\\sqrt{16}$"]);
    const yours = page.getByText("Twoja odpowiedź").locator("xpath=following-sibling::span[1]");
    await expect(yours.locator(".katex .sqrt")).toHaveCount(1);
    if (SHOTS) await shots(page, "m1-answered");
  });

  test("shots: an empty field", async ({ page }) => {
    test.skip(!SHOTS, "only when M1_SHOTS names a folder");
    await openField(page);
    await shots(page, "m1-empty");
  });
});

/* ── M1b (15 Dec 2026): one grey suggestion, brackets that show their close, Δ ───────────────────────────── */

const ghost = (page: Page) => page.locator("[data-math-ghost]");

/** Keys with a Tab where "\t" stands (the suggestion taken). */
async function typeKeys(page: Page, field: ReturnType<Page["getByLabel"]>, keys: string) {
  const pieces = keys.split("\t");
  for (const [index, piece] of pieces.entries()) {
    if (piece) await field.pressSequentially(piece);
    if (index < pieces.length - 1) await page.keyboard.press("Tab");
  }
}

/** Letters typed → the grey rest and sign → what the field holds once it is taken. */
const SUGGESTED: Array<[string, string, string]> = [
  ["sq", "rt → √(", "√("],
  ["pi", " → π", "π"],
  ["pie", "rw → √(", "√("],
  ["cb", "rt → ∛(", "∛("],
  ["de", "lta → Δ", "Δ"],
  ["delt", "a → Δ", "Δ"],
  ["in", "f → ∞", "∞"],
  ["nies", "kończoność → ∞", "∞"],
  ["pm", " → ±", "±"],
];

/** The brief's six answers as typed with M1b → what the field shows → the stored form, the same as their plain-typed text. */
const NESTED: Array<[string, string, string]> = [
  ["de\t = b^2 - 4ac", "Δ = b² - 4ac", "$\\Delta  = b^{2} - 4ac$"],
  ["x = (-b - sq\tde\t))/(2a)", "x = (-b - √Δ)/(2a)", "$x = \\frac{-b - \\sqrt{\\Delta }}{2a}$"],
  ["4^(2x+1)", "4²ˣ⁺¹", "$4^{2x+1}$"],
  ["sq\t3)/2", "√3/2", "$\\frac{\\sqrt{3}}{2}$"],
  ["(x+1)^2 <= 9", "(x+1)² ≤ 9", "$\\left(x+1\\right)^{2} \\le  9$"],
  ["2sq\t5) + 3/4", "2√5 + 3⁄4", "$2\\sqrt{5} + \\frac{3}{4}$"],
];

test.describe("M1b: one suggestion inside the maths field", () => {
  test("each maths word shows one grey suggestion, taken with Tab", async ({ page }) => {
    const field = await openField(page);
    await expect(ghost(page)).toBeHidden();
    for (const [keys, rest, taken] of SUGGESTED) {
      await field.fill("");
      await field.pressSequentially(keys);
      await expect(ghost(page), keys).toHaveText(rest);
      await page.keyboard.press("Tab");
      await expect(field, keys).toHaveValue(taken);
      await expect(field, keys).toBeFocused();
    }
    // Backspace right after it gives back the letters, as after any conversion.
    await field.fill("");
    await field.pressSequentially("de");
    await page.keyboard.press("Tab");
    await field.press("Backspace");
    await expect(field).toHaveValue("de");
  });

  test("→ takes it too, and a tap or a click on it does", async ({ page, isMobile }) => {
    const field = await openField(page);
    await field.pressSequentially("de");
    await field.press("ArrowRight");
    await expect(field).toHaveValue("Δ");
    await field.pressSequentially(" = pm");
    await expect(ghost(page)).toHaveText(" → ±");
    if (isMobile) await ghost(page).tap();
    else await ghost(page).click();
    await expect(field).toHaveValue("Δ = ±");
    await expect(field).toBeFocused();
  });

  test("typing on past a suggestion ignores it", async ({ page }) => {
    const field = await openField(page);
    await field.pressSequentially("sq");
    await expect(ghost(page)).toBeVisible();
    await field.pressSequentially("u");
    await expect(field).toHaveValue("squ");
    await expect(ghost(page)).toBeHidden();
    await field.fill("");
    // "pi" on its own is still π once a sign follows; "pisze" stays a word.
    await field.pressSequentially("pisze");
    await expect(field).toHaveValue("pisze");
    await expect(ghost(page)).toBeHidden();
    await field.fill("");
    await field.pressSequentially("nie ");
    await expect(field).toHaveValue("nie ");
    await expect(ghost(page)).toBeHidden();
  });

  test("an open bracket shows its close in grey: ) or → steps over it, Backspace on an empty () removes both", async ({ page }) => {
    const field = await openField(page);
    await field.pressSequentially("2(");
    await expect(ghost(page)).toHaveText(")");
    await field.pressSequentially("x");
    await expect(ghost(page)).toHaveText(")");
    await field.pressSequentially(")");
    await expect(field).toHaveValue("2(x)");
    await expect(ghost(page)).toBeHidden();
    await field.fill("");
    await field.pressSequentially("(x+1");
    await field.press("ArrowRight");
    await expect(field).toHaveValue("(x+1)");
    await expect(ghost(page)).toBeHidden();
    await field.fill("");
    await field.pressSequentially("3(");
    await field.press("Backspace");
    await expect(field).toHaveValue("3");
    await expect(ghost(page)).toBeHidden();
    // Never stored: an open bracket stays as typed.
    await field.pressSequentially("(x");
    await stored(page, "$3(x$");
    // A root's own bracket closes itself on the way out: √(x) is √x.
    await field.fill("");
    await field.pressSequentially("sq");
    await page.keyboard.press("Tab");
    await expect(ghost(page)).toHaveText(")");
    await field.pressSequentially("x");
    await field.press("ArrowRight");
    await expect(field).toHaveValue("√x");
  });

  test("the six nested answers type naturally and store as their plain text does", async ({ page }) => {
    const field = await openField(page);
    for (const [keys, shown, store] of NESTED) {
      await field.fill("");
      await typeKeys(page, field, keys);
      await expect(field, keys).toHaveValue(shown);
      await stored(page, store);
    }
  });

  test("22 stays 22: nothing is guessed from digits or timing", async ({ page }) => {
    const field = await openField(page);
    await field.pressSequentially("22");
    await expect(field).toHaveValue("22");
    await field.fill("");
    await field.pressSequentially("222", { delay: 400 });
    await expect(field).toHaveValue("222");
    await stored(page, "222");
    await expect(ghost(page)).toBeHidden();
  });

  test("Δ is read, spoken, stored and shown in the report", async ({ page }) => {
    const field = await openField(page);
    const sent: string[] = [];
    await page.route("**/api/dashboard/attempts", (route) => {
      sent.push((route.request().postDataJSON() as { answerRaw: string }).answerRaw);
      return route.fulfill({ json: { status: "awaiting_marking", reveal: (entry[1] as { reveal: unknown }).reveal } });
    });
    if (SHOTS) {
      await field.pressSequentially("x = (-b - sq");
      await expect(ghost(page)).toHaveText("rt → √(");
      await shots(page, "m1b-suggestion");
      await field.fill("");
    }
    await typeKeys(page, field, "x = (-b - sq\tde\t))/(2a)");
    await expect(field).toHaveValue("x = (-b - √Δ)/(2a)");
    await expect(field).toHaveAccessibleDescription(/pierwiastek z delta/);
    if (SHOTS) await shots(page, "m1b-finished");
    await page.getByRole("button", { name: /^Sprawdź/ }).click();
    await expect.poll(() => sent).toEqual(["$x = \\frac{-b - \\sqrt{\\Delta }}{2a}$"]);
    const yours = page.getByText("Twoja odpowiedź").locator("xpath=following-sibling::span[1]");
    await expect(yours.locator(".katex .mfrac")).toHaveCount(1);
    await expect(yours.locator(".katex-html")).toContainText("Δ");
  });
});

/** The answer card in light and dark at this project's width (1440 on desktop, 390 on a phone). */
async function shots(page: Page, name: string) {
  const phone = (page.viewportSize()?.width ?? 1440) < 640;
  if (!phone) await page.setViewportSize({ width: 1440, height: 900 });
  else await page.setViewportSize({ width: 390, height: 844 });
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((theme) => (document.documentElement.dataset.dashboardTheme = theme), theme);
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${SHOTS}/${name}-${phone ? 390 : 1440}-${theme}.png` });
  }
  await page.evaluate(() => (document.documentElement.dataset.dashboardTheme = "light"));
}
