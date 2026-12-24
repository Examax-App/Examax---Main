import type { Page } from "@playwright/test";

/** Saves a report picture with PAY_SHOTS=<dir>: light and dark, at 1440 and 390. The theme is the attribute the dashboard itself sets; it and the 1440 view are put back. */
export async function lookShots(page: Page, name: string, { fullPage = false } = {}) {
  const dir = process.env.PAY_SHOTS;
  if (!dir) return;
  const theme = (value: string | null) =>
    page.evaluate((next) => (next ? document.documentElement.setAttribute("data-dashboard-theme", next) : document.documentElement.removeAttribute("data-dashboard-theme")), value);
  const was = await page.evaluate(() => document.documentElement.getAttribute("data-dashboard-theme"));
  for (const look of ["light", "dark"]) {
    await theme(look);
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(200);
      await page.screenshot({ path: `${dir}/${name}-${width}-${look}.png`, fullPage });
    }
  }
  await theme(was);
  await page.setViewportSize({ width: 1440, height: 900 });
}
