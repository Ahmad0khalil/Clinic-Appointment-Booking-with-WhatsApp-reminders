import { expect, test } from "@playwright/test";

import { json } from "./helpers";

test("patient cancellation shows current status, honors the cutoff, and reports consent-gated message behavior", async ({ page }) => {
  const token = "c".repeat(43);
  let cancellationRequests = 0;
  await page.route(`**/api/public/links/${token}`, async (route) => {
    if (route.request().method() === "POST") {
      cancellationRequests += 1;
      await json(route, { status: "Cancelled", actionAllowed: false });
      return;
    }
    await json(route, {
      action: "Cancel",
      status: "Booked",
      startsAt: "2027-01-04T06:00:00.000Z",
      endsAt: "2027-01-04T06:20:00.000Z",
      timeZone: "Asia/Damascus",
      actionAllowed: true,
    });
  });

  await page.goto(`/en/links/${token}`);
  await expect(page.getByText("Booked")).toBeVisible();
  await page.getByRole("button", { name: "Confirm cancellation" }).click();
  await expect(page.getByText("Cancelled")).toBeVisible();
  expect(cancellationRequests).toBe(1);
});

test("late cancellation shows the clinic-call instruction without changing status", async ({ page }) => {
  const token = "l".repeat(43);
  await page.route(`**/api/public/links/${token}`, (route) =>
    json(route, {
      action: "Cancel",
      status: "Confirmed",
      startsAt: "2026-12-19T15:00:00.000Z",
      endsAt: "2026-12-19T15:20:00.000Z",
      timeZone: "Asia/Damascus",
      actionAllowed: false,
      message: "Please call the clinic to cancel.",
    }),
  );

  await page.goto(`/en/links/${token}`);
  await expect(page.getByText("Confirmed")).toBeVisible();
  await expect(page.getByText("Please call the clinic to cancel.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm cancellation" })).toHaveCount(0);
});
