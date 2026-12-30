import { expect, test } from "@playwright/test";

import { mockAdminApi, mockStaffSession, testDoctor } from "./helpers";

test("admin can create, edit, and deactivate doctors and staff and update clinic settings and templates", async ({ page }) => {
  const state = await mockAdminApi(page);
  await mockStaffSession(page, "Admin");
  await page.goto("/ar/admin");
  await expect(page.locator("div.locale-page[lang='ar'][dir='rtl']")).toBeVisible();
  await expect(page.getByRole("heading", { name: "إدارة العيادة" })).toBeVisible();

  await page.locator("#doctors form").first().locator('input[name="displayName"]').fill("Dr New");
  await page.locator("#doctors form").first().locator('input[name="slotLengthMinutes"]').fill("30");
  await page.getByRole("button", { name: "إضافة طبيب" }).click();
  await expect.poll(() => state.doctors.some((doctor) => doctor.displayName === "Dr New")).toBe(true);

  const doctorEditor = page.locator("#doctors li").nth(1);
  await doctorEditor.locator('input[name="displayName"]').fill("Dr New Revised");
  await doctorEditor.locator('input[name="slotLengthMinutes"]').fill("25");
  await doctorEditor.locator('input[name="active"]').uncheck();
  await doctorEditor.getByRole("button", { name: "حفظ التغييرات" }).click();
  await expect.poll(() =>
    state.doctors.find((doctor) => doctor.displayName === "Dr New Revised")?.active,
  ).toBe(false);

  await page.locator("#staff-users form").first().locator('input[name="email"]').fill("doctor@clinic.test");
  await page.locator("#staff-users form").first().locator('input[name="password"]').fill("secure-pass-123");
  await page.locator("#staff-users form").first().locator('select[name="role"]').selectOption("Doctor");
  await page.locator("#staff-users form").first().locator('select[name="doctorId"]').selectOption(testDoctor.id);
  await page.getByRole("button", { name: "إضافة حساب موظف" }).click();
  await expect.poll(() => state.staff.some((staff) => staff.email === "doctor@clinic.test")).toBe(true);

  const staffEditor = page.locator("#staff-users li").nth(1);
  await staffEditor.locator('input[name="email"]').fill("doctor-edited@clinic.test");
  await staffEditor.locator('input[name="active"]').uncheck();
  await staffEditor.getByRole("button", { name: "حفظ التغييرات" }).click();
  await expect.poll(() =>
    state.staff.find((staff) => staff.email === "doctor-edited@clinic.test")?.active,
  ).toBe(false);

  await page.getByLabel("اسم العيادة").fill("Updated Clinic");
  await page.getByLabel("المنطقة الزمنية للعيادة").fill("Europe/London");
  await page.getByRole("button", { name: "حفظ", exact: true }).click();
  await expect.poll(() => state.settings.timeZone).toBe("Europe/London");

  await page.locator("#templates textarea").first().fill("تذكير جديد {date} {time}");
  await page.getByRole("button", { name: "حفظ القالب" }).first().click();
  await expect.poll(() => state.templates[0]?.template).toBe("تذكير جديد {date} {time}");

  await page.goto("/en/admin");
  await expect(page.locator("div.locale-page[lang='en'][dir='ltr']")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Clinic management" })).toBeVisible();
});
