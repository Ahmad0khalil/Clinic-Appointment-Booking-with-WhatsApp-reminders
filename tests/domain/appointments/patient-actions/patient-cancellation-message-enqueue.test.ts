import {
  AppointmentStatus,
  Language,
  MessageType,
} from "../../../../src/generated/prisma/client";
import { describe, expect, it } from "vitest";

import { createPatientActionFixture } from "./patient-action-fixtures";

describe("patient cancellation messages", () => {
  it("enqueues a cancellation message for a consented patient", async () => {
    const fixture = createPatientActionFixture({
      consent: {
        consentAt: new Date("2026-12-18T10:00:00.000Z"),
        consentSource: "web",
        consentRecordedById: null,
        optedOutAt: null,
      },
    });
    const tokens = await fixture.issueTokens();

    await expect(
      fixture.service.performLinkAction(tokens.cancelToken),
    ).resolves.toMatchObject({
      kind: "changed",
      status: AppointmentStatus.Cancelled,
    });
    expect(fixture.cancellationMessages).toMatchObject([
      {
        messageType: MessageType.Cancellation,
        language: Language.English,
        variables: {
          patient_name: "Patient One",
          doctor_name: "Doctor One",
          clinic_name: "Example Clinic",
          booking_link: "https://clinic.example/en/booking",
        },
      },
    ]);
  });

  it.each([
    {
      name: "without recorded consent",
      consent: {
        consentAt: null,
        consentSource: null,
        consentRecordedById: null,
        optedOutAt: null,
      },
    },
    {
      name: "after opting out",
      consent: {
        consentAt: new Date("2026-12-18T10:00:00.000Z"),
        consentSource: "web" as const,
        consentRecordedById: null,
        optedOutAt: new Date("2026-12-19T10:00:00.000Z"),
      },
    },
  ])("does not enqueue a message $name", async ({ consent }) => {
    const fixture = createPatientActionFixture({ consent });
    const tokens = await fixture.issueTokens();

    await expect(
      fixture.service.performLinkAction(tokens.cancelToken),
    ).resolves.toMatchObject({ kind: "changed" });
    expect(fixture.cancellationMessages).toHaveLength(0);
  });
});
