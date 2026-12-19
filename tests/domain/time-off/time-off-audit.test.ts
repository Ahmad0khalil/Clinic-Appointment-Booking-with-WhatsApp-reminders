import { describe, expect, it } from "vitest";

import { createTimeOffService, type TimeOffRepository } from "../../../src/domain/time-off/time-off";

describe("time-off audit", () => {
  it("audits time-off and affected appointment flag changes", async () => {
    const audit: unknown[] = [];
    const repository: TimeOffRepository = {
      async findAffectedAppointments() {
        return [
          {
            id: "appointment-1",
            startsAt: new Date("2026-12-20T09:00:00.000Z"),
            endsAt: new Date("2026-12-20T09:20:00.000Z"),
            status: "Booked",
          },
        ];
      },
      async createTimeOff() {},
      async flagAppointments() {},
      async appendAudit(staffUserId, doctorId, interval, ids) {
        audit.push({ staffUserId, doctorId, interval, ids });
      },
    };
    const service = createTimeOffService(repository);

    await service.apply({
      doctorId: "doctor-1",
      staffUserId: "staff-1",
      startsAt: new Date("2026-12-20T08:30:00.000Z"),
      endsAt: new Date("2026-12-20T10:30:00.000Z"),
      confirmed: true,
    });

    expect(audit).toMatchObject([
      {
        staffUserId: "staff-1",
        doctorId: "doctor-1",
        ids: ["appointment-1"],
      },
    ]);
  });
});
