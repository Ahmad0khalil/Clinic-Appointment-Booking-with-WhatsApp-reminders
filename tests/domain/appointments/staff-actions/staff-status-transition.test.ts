import { describe, expect, it } from "vitest";

import {
  AppointmentStatus,
  StaffRole,
} from "../../../../src/generated/prisma/client";
import { StaffStatusTransitionError } from "../../../../src/domain/appointments/staff-actions/staff-action-service";
import {
  createStaffActionFixture,
  staffUser,
} from "./staff-action-fixtures";

describe("staff status transitions", () => {
  it.each([AppointmentStatus.Completed, AppointmentStatus.NoShow])(
    "allows %s after appointment start",
    async (status) => {
      const fixture = createStaffActionFixture({
        status: AppointmentStatus.Confirmed,
        startsAt: new Date("2026-12-20T09:00:00.000Z"),
      });

      await expect(
        fixture.service.changeStatus(
          "appointment-1",
          status,
          staffUser(StaffRole.Receptionist),
        ),
      ).resolves.toEqual({ kind: "changed", status });
      expect(fixture.appointment.status).toBe(status);
      expect(fixture.auditChanges[0]).toMatchObject({
        previousStatus: AppointmentStatus.Confirmed,
        status,
      });
    },
  );

  it("rejects Completed before appointment start", async () => {
    const fixture = createStaffActionFixture({
      startsAt: new Date("2026-12-20T10:30:00.000Z"),
    });

    await expect(
      fixture.service.changeStatus(
        "appointment-1",
        AppointmentStatus.Completed,
        staffUser(StaffRole.Admin),
      ),
    ).rejects.toBeInstanceOf(StaffStatusTransitionError);
  });

  it("rejects transitions from final statuses", async () => {
    const fixture = createStaffActionFixture({
      status: AppointmentStatus.Cancelled,
    });

    await expect(
      fixture.service.changeStatus(
        "appointment-1",
        AppointmentStatus.NoShow,
        staffUser(StaffRole.Receptionist),
      ),
    ).rejects.toBeInstanceOf(StaffStatusTransitionError);
  });
});
