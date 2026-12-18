import { describe, expect, it } from "vitest";

import { AppointmentStatus } from "../../../src/generated/prisma/client";
import { createAuditService } from "../../../src/domain/audit/audit-service";
import type {
  AuditEntry,
  AuditRepository,
} from "../../../src/domain/audit/audit-types";

describe("appointment creation audit", () => {
  it("appends an appointment-created event with the initial state", async () => {
    const entries: AuditEntry[] = [];
    const repository: AuditRepository = {
      async append(entry) {
        entries.push(entry);
      },
    };
    const service = createAuditService(
      repository,
      () => new Date("2026-12-18T10:00:00.000Z"),
    );

    await service.recordAppointmentCreated(
      { type: "staff", id: "staff-1" },
      {
        id: "appointment-1",
        patientId: "patient-1",
        doctorId: "doctor-1",
        startsAt: new Date("2026-12-20T09:00:00.000Z"),
        endsAt: new Date("2026-12-20T09:20:00.000Z"),
        status: AppointmentStatus.Booked,
      },
    );

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      actorType: "staff",
      actorId: "staff-1",
      action: "created",
      entityType: "appointment",
      entityId: "appointment-1",
      newValues: {
        patientId: "patient-1",
        doctorId: "doctor-1",
        startsAt: "2026-12-20T09:00:00.000Z",
        endsAt: "2026-12-20T09:20:00.000Z",
        status: AppointmentStatus.Booked,
      },
    });
  });
});
