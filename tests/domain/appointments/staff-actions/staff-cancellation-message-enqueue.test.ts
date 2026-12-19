import { describe, expect, it } from "vitest";

import {
  Language,
  MessageType,
  StaffRole,
} from "../../../../src/generated/prisma/client";
import {
  createStaffActionFixture,
  staffUser,
} from "./staff-action-fixtures";

describe("staff cancellation messages", () => {
  it("enqueues a cancellation message for a consented patient", async () => {
    const fixture = createStaffActionFixture({
      consent: {
        consentAt: new Date("2026-12-18T10:00:00.000Z"),
        consentSource: "staff",
        consentRecordedById: "staff-recording",
        optedOutAt: null,
      },
    });

    await fixture.service.cancel(
      "appointment-1",
      staffUser(StaffRole.Admin),
    );

    expect(fixture.cancellationMessages).toMatchObject([
      {
        messageType: MessageType.Cancellation,
        language: Language.English,
        variables: {
          patient_name: "Patient One",
          doctor_name: "Doctor One",
          clinic_name: "Example Clinic",
          booking_link: "https://clinic.example/",
        },
      },
    ]);
  });

  it.each([
    {
      consent: {
        consentAt: null,
        consentSource: null,
        consentRecordedById: null,
        optedOutAt: null,
      },
    },
    {
      consent: {
        consentAt: new Date("2026-12-18T10:00:00.000Z"),
        consentSource: "web" as const,
        consentRecordedById: null,
        optedOutAt: new Date("2026-12-19T10:00:00.000Z"),
      },
    },
  ])("does not enqueue without consent or after opt-out", async ({ consent }) => {
    const fixture = createStaffActionFixture({ consent });

    await fixture.service.cancel(
      "appointment-1",
      staffUser(StaffRole.Receptionist),
    );

    expect(fixture.cancellationMessages).toHaveLength(0);
  });
});
