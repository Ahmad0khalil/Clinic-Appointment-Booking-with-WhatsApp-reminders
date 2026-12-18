import { describe, expect, it } from "vitest";

import { AppointmentStatus, Language } from "../../../../src/generated/prisma/client";
import {
  bookingStart,
  createBookingFixture,
  validBookingInput,
} from "./booking-fixtures";

describe("patient booking", () => {
  it("creates a Booked appointment and returns confirmation details with a cancel link", async () => {
    const fixture = createBookingFixture();

    const confirmation = await fixture.service.book({
      ...validBookingInput,
      language: Language.English,
    });

    expect(confirmation).toMatchObject({
      appointment: {
        id: "appointment-created",
        patientName: "Patient One",
        doctorName: "Doctor One",
        status: AppointmentStatus.Booked,
        startsAt: bookingStart,
        endsAt: new Date(bookingStart.getTime() + 20 * 60_000),
        timeZone: "Asia/Damascus",
      },
      cancelLink:
        "https://clinic.example/api/public/links/" + "a".repeat(43),
    });
    expect(fixture.createdPatients).toEqual([
      {
        fullName: "Patient One",
        phoneE164: "+963944123456",
        preferredLanguage: Language.English,
      },
    ]);
    expect(fixture.createdAppointments).toHaveLength(1);
    expect(fixture.auditEvents).toHaveLength(1);
  });
});
