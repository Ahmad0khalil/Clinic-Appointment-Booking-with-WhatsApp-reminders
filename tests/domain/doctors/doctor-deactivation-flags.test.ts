import { describe, expect, it } from "vitest";

import { AppointmentStatus } from "../../../src/generated/prisma/client";
import {
  createDoctorDeactivationService,
  type DoctorDeactivationRepository,
  type DoctorAppointmentRecord,
} from "../../../src/domain/doctors/deactivation";

describe("doctor deactivation flags", () => {
  it("flags only future Booked and Confirmed appointments", async () => {
    const now = new Date("2026-12-20T10:00:00.000Z");
    const futureBooked: DoctorAppointmentRecord = {
      id: "booked",
      startsAt: new Date("2026-12-20T11:00:00.000Z"),
      status: AppointmentStatus.Booked,
      needsRescheduling: false,
    };
    const futureConfirmed: DoctorAppointmentRecord = {
      id: "confirmed",
      startsAt: new Date("2026-12-21T11:00:00.000Z"),
      status: AppointmentStatus.Confirmed,
      needsRescheduling: false,
    };
    const pastBooked: DoctorAppointmentRecord = {
      id: "past",
      startsAt: new Date("2026-12-20T09:00:00.000Z"),
      status: AppointmentStatus.Booked,
      needsRescheduling: false,
    };
    const cancelled: DoctorAppointmentRecord = {
      id: "cancelled",
      startsAt: new Date("2026-12-21T11:00:00.000Z"),
      status: AppointmentStatus.Cancelled,
      needsRescheduling: false,
    };
    const finalStatuses = [
      AppointmentStatus.Cancelled,
      AppointmentStatus.Completed,
      AppointmentStatus.NoShow,
    ];
    const repository = createRepository([
      futureBooked,
      futureConfirmed,
      pastBooked,
      cancelled,
    ]);
    const service = createDoctorDeactivationService(
      repository,
      () => now,
    );

    await expect(
      service.deactivate("doctor-1", "staff-1"),
    ).resolves.toEqual([futureBooked, futureConfirmed]);
    expect(repository.flaggedIds).toEqual(["booked", "confirmed"]);
    expect(repository.auditIds).toEqual(["booked", "confirmed"]);
    expect(finalStatuses).not.toContain(AppointmentStatus.Booked);
  });
});

function createRepository(records: DoctorAppointmentRecord[]) {
  const flaggedIds: string[] = [];
  let deactivated = false;
  let auditIds: string[] = [];
  const repository: DoctorDeactivationRepository = {
    async findFutureActiveAppointments() {
      return records;
    },
    async deactivateDoctor() {
      deactivated = true;
    },
    async flagAppointments(ids) {
      flaggedIds.push(...ids);
    },
    async appendAudit(_staffUserId, _doctorId, ids) {
      auditIds = [...ids];
    },
  };
  return {
    ...repository,
    flaggedIds,
    get auditIds() {
      return auditIds;
    },
    get deactivated() {
      return deactivated;
    },
  };
}
