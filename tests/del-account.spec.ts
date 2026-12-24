import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { lookShots } from "./shots";

/*
 * DEL (16 Dec 2026): a second "Na pewno usunąć konto?" step after the e-mail. On the dev panel's preview, signed out, so
 * there is no account to delete; every server action is also stopped here and never reaches the server.
 * PAY_SHOTS=<dir> saves both steps, light and dark, at 1440 and 390.
 */

test.skip(Boolean(process.env.E2E_BASE_URL), "the dev panel only exists on the local dev server");
test.use({ viewport: { width: 1440, height: 900 }, devStudent: false });

const EMAIL = "ala.nowak@gmail.com";
const first = (page: Page) => page.getByRole("dialog", { name: "Usuń konto", exact: true });
const second = (page: Page) => page.getByRole("dialog", { name: "Na pewno usunąć konto?" });

/** The dialog open in the dev panel; `sent` counts the server actions, each held until `answer` is called. */
async function open(page: Page) {
  const actions = { sent: 0, answer: () => {} };
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.method() !== "POST" || !request.headers()["next-action"]) return route.fallback();
    actions.sent++;
    await new Promise<void>((resolve) => (actions.answer = resolve));
    await route.abort();
  });
  await page.goto("/login");
  await page.getByRole("button", { name: "Otwórz panel deweloperski Examax" }).click();
  await page.getByRole("region", { name: "Panel deweloperski Examax" }).getByRole("button", { name: "Usuń konto", exact: true }).click();
  await expect(first(page)).toBeVisible();
  return actions;
}

test.beforeEach(({ browserName }) => test.skip(browserName !== "chromium" || test.info().project.name !== "chromium", "checked once"));

test("Enter twice never deletes; cancel and reopen starts over", async ({ page }) => {
  const actions = await open(page);
  const field = first(page).getByLabel("Potwierdź adresem e-mail");
  await expect(first(page).getByText("Wpisz swój adres e-mail, aby przejść dalej.")).toBeVisible();
  // A wrong address goes nowhere.
  await field.fill("ktos@example.com");
  await field.press("Enter");
  await expect(first(page).getByRole("button", { name: "Dalej" })).toBeDisabled();
  await field.fill(EMAIL);
  await lookShots(page, "del-1");
  await field.press("Enter");
  await expect(second(page)).toBeVisible();
  await expect(second(page).getByText("Stracisz dostęp do konta i wszystkich postępów. Twoje dane zostaną trwale usunięte i nie da się ich odzyskać.")).toBeVisible();
  await expect(second(page).getByRole("button", { name: "Anuluj" })).toBeFocused();
  await lookShots(page, "del-2");
  // The second Enter lands on "Anuluj".
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(actions.sent).toBe(0);
  await page.getByRole("button", { name: "Otwórz ponownie" }).click();
  await expect(field).toHaveValue("");
});

test("only the red button sends, once; locked meanwhile; a failure shows and unlocks", async ({ page }) => {
  const actions = await open(page);
  await first(page).getByLabel("Potwierdź adresem e-mail").fill(EMAIL);
  await first(page).getByRole("button", { name: "Dalej" }).click();
  expect(actions.sent).toBe(0);
  // Out of preview mode, so the press really sends; the request is stopped above.
  await page.evaluate(() => void ((window as unknown as { __EXAMAX_UI_PREVIEW__: boolean }).__EXAMAX_UI_PREVIEW__ = false));
  const remove = second(page).getByRole("button", { name: "Usuń konto na zawsze" });
  await remove.click();
  await expect.poll(() => actions.sent).toBe(1);
  await expect(remove).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  await expect(second(page)).toBeVisible();
  actions.answer();
  await expect(second(page).getByRole("alert")).toBeVisible();
  await expect(remove).toBeEnabled();
  expect(actions.sent).toBe(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
