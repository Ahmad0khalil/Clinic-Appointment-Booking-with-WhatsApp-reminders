import { expect, test } from "@playwright/test";

test("the application serves its root page", async ({ page }) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: "Clinic Appointment Booking" }),
  ).toBeVisible();
});
