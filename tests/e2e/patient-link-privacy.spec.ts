import { expect, test } from "@playwright/test";

import { json } from "./helpers";

test("invalid and expired links reveal only the generic invalid-link page", async ({ page }) => {
  const token = "x".repeat(43);
  await page.route(`**/api/public/links/${token}`, (route) =>
    json(route, { error: "Link not valid." }, 404),
  );

  await page.goto(`/ar/links/${token}`);
  await expect(page.getByText("الرابط غير صالح.")).toBeVisible();
  await expect(page.getByText(/2027/)).toHaveCount(0);
});
