import { describe, expect, it } from "vitest";

import {
  TimeOffConfirmationRequiredError,
  createTimeOffService,
  type AffectedAppointment,
  type TimeOffRepository,
} from "../../../src/domain/time-off/time-off";

describe("time-off affected appointments", () => {
  it("lists affected appointments and requires explicit confirmation", async () => {
    const affected: AffectedAppointment[] = [
      {
        id: "appointment-1",
        startsAt: new Date("2026-12-20T09:00:00.000Z"),
        endsAt: new Date("2026-12-20T09:20:00.000Z"),
        status: "Booked",
      },
    ];
    const repository = createTimeOffRepository(affected);
    const service = createTimeOffService(repository);
    const change = {
      doctorId: "doctor-1",
      staffUserId: "staff-1",
      startsAt: new Date("2026-12-20T08:30:00.000Z"),
      endsAt: new Date("2026-12-20T10:30:00.000Z"),
      confirmed: false,
    };

    await expect(service.preview(change)).resolves.toEqual(affected);
    await expect(service.apply(change)).rejects.toBeInstanceOf(
      TimeOffConfirmationRequiredError,
    );
    expect(repository.created).toBe(false);
    expect(repository.flagged).toHaveLength(0);

    await expect(
      service.apply({ ...change, confirmed: true }),
    ).resolves.toEqual(affected);
    expect(repository.created).toBe(true);
    expect(repository.flagged).toEqual(["appointment-1"]);
  });
});

function createTimeOffRepository(affected: AffectedAppointment[]) {
  let created = false;
  const flagged: string[] = [];
  const audit: unknown[] = [];
  const repository: TimeOffRepository = {
    async findAffectedAppointments() {
      return affected;
    },
    async createTimeOff() {
      created = true;
    },
    async flagAppointments(ids) {
      flagged.push(...ids);
    },
    async appendAudit(_staffUserId, _doctorId, interval, ids) {
      audit.push({ interval, ids });
    },
  };
  return {
    ...repository,
    get created() {
      return created;
    },
    flagged,
    audit,
  };
}
