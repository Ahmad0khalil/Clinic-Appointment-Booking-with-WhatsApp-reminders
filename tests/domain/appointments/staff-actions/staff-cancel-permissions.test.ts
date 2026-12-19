import { describe, expect, it } from "vitest";

import { AppointmentStatus, StaffRole } from "../../../../src/generated/prisma/client";
import {
  StaffActionPermissionError,
  StaffStatusTransitionError,
} from "../../../../src/domain/appointments/staff-actions/staff-action-service";
import {
  createStaffActionFixture,
  staffUser,
} from "./staff-action-fixtures";

describe("staff cancellation permissions", () => {
  it("allows receptionist and admin to cancel active appointments", async () => {
    for (const role of [StaffRole.Receptionist, StaffRole.Admin]) {
      const fixture = createStaffActionFixture();
      await expect(
        fixture.service.cancel("appointment-1", staffUser(role)),
      ).resolves.toEqual({
        kind: "cancelled",
        status: AppointmentStatus.Cancelled,
      });
    }
  });

  it("allows a doctor to cancel their own appointment at any time", async () => {
    const fixture = createStaffActionFixture({
      startsAt: new Date("2026-12-20T10:30:00.000Z"),
    });

    await expect(
      fixture.service.cancel("appointment-1", staffUser(StaffRole.Doctor)),
    ).resolves.toMatchObject({
      kind: "cancelled",
      status: AppointmentStatus.Cancelled,
    });
  });

  it("rejects cancellation of another doctor's appointment", async () => {
    const fixture = createStaffActionFixture();

    await expect(
      fixture.service.cancel(
        "appointment-1",
        staffUser(StaffRole.Doctor, { doctorId: "doctor-2" }),
      ),
    ).rejects.toBeInstanceOf(StaffActionPermissionError);
  });

  it("rejects cancellation of a final appointment", async () => {
    const fixture = createStaffActionFixture({
      status: AppointmentStatus.Completed,
    });

    await expect(
      fixture.service.cancel("appointment-1", staffUser(StaffRole.Admin)),
    ).rejects.toBeInstanceOf(StaffStatusTransitionError);
  });
});
