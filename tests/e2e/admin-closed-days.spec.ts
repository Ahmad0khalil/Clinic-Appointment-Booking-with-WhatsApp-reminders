import { expect, test } from "@playwright/test";

import { mockAdminApi, mockPublicDoctors, mockStaffSession, testDoctor, json } from "./helpers";

test("admin can close a clinic-wide holiday and patients see no slots for that day", async ({ page }) => {
  const state = await mockAdminApi(page);
  await mockStaffSession(page, "Admin");
  await mockPublicDoctors(page);
  await page.route("**/api/public/doctors/*/slots?*", async (route) => {
    const date = new URL(route.request().url()).searchParams.get("date");
    const closed = state.closedDays.some((day) => day.date.startsWith(`${date}T`));
    await json(route, {
      doctorId: testDoctor.id,
      clinicDate: date,
      timeZone: "Asia/Damascus",
      slots: closed ? [] : [{
        startsAt: "2027-01-04T06:00:00.000Z",
        endsAt: "2027-01-04T06:20:00.000Z",
      }],
    });
  });

  await page.goto("/en/admin");
  await page.locator('#closed-days input[name="date"]').fill("2027-01-04");
  await page.locator('#closed-days input[name="label"]').fill("Clinic holiday");
  await page.getByRole("button", { name: "Add closed day" }).click();
  await expect.poll(() => state.closedDays).toHaveLength(1);
  await expect(page.getByText("Clinic holiday")).toBeVisible();

  await page.goto("/en/booking");
  await page.locator('select[name="doctorId"]').selectOption(testDoctor.id);
  await page.locator('input[name="date"]').fill("2027-01-04");
  await expect(page.getByText("There are no available times for this date.")).toBeVisible();
});
