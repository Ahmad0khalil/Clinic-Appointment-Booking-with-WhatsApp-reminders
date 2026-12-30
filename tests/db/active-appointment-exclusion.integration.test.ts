import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  createDoctorAndPatient,
  expectSqlState,
  insertAppointment,
  withMigratedSchema,
} from "./postgres-harness";

describe("active appointment exclusion constraint", () => {
  it("rejects overlapping active appointments and permits adjacent or final appointments", async () => {
    await withMigratedSchema(async (client) => {
      const { doctorId, patientId } = await createDoctorAndPatient(client);
      const { patientId: secondPatientId } = await createDoctorAndPatient(client);

      await insertAppointment(client, {
        id: randomUUID(),
        patientId,
        doctorId,
        startsAt: "2026-01-01T10:00:00Z",
        endsAt: "2026-01-01T10:20:00Z",
        status: "Booked",
      });

      await expectSqlState(
        insertAppointment(client, {
          id: randomUUID(),
          patientId: secondPatientId,
          doctorId,
          startsAt: "2026-01-01T10:10:00Z",
          endsAt: "2026-01-01T10:30:00Z",
          status: "Confirmed",
        }),
        "23P01",
      );

      await expect(
        insertAppointment(client, {
          id: randomUUID(),
          patientId: secondPatientId,
          doctorId,
          startsAt: "2026-01-01T10:20:00Z",
          endsAt: "2026-01-01T10:40:00Z",
          status: "Booked",
        }),
      ).resolves.toBeUndefined();

      await expect(
        insertAppointment(client, {
          id: randomUUID(),
          patientId: secondPatientId,
          doctorId,
          startsAt: "2026-01-01T10:10:00Z",
          endsAt: "2026-01-01T10:30:00Z",
          status: "Cancelled",
        }),
      ).resolves.toBeUndefined();
    });
  });
});
