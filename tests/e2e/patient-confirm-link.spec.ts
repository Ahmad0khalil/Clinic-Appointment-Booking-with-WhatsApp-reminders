import { expect, test } from "@playwright/test";

import { json } from "./helpers";

test("patient confirms attendance from a valid reminder link", async ({ page }) => {
  const token = "f".repeat(43);
  let status = "Booked";
  await page.route(`**/api/public/links/${token}`, async (route) => {
    if (route.request().method() === "POST") {
      status = "Confirmed";
      await json(route, { status, actionAllowed: false });
      return;
    }
    await json(route, {
      action: "Confirm",
      status,
      startsAt: "2027-01-04T06:00:00.000Z",
      endsAt: "2027-01-04T06:20:00.000Z",
      timeZone: "Asia/Damascus",
      actionAllowed: status === "Booked",
    });
  });

  await page.goto(`/en/links/${token}`);
  await expect(page.getByText("Booked")).toBeVisible();
  await page.getByRole("button", { name: "Confirm attendance" }).click();
  await expect(page.getByText("Confirmed")).toBeVisible();
});
