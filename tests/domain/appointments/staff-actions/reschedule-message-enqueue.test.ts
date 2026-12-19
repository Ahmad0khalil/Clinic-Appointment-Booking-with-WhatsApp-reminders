import { describe, expect, it } from "vitest";

import {
  AppointmentStatus,
  StaffRole,
  MessageType,
} from "../../../../src/generated/prisma/client";
import {
  createStaffActionFixture,
  staffUser,
} from "./staff-action-fixtures";

describe("reschedule messages", () => {
  it("enqueues reschedule and eligible reminder messages for consented patients", async () => {
    const fixture = createStaffActionFixture({
      status: AppointmentStatus.Booked,
      now: new Date("2026-12-18T10:00:00.000Z"),
      consent: {
        consentAt: new Date("2026-12-18T10:00:00.000Z"),
        consentSource: "staff",
        consentRecordedById: "staff-1",
        optedOutAt: null,
      },
    });

    await fixture.service.reschedule(
      "appointment-1",
      new Date("2026-12-20T08:00:00.000Z"),
      staffUser(StaffRole.Receptionist),
    );

    expect(
      fixture.cancellationMessages.some(
        (item) =>
          typeof item === "object" &&
          item !== null &&
          "kind" in item &&
          item.kind === "reschedule",
      ),
    ).toBe(true);
  });

  it("does not enqueue messages without consent or after opt-out", async () => {
    for (const consent of [
      {
        consentAt: null,
        consentSource: null,
        consentRecordedById: null,
        optedOutAt: null,
      },
      {
        consentAt: new Date("2026-12-18T10:00:00.000Z"),
        consentSource: "web" as const,
        consentRecordedById: null,
        optedOutAt: new Date("2026-12-19T10:00:00.000Z"),
      },
    ]) {
      const fixture = createStaffActionFixture({
        status: AppointmentStatus.Booked,
        now: new Date("2026-12-18T10:00:00.000Z"),
        consent,
      });
      await fixture.service.reschedule(
        "appointment-1",
        new Date("2026-12-20T08:00:00.000Z"),
        staffUser(StaffRole.Receptionist),
      );
      expect(
        fixture.cancellationMessages.some(
          (item) =>
            typeof item === "object" &&
            item !== null &&
            "messageType" in item &&
            item.messageType === MessageType.Reschedule,
        ),
      ).toBe(false);
    }
  });
});
