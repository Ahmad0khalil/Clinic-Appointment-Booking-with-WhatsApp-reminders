import { AppointmentStatus } from "../../../../src/generated/prisma/client";
import { describe, expect, it } from "vitest";

import { createPatientActionFixture } from "./patient-action-fixtures";

describe("patient cancellation releases the slot", () => {
  it("cancels the appointment, clears its rescheduling flag, and cancels pending reminders", async () => {
    const fixture = createPatientActionFixture({ needsRescheduling: true });
    const tokens = await fixture.issueTokens();

    await expect(
      fixture.service.performLinkAction(tokens.cancelToken),
    ).resolves.toEqual({
      kind: "changed",
      status: AppointmentStatus.Cancelled,
    });

    expect(fixture.appointment).toMatchObject({
      status: AppointmentStatus.Cancelled,
      needsRescheduling: false,
    });
    expect(fixture.cancelledReminderAppointmentIds).toEqual(["appointment-1"]);
    expect(fixture.statusChanges[0]).toMatchObject({
      previousStatus: AppointmentStatus.Booked,
      status: AppointmentStatus.Cancelled,
      previousNeedsRescheduling: true,
      needsRescheduling: false,
    });
  });
});
