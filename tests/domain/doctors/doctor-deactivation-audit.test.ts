import { describe, expect, it } from "vitest";

import { AppointmentStatus } from "../../../src/generated/prisma/client";
import {
  createDoctorDeactivationService,
  type DoctorDeactivationRepository,
} from "../../../src/domain/doctors/deactivation";

describe("doctor deactivation audit", () => {
  it("appends the staff change and affected appointment audit entries", async () => {
    const audit: Array<{ staffUserId: string; doctorId: string; ids: readonly string[] }> = [];
    const repository: DoctorDeactivationRepository = {
      async findFutureActiveAppointments() {
        return [
          {
            id: "appointment-1",
            startsAt: new Date("2026-12-21T11:00:00.000Z"),
            status: AppointmentStatus.Confirmed,
            needsRescheduling: false,
          },
        ];
      },
      async deactivateDoctor() {},
      async flagAppointments() {},
      async appendAudit(staffUserId, doctorId, ids) {
        audit.push({ staffUserId, doctorId, ids });
      },
    };
    const service = createDoctorDeactivationService(
      repository,
      () => new Date("2026-12-20T10:00:00.000Z"),
    );

    await service.deactivate("doctor-1", "staff-1");

    expect(audit).toEqual([
      {
        staffUserId: "staff-1",
        doctorId: "doctor-1",
        ids: ["appointment-1"],
      },
    ]);
  });
});
