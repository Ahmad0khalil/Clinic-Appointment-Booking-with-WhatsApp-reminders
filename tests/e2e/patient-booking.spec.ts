import { expect, test } from "@playwright/test";

import { json, mockBookingSlots, mockPublicDoctors, testDoctor } from "./helpers";

const slot = {
  startsAt: "2027-01-04T06:00:00.000Z",
  endsAt: "2027-01-04T06:20:00.000Z",
};

test("patient selects a slot, submits consent and language, and always gets a cancel link", async ({ page }) => {
  await mockPublicDoctors(page);
  await mockBookingSlots(page, [slot]);
  let booking: Record<string, unknown> | undefined;
  await page.route("**/api/public/appointments", async (route) => {
    booking = route.request().postDataJSON() as Record<string, unknown>;
    await json(route, {
      appointment: {
        id: "appointment-1",
        patientName: "Patient Example",
        doctorName: testDoctor.displayName,
        status: "Booked",
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        timeZone: "Asia/Damascus",
      },
      cancelLink: "https://clinic.example/en/links/valid-token",
    }, 201);
  });

  await page.goto("/en/booking");
  await page.locator('select[name="doctorId"]').selectOption(testDoctor.id);
  await page.locator('input[name="date"]').fill("2027-01-04");
  const timeChoice = page.getByRole("button", { name: /9:00/ });
  await expect(timeChoice).toBeVisible();
  await timeChoice.click();
  await page.locator('input[name="fullName"]').fill("Patient Example");
  await page.locator('input[name="phoneNumber"]').fill("+963944123456");
  await page.locator('select[name="language"]').selectOption("en");
  await expect(page.locator('input[name="whatsappConsent"]')).not.toBeChecked();
  await page.getByRole("button", { name: "Book appointment" }).click();

  await expect(page.getByRole("heading", { name: "Appointment booked" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open cancellation link" })).toHaveAttribute(
    "href",
    "/en/links/valid-token",
  );
  expect(booking).toMatchObject({
    doctorId: testDoctor.id,
    startsAt: slot.startsAt,
    language: "en",
    whatsappConsent: false,
  });
});
