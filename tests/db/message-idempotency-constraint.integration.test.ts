import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  createDoctorAndPatient,
  expectSqlState,
  insertAppointment,
  withMigratedSchema,
} from "./postgres-harness";

describe("message idempotency constraint", () => {
  it("uniquely keys a message by appointment, type, and appointment start time", async () => {
    await withMigratedSchema(async (client) => {
      const appointmentId = randomUUID();
      const { doctorId, patientId } = await createDoctorAndPatient(client);
      const startsAt = "2026-01-01T10:00:00Z";
      await insertAppointment(client, {
        id: appointmentId,
        patientId,
        doctorId,
        startsAt,
        endsAt: "2026-01-01T10:20:00Z",
        status: "Booked",
      });

      const insertMessage = (messageType: string, appointmentStartAt: string) =>
        client.query(
          `INSERT INTO message_log
             (id, appointment_id, message_type, appointment_start_at, language, rendered_text, updated_at)
           VALUES ($1, $2, $3::"MessageType", $4, 'ar', 'message', NOW())`,
          [randomUUID(), appointmentId, messageType, appointmentStartAt],
        );

      await insertMessage("Reminder", startsAt);
      await expectSqlState(insertMessage("Reminder", startsAt), "23505");
      await expect(
        insertMessage("Reminder", "2026-01-02T10:00:00Z"),
      ).resolves.toMatchObject({ rowCount: 1 });
      await expect(
        insertMessage("Cancellation", startsAt),
      ).resolves.toMatchObject({ rowCount: 1 });
    });
  });
});
