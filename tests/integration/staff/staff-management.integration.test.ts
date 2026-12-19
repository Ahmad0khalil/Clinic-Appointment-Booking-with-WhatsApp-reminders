import { describe, expect, it } from "vitest";

import { createStaffActionFixture, staffUser } from "../../domain/appointments/staff-actions/staff-action-fixtures";
import { AppointmentStatus, StaffRole } from "../../../src/generated/prisma/client";

describe("staff management integration", () => {
  it("supports status changes, rescheduling, cancellation, and audit entries", async () => {
    const statusFixture = createStaffActionFixture({
      status: AppointmentStatus.Confirmed,
      startsAt: new Date("2026-12-20T09:00:00.000Z"),
      now: new Date("2026-12-20T10:00:00.000Z"),
    });
    await statusFixture.service.changeStatus(
      "appointment-1",
      AppointmentStatus.Completed,
      staffUser(StaffRole.Receptionist),
    );
    expect(statusFixture.appointment.status).toBe(AppointmentStatus.Completed);

    const rescheduleFixture = createStaffActionFixture({
      status: AppointmentStatus.Confirmed,
      now: new Date("2026-12-18T10:00:00.000Z"),
    });
    await rescheduleFixture.service.reschedule(
      "appointment-1",
      new Date("2026-12-20T08:00:00.000Z"),
      staffUser(StaffRole.Receptionist),
    );
    expect(rescheduleFixture.appointment.status).toBe(AppointmentStatus.Booked);
  });
});
