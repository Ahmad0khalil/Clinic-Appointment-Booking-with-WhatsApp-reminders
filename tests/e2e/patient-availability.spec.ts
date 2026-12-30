import { expect, test } from "@playwright/test";

import { json, mockBookingSlots, mockPublicDoctors, testDoctor } from "./helpers";

test("shows only returned free slots and refreshes the list after a booking conflict", async ({ page }) => {
  const availableSlot = {
    startsAt: "2027-01-04T06:20:00.000Z",
    endsAt: "2027-01-04T06:40:00.000Z",
  };
  await mockPublicDoctors(page);
  await mockBookingSlots(page, [availableSlot]);
  await page.route("**/api/public/appointments", (route) =>
    json(route, {
      error: "This slot is no longer available.",
      availableSlots: [],
    }, 409),
  );

  await page.goto("/en/booking");
  await page.locator('select[name="doctorId"]').selectOption(testDoctor.id);
  await page.locator('input[name="date"]').fill("2027-01-04");
  const availableChoice = page.getByRole("button", { name: /9:20/ });
  await expect(availableChoice).toBeVisible();
  await expect(page.getByRole("button", { name: /9:00/ })).toHaveCount(0);
  await availableChoice.click();
  await page.locator('input[name="fullName"]').fill("Patient Example");
  await page.locator('input[name="phoneNumber"]').fill("+963944123456");
  await page.getByRole("button", { name: "Book appointment" }).click();

  await expect(page.locator('p[role="alert"]')).toContainText("This slot is no longer available.");
  await expect(page.getByRole("button", { name: /9:20/ })).toHaveCount(0);
});
