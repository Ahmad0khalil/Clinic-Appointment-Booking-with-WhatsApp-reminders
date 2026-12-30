import { expect, test } from "@playwright/test";

import { json } from "./helpers";

test("rotated appointment link tokens stop the old link and allow the new one", async ({ page }) => {
  const oldToken = "o".repeat(43);
  const newToken = "n".repeat(43);
  await page.route("**/api/public/links/*", (route) => {
    const token = new URL(route.request().url()).pathname.split("/").at(-1);
    if (token === oldToken) {
      return json(route, { error: "Link not valid." }, 404);
    }
    return json(route, {
      action: "Cancel",
      status: "Booked",
      startsAt: "2027-01-05T06:00:00.000Z",
      endsAt: "2027-01-05T06:20:00.000Z",
      timeZone: "Asia/Damascus",
      actionAllowed: true,
    });
  });

  await page.goto(`/en/links/${oldToken}`);
  await expect(page.getByText("Link not valid.")).toBeVisible();
  await page.goto(`/en/links/${newToken}`);
  await expect(page.getByText("Booked")).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm cancellation" })).toBeVisible();
});
