import { expect, test } from "@playwright/test";

import { clinicDateTime, json, mockPublicDoctors, mockStaffSession, testDoctor } from "./helpers";

function todayAppointment() {
  const startsAt = new Date(Date.now() - 60 * 60_000);
  return {
    id: "appointment-1",
    patientId: "patient-1",
    patientName: "Patient Example",
    startsAt: startsAt.toISOString(),
    endsAt: new Date(startsAt.getTime() + 20 * 60_000).toISOString(),
    status: "Booked",
    needsRescheduling: true,
  };
}

test("receptionist schedule supports manual booking, reschedule, cancel, status updates, and opt-out", async ({ page }) => {
  const appointment = todayAppointment();
  const actions: string[] = [];
  await mockStaffSession(page);
  await mockPublicDoctors(page);
  await page.route("**/api/staff/messages", (route) =>
    json(route, { messages: [] }),
  );
  await page.route("**/api/staff/appointments*", async (route) => {
    if (route.request().method() === "GET") {
      const date = new URL(route.request().url()).searchParams.get("date");
      await json(route, {
        date,
        timeZone: "Asia/Damascus",
        doctors: [{
          doctorId: testDoctor.id,
          doctorName: testDoctor.displayName,
          appointments: [appointment],
        }],
      });
      return;
    }
    actions.push("manual-booking");
    await json(route, { appointment: { id: "new-appointment" } }, 201);
  });
  await page.route("**/api/staff/appointments/*/*", async (route) => {
    const action = new URL(route.request().url()).pathname.split("/").at(-1) ?? "";
    actions.push(action);
    await json(route, { updated: true });
  });
  await page.route("**/api/staff/patients/*/opt-out", async (route) => {
    actions.push("opt-out");
    await json(route, { optedOut: true });
  });

  await page.goto("/en/staff/appointments");
  await expect(page.getByRole("heading", { name: testDoctor.displayName })).toBeVisible();
  await expect(page.getByText("Patient Example")).toBeVisible();
  await expect(page.getByText("Needs rescheduling")).toBeVisible();

  await page.locator('select[name="doctorId"]').selectOption(testDoctor.id);
  await page.locator('input[name="startsAt"]').fill(clinicDateTime());
  await page.locator('input[name="fullName"]').fill("Phone Booking Patient");
  await page.locator('input[name="phoneNumber"]').fill("+963944123456");
  await page.locator('select[name="language"]').selectOption("en");
  await page.locator('input[name="patientAgreedByPhone"]').check();
  await page.getByRole("button", { name: "Create booking" }).click();
  await expect.poll(() => actions).toContain("manual-booking");

  await page.getByLabel("Reschedule Patient Example").fill(clinicDateTime());
  await page.getByRole("button", { name: "Reschedule", exact: true }).click();
  await expect.poll(() => actions).toContain("reschedule");
  await page.getByRole("button", { name: "Cancel appointment" }).click();
  await expect.poll(() => actions).toContain("cancel");
  await page.getByRole("button", { name: "Mark completed" }).click();
  await expect.poll(() => actions).toContain("status");
  await page.getByRole("button", { name: "Mark no-show" }).click();
  await expect.poll(() => actions.filter((action) => action === "status")).toHaveLength(2);
  await page.getByRole("button", { name: "Opt out of WhatsApp" }).click();
  await expect.poll(() => actions).toContain("opt-out");
});

test("doctor view is scoped and hides receptionist-only controls", async ({ page }) => {
  await mockStaffSession(page, "Doctor");
  await mockPublicDoctors(page);
  await page.route("**/api/staff/appointments*", (route) =>
    json(route, {
      date: "2026-12-19",
      timeZone: "Asia/Damascus",
      doctors: [{
        doctorId: testDoctor.id,
        doctorName: testDoctor.displayName,
        appointments: [todayAppointment()],
      }],
    }),
  );

  await page.goto("/en/staff/appointments");
  await expect(page.getByText("Patient Example")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Book by phone" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reschedule", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cancel appointment" })).toBeVisible();
});
