import { expect, test } from "@playwright/test";

import { mockBookingSlots, mockPublicDoctors } from "./helpers";

test("Arabic and English booking pages use the matching direction and language", async ({ page }) => {
  await mockPublicDoctors(page);
  await mockBookingSlots(page, []);

  await page.goto("/ar/booking");
  await expect(page.locator("div.locale-page[lang='ar'][dir='rtl']")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "حجز موعد" })).toBeVisible();

  await page.goto("/en/booking");
  await expect(page.locator("div.locale-page[lang='en'][dir='ltr']")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByRole("heading", { name: "Book an appointment" })).toBeVisible();
});
