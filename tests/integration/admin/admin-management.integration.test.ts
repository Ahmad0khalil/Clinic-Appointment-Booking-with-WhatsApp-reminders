import { describe, expect, it } from "vitest";

import { createDoctorDeactivationService } from "../../../src/domain/doctors/deactivation";
import { AppointmentStatus } from "../../../src/generated/prisma/client";

describe("admin management integration", () => {
  it("deactivates doctors, flags future active appointments, and audits the staff change", async () => {
    const audit: unknown[] = [];
    const flagged: string[] = [];
    const service = createDoctorDeactivationService(
      {
        async findFutureActiveAppointments() {
          return [{
            id: "appointment-1",
            startsAt: new Date("2026-12-21T10:00:00.000Z"),
            status: AppointmentStatus.Confirmed,
            needsRescheduling: false,
          }];
        },
        async deactivateDoctor() {},
        async flagAppointments(ids) {
          flagged.push(...ids);
        },
        async appendAudit(_staffUserId, _doctorId, ids) {
          audit.push([...ids]);
        },
      },
      () => new Date("2026-12-20T10:00:00.000Z"),
    );

    await service.deactivate("doctor-1", "admin-1");
    expect(flagged).toEqual(["appointment-1"]);
    expect(audit).toEqual([["appointment-1"]]);
  });
});
