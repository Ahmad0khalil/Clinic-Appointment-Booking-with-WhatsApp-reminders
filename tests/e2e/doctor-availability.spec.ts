import { expect, test } from "@playwright/test";

import { json, mockPublicDoctors, mockStaffSession, testDoctor } from "./helpers";

test("doctor can edit hours, handle overlaps, and preview and confirm time off", async ({ page }) => {
  const affected = [{
    id: "appointment-1",
    startsAt: "2027-01-05T06:00:00.000Z",
    endsAt: "2027-01-05T06:20:00.000Z",
    status: "Booked",
  }];
  const applied: Array<Record<string, unknown>> = [];
  await mockStaffSession(page, "Doctor");
  await mockPublicDoctors(page);
  await page.route(`**/api/staff/doctors/${testDoctor.id}/working-hours`, async (route) => {
    if (route.request().method() === "GET") {
      await json(route, {
        doctorId: testDoctor.id,
        ranges: [{ weekday: 0, startMinute: 540, endMinute: 600 }],
        timeZone: "Asia/Damascus",
      });
      return;
    }
    await json(route, { error: "Working-hour ranges for the same day cannot overlap." }, 400);
  });
  await page.route(`**/api/staff/doctors/${testDoctor.id}/time-off`, async (route) => {
    if (route.request().method() === "GET") {
      await json(route, { timeOff: [] });
      return;
    }
    const body = route.request().postDataJSON() as Record<string, unknown>;
    if (body.preview === true) {
      await json(route, { affectedAppointments: affected });
      return;
    }
    applied.push(body);
    await json(route, { created: true, affectedAppointments: affected });
  });

  await page.goto("/ar/doctor/availability");
  await expect(page.locator("div.locale-page[lang='ar'][dir='rtl']")).toBeVisible();
  await expect(page.getByRole("heading", { name: "ساعات العمل" })).toBeVisible();
  await page.getByRole("button", { name: "إضافة فترة" }).click();
  await page.getByRole("button", { name: "حفظ ساعات العمل" }).click();
  await expect(page.locator('p[role="alert"]')).toContainText("cannot overlap");

  await page.locator('input[type="datetime-local"]').nth(0).fill("2027-01-05T09:00");
  await page.locator('input[type="datetime-local"]').nth(1).fill("2027-01-05T10:00");
  await page.getByRole("button", { name: "معاينة المواعيد المتأثرة" }).click();
  await expect(page.getByText("Booked")).toBeVisible();
  await page.getByRole("button", { name: "تأكيد الإجازة وتطبيقها" }).click();
  await expect(page.getByText("تم حفظ الإجازة.")).toBeVisible();
  expect(applied).toHaveLength(1);
  expect(applied[0]).toMatchObject({ confirmed: true });
});

test("English doctor availability uses left-to-right layout", async ({ page }) => {
  await mockStaffSession(page, "Doctor");
  await mockPublicDoctors(page);
  await page.route(`**/api/staff/doctors/${testDoctor.id}/working-hours`, (route) =>
    json(route, { ranges: [], timeZone: "Asia/Damascus" }),
  );
  await page.route(`**/api/staff/doctors/${testDoctor.id}/time-off`, (route) =>
    json(route, { timeOff: [] }),
  );

  await page.goto("/en/doctor/availability");
  await expect(page.locator("div.locale-page[lang='en'][dir='ltr']")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Working hours" })).toBeVisible();
});
