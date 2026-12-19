import { describe, expect, it } from "vitest";

import {
  AppointmentStatus,
  StaffRole,
} from "../../../../src/generated/prisma/client";
import {
  StaffRescheduleConflictError,
} from "../../../../src/domain/appointments/staff-actions/staff-action-service";
import {
  createStaffActionFixture,
  staffUser,
} from "./staff-action-fixtures";

describe("staff rescheduling", () => {
  it("moves a Confirmed appointment to a free slot and resets it to Booked", async () => {
    const fixture = createStaffActionFixture({
      status: AppointmentStatus.Confirmed,
      now: new Date("2026-12-18T10:00:00.000Z"),
    });

    await expect(
      fixture.service.reschedule(
        "appointment-1",
        new Date("2026-12-20T08:00:00.000Z"),
        staffUser(StaffRole.Receptionist),
      ),
    ).resolves.toEqual({
      kind: "rescheduled",
      status: AppointmentStatus.Booked,
    });

    expect(fixture.appointment).toMatchObject({
      status: AppointmentStatus.Booked,
      startsAt: new Date("2026-12-20T08:00:00.000Z"),
      needsRescheduling: false,
    });
    expect(fixture.cancelledReminderIds).toEqual(["appointment-1"]);
    expect(fixture.auditChanges[0]).toMatchObject({
      action: "rescheduled",
      previousStatus: AppointmentStatus.Confirmed,
      status: AppointmentStatus.Booked,
    });
  });

  it("rejects a taken or unavailable slot", async () => {
    const fixture = createStaffActionFixture({
      status: AppointmentStatus.Booked,
      now: new Date("2026-12-18T10:00:00.000Z"),
    });

    await expect(
      fixture.service.reschedule(
        "appointment-1",
        new Date("2026-12-20T12:00:00.000Z"),
        staffUser(StaffRole.Admin),
      ),
    ).rejects.toBeInstanceOf(StaffRescheduleConflictError);
  });
});
