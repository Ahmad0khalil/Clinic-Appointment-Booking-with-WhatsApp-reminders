import "dotenv/config";

import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  Language,
  MessageStatus,
  MessageType,
  PrismaClient,
} from "../../src/generated/prisma/client";
import { describe, expect, it } from "vitest";

import { createMessageWorkerRepository } from "../../src/db/message-worker-repository";
import { withMigratedSchema } from "./postgres-harness";

describe("message terminal failure", () => {
  it("persists Failed and flags the appointment", async () => {
    await withMigratedSchema(async (client, schemaName) => {
      const databaseUrl = new URL(process.env.DATABASE_URL_TEST!);
      databaseUrl.searchParams.delete("schema");
      const prisma = new PrismaClient({
        adapter: new PrismaPg(
          { connectionString: databaseUrl.toString() },
          { schema: schemaName },
        ),
      });

      try {
        const doctorId = randomUUID();
        const patientId = randomUUID();
        const appointmentId = randomUUID();
        const messageId = randomUUID();
        const startsAt = new Date("2026-12-20T06:00:00.000Z");

        await client.query(
          `INSERT INTO clinic_settings (id, clinic_name, updated_at)
           VALUES (1, 'Example Clinic', NOW())`,
        );
        await client.query(
          `INSERT INTO doctors (id, display_name, updated_at)
           VALUES ($1, 'Doctor', NOW())`,
          [doctorId],
        );
        await client.query(
          `INSERT INTO patients
             (id, full_name, phone_e164, preferred_language, updated_at)
           VALUES ($1, 'Patient', '+963944123456', 'en', NOW())`,
          [patientId],
        );
        await client.query(
          `INSERT INTO appointments
             (id, patient_id, doctor_id, starts_at, ends_at,
              slot_length_minutes, status, updated_at)
           VALUES ($1, $2, $3, $4, $5, 20, 'Booked', NOW())`,
          [
            appointmentId,
            patientId,
            doctorId,
            startsAt,
            new Date(startsAt.getTime() + 20 * 60_000),
          ],
        );
        await prisma.messageLog.create({
          data: {
            id: messageId,
            appointmentId,
            messageType: MessageType.Reminder,
            appointmentStartAt: startsAt,
            language: Language.English,
            renderedText: "Reminder",
            status: MessageStatus.Sending,
          },
        });

        const repository = createMessageWorkerRepository(prisma);
        await repository.markFailed(
          messageId,
          appointmentId,
          "invalid number",
        );

        const message = await prisma.messageLog.findUnique({
          where: { id: messageId },
          select: { status: true, lastError: true, nextAttemptAt: true },
        });
        expect(message).toEqual({
          status: MessageStatus.Failed,
          lastError: "invalid number",
          nextAttemptAt: null,
        });

        const appointment = await prisma.appointment.findUnique({
          where: { id: appointmentId },
          select: { messageDeliveryFailed: true },
        });
        expect(appointment?.messageDeliveryFailed).toBe(true);
      } finally {
        await prisma.$disconnect();
      }
    });
  });
});
