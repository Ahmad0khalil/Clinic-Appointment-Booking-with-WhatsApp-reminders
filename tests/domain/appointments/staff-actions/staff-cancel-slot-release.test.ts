import { describe, expect, it } from "vitest";

import { AppointmentStatus, StaffRole } from "../../../../src/generated/prisma/client";
import {
  createStaffActionFixture,
  staffUser,
} from "./staff-action-fixtures";

describe("staff cancellation slot release", () => {
  it("cancels the appointment, clears needs rescheduling, and cancels reminders", async () => {
    const fixture = createStaffActionFixture({
      needsRescheduling: true,
      status: AppointmentStatus.Confirmed,
    });

    await fixture.service.cancel(
      "appointment-1",
      staffUser(StaffRole.Receptionist),
    );

    expect(fixture.appointment).toMatchObject({
      status: AppointmentStatus.Cancelled,
      needsRescheduling: false,
    });
    expect(fixture.cancelledReminderIds).toEqual(["appointment-1"]);
    expect(fixture.auditChanges[0]).toMatchObject({
      staff: { id: "staff-1", role: StaffRole.Receptionist },
      previousStatus: AppointmentStatus.Confirmed,
      status: AppointmentStatus.Cancelled,
      previousNeedsRescheduling: true,
      needsRescheduling: false,
    });
  });
});
