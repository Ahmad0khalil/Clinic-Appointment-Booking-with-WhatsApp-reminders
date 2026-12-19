import { describe, expect, it } from "vitest";

import { createBookingFixture, validBookingInput } from "../../domain/appointments/booking/booking-fixtures";
import { PatientAppointmentLimitError, PatientBookingValidationError } from "../../../src/domain/appointments/booking/patient-booking-service";

describe("appointment booking integration", () => {
  it("validates consent/no-consent and booking-limit behavior", async () => {
    const withoutConsent = createBookingFixture();
    await expect(
      withoutConsent.service.book(validBookingInput),
    ).resolves.toMatchObject({ appointment: { status: "Booked" } });
    expect(withoutConsent.enqueuedMessages).toHaveLength(0);

    const withConsent = createBookingFixture();
    await expect(
      withConsent.service.book({
        ...validBookingInput,
        whatsappConsent: true,
      }),
    ).resolves.toMatchObject({ appointment: { status: "Booked" } });
    expect(withConsent.enqueuedMessages).toHaveLength(1);

    const atLimit = createBookingFixture({
      existingPatient: true,
      futureAppointmentCount: 3,
    });
    await expect(
      atLimit.service.book(validBookingInput),
    ).rejects.toBeInstanceOf(PatientAppointmentLimitError);

    await expect(
      createBookingFixture().service.book({
        ...validBookingInput,
        phoneNumber: "not-a-phone",
      }),
    ).rejects.toBeInstanceOf(PatientBookingValidationError);
  });
});
