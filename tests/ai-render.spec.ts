import { expect, test } from "./fixtures";
import { SCHOOL_FORMULAS } from "../scripts/ai/school-formulas";

/**
 * AI-core item 1: the tutor's maths is always drawn. The real chat with a mocked route (no model, no database): sixty
 * school formulas, then Polish and English replies with headings, tables and lists. Nothing the student sees holds a
 * "$", "\", "{" or "}", in light and dark, at 1440 and 390. AI_SHOTS=<folder> keeps the pictures.
 */

const ROUTE = "**/api/dashboard/tutor";
const KEY = "examax:dashboard:v1";
const CHAT = "00000000-0000-4000-8000-0000000000d1";

const FORMULAS = `## Wzory\n\n${SCHOOL_FORMULAS.map((tex, index) => (index % 3 === 0 ? `\\[${tex}\\]` : index % 3 === 1 ? `Wzór ${index + 1}: \\(${tex}\\)` : `- punkt $${tex}$`)).join("\n\n")}`;
const POLISH = "## Ułamki zwykłe\n\nUłamek $\\frac{a}{b}$ ma **licznik** i **mianownik**.\n\n| Działanie | Wynik |\n|:--|--:|\n| $\\frac{1}{2} + \\frac{1}{3}$ | $\\frac{5}{6}$ |\n| $\\frac{2}{3} \\cdot \\frac{3}{4}$ | $\\frac{1}{2}$ |\n\n1. Sprowadź do wspólnego mianownika.\n2. Dodaj liczniki.\n   - mianownik zostaje\n   - skróć wynik\n\nPrzykład bez dolarów: \\frac{3}{6} = \\frac{1}{2}. Błędny wzór $\\frac{1}{$ też da się przeczytać.\n\nIle to $\\frac{1}{4} + \\frac{1}{2}$?";
const ENGLISH = "### Past simple or present perfect?\n\n* **Past simple**: a finished time (*yesterday*, *in 2020*)\n* **Present perfect**: no finished time (*ever*, *already*)\n\nTense | Example\n--- | ---\nPast simple | I **saw** it yesterday.\nPresent perfect | I **have seen** it.\n\nWhich one goes with *last week*?";

const line = (value: object) => `${JSON.stringify(value)}\n`;

for (const width of [1440, 390]) {
  test(`formulas, tables and lists are drawn, light and dark, at ${width}`, async ({ page, browserName }, info) => {
    test.skip(browserName !== "chromium" || info.project.name !== "chromium", "one browser; the widths are set here");
    test.setTimeout(120_000);
    const replies = [FORMULAS, POLISH, ENGLISH];
    let at = 0;
    await page.route(ROUTE, (route) => {
      const body = route.request().postDataJSON() as { probe?: boolean };
      if (body.probe) return route.fulfill({ status: 200, contentType: "application/json", body: '{"available":true}' });
      const text = replies[at++];
      const pieces = text.match(/[\s\S]{1,40}/g)!;
      return route.fulfill({ status: 200, contentType: "application/x-ndjson", body: pieces.map((v) => line({ t: "text", v })).join("") + line({ t: "done", chatId: CHAT, id: CHAT }) });
    });
    // A student past the onboarding, on Max so the three questions fit one session.
    await page.goto("/dashboard/onboarding");
    const pill = page.getByTitle("Dane podglądu panelu (tylko localhost)");
    const shown = await pill.waitFor({ timeout: 10_000 }).then(() => true, () => false);
    if (!shown) await page.keyboard.press("Alt+Shift+D");
    await pill.click();
    await page.getByRole("button", { name: "Wczytaj przykładową historię" }).click();
    await page.waitForURL(/\/dashboard$/);
    await page.waitForFunction((key) => !!JSON.parse(localStorage.getItem(key) ?? "null")?.practices?.length, KEY);
    await page.evaluate((key) => {
      const state = JSON.parse(localStorage.getItem(key)!);
      localStorage.setItem(key, JSON.stringify({ ...state, aiIntro: "done", plan: "max" }));
    }, KEY);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/dashboard/tutor");

    for (const [index, question] of ["Pokaż wzory", "Wytłumacz ułamki", "Explain the tenses"].entries()) {
      await page.getByLabel("Twoje pytanie").fill(question);
      await page.getByRole("button", { name: "Wyślij" }).click();
      // Copy shows under a reply once all of it has arrived.
      await expect(page.getByRole("button", { name: /Kopiuj/ })).toHaveCount(index + 1, { timeout: 60_000 });
    }
    const thread = page.locator("main ol").first();
    const look = () =>
      thread.evaluate((node) => {
        const copy = node.cloneNode(true) as HTMLElement;
        // KaTeX's copy for screen readers keeps the source in an annotation; it is never seen.
        // The tall brace of a system of equations is a drawn glyph, not a sign of the source.
        for (const hidden of copy.querySelectorAll(".katex-mathml, .katex-html .delimsizing")) hidden.remove();
        return { signs: copy.textContent!.match(/.{0,20}[$\\{}#|*].{0,20}/g) ?? [], formulas: node.querySelectorAll(".katex").length, errors: node.querySelectorAll(".katex-error").length, tables: node.querySelectorAll("table").length, wide: document.documentElement.scrollWidth > document.documentElement.clientWidth };
      });
    for (const theme of ["light", "dark"] as const) {
      await page.evaluate((value) => (document.documentElement.dataset.dashboardTheme = value), theme);
      const seen = await look();
      // The modulus and the set size are drawn with "|" inside formulas; outside them a "|" would be a raw table.
      expect(seen.signs.filter((found) => /[$\\{}#*]/.test(found))).toEqual([]);
      expect(seen).toMatchObject({ errors: 0, tables: 2, wide: false });
      // The sixty, and the Polish reply's seven; its one broken formula reads as text.
      expect(seen.formulas).toBe(60 + 7);
      // Formulas take the text's colour in both themes.
      const colours = await thread.evaluate((node) => [...node.querySelectorAll(".katex")].filter((formula) => getComputedStyle(formula).color !== getComputedStyle(formula.closest("div.text-charcoal") ?? node).color).length);
      expect(colours).toBe(0);
      if (process.env.AI_SHOTS) {
        // Tall enough for the whole conversation: the thread scrolls inside the page.
        await page.setViewportSize({ width, height: 4600 });
        await thread.screenshot({ path: `${process.env.AI_SHOTS}/render-${width}-${theme}.png` });
        await page.setViewportSize({ width, height: 900 });
      }
    }
  });
}
