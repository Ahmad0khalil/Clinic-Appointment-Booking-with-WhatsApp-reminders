import { describe, expect, it } from "vitest";

import { Language } from "../../../../src/generated/prisma/client";
import {
  createBookingFixture,
  validBookingInput,
} from "./booking-fixtures";

describe("manual booking consent", () => {
  it("records phone agreement with the staff identity and source", async () => {
    const fixture = createBookingFixture();

    await fixture.service.bookForStaff(
      {
        ...validBookingInput,
        language: Language.English,
        patientAgreedByPhone: true,
      },
      "staff-17",
    );

    expect(fixture.recordedStaffConsents).toEqual([
      { patientId: "patient-created", staffUserId: "staff-17" },
    ]);
    expect(fixture.createdAppointments[0]?.createdByStaffId).toBe("staff-17");
    expect(fixture.auditEvents[0]).toMatchObject({
      actor: { type: "staff", id: "staff-17" },
      appointment: { status: "Booked" },
    });
    expect(fixture.enqueuedMessages).toHaveLength(1);
  });

  it("allows a manual booking without recording consent", async () => {
    const fixture = createBookingFixture();

    await fixture.service.bookForStaff(validBookingInput, "staff-17");

    expect(fixture.recordedStaffConsents).toHaveLength(0);
    expect(fixture.enqueuedMessages).toHaveLength(0);
  });
});
