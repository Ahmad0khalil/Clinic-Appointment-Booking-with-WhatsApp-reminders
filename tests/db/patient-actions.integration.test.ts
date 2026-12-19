import "dotenv/config";

import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  AppointmentStatus,
  Language,
  MessageStatus,
  MessageType,
  PrismaClient,
} from "../../src/generated/prisma/client";
import { describe, expect, it } from "vitest";

import { createAppointmentLinkRepository } from "../../src/domain/appointment-links/appointment-link-repository";
import { createAppointmentLinkService } from "../../src/domain/appointment-links/appointment-link-service";
import { createPatientBookingRepository } from "../../src/db/patient-booking-repository";
import { createPatientBookingService } from "../../src/domain/appointments/booking/patient-booking-service";
import { createPatientActionRepository } from "../../src/db/patient-action-repository";
import { createPatientActionService } from "../../src/domain/appointments/patient-actions/patient-action-service";
import { withMigratedSchema } from "./postgres-harness";

describe("patient appointment actions", () => {
  it("cancels reminders and audits cancellation and confirmation transitions", async () => {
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
        const now = new Date("2026-12-20T03:00:00.000Z");
        const doctorId = randomUUID();
        const patientId = randomUUID();
        const cancellationAppointmentId = randomUUID();
        const confirmationAppointmentId = randomUUID();
        const cancellationStart = new Date("2026-12-20T06:00:00.000Z");
        const confirmationStart = new Date("2026-12-21T06:00:00.000Z");

        await client.query(
          `INSERT INTO clinic_settings (id, clinic_name, updated_at)
           VALUES (1, 'Example Clinic', NOW())`,
        );
        await client.query(
          `INSERT INTO doctors (id, display_name, updated_at)
           VALUES ($1, 'Doctor One', NOW())`,
          [doctorId],
        );
        await client.query(
          `INSERT INTO working_hours
             (id, doctor_id, weekday, start_time, end_time)
           VALUES ($1, $2, 0, '09:00:00', '10:00:00')`,
          [randomUUID(), doctorId],
        );
        await client.query(
          `INSERT INTO patients
             (id, full_name, phone_e164, preferred_language, consent_at,
              consent_source, updated_at)
             VALUES ($1, 'Patient One', '+963944123456', 'en', NOW(), 'web', NOW())`,
          [patientId],
        );
        await prisma.appointment.createMany({
          data: [
            {
              id: cancellationAppointmentId,
              patientId,
              doctorId,
              startsAt: cancellationStart,
              endsAt: new Date(cancellationStart.getTime() + 20 * 60_000),
              slotLengthMinutes: 20,
              status: AppointmentStatus.Booked,
              needsRescheduling: true,
            },
            {
              id: confirmationAppointmentId,
              patientId,
              doctorId,
              startsAt: confirmationStart,
              endsAt: new Date(confirmationStart.getTime() + 20 * 60_000),
              slotLengthMinutes: 20,
              status: AppointmentStatus.Booked,
            },
          ],
        });
        await prisma.messageLog.create({
          data: {
            id: randomUUID(),
            appointmentId: cancellationAppointmentId,
            messageType: MessageType.Reminder,
            appointmentStartAt: cancellationStart,
            language: Language.English,
            renderedText: "Reminder",
            status: MessageStatus.Queued,
          },
        });

        const linkService = createAppointmentLinkService(
          createAppointmentLinkRepository(prisma),
          () => now,
        );
        const cancellationTokens =
          await linkService.issueTokens(cancellationAppointmentId);
        const confirmationTokens =
          await linkService.issueTokens(confirmationAppointmentId);
        const service = createPatientActionService(
          createPatientActionRepository(prisma),
          linkService,
          "https://clinic.example",
          () => now,
        );
        const bookingService = createPatientBookingService(
          createPatientBookingRepository(prisma),
          "https://clinic.example",
          () => now,
        );
        const slotsBeforeCancellation =
          await bookingService.getAvailableSlots({
            doctorId,
            clinicDate: "2026-12-20",
            now,
          });
        expect(
          slotsBeforeCancellation.map((slot) => slot.startsAt.toISOString()),
        ).not.toContain(cancellationStart.toISOString());

        await expect(
          service.performLinkAction(cancellationTokens.cancelToken),
        ).resolves.toMatchObject({ kind: "changed", status: "Cancelled" });
        await expect(
          service.performLinkAction(confirmationTokens.confirmToken),
        ).resolves.toMatchObject({ kind: "changed", status: "Confirmed" });
        const slotsAfterCancellation =
          await bookingService.getAvailableSlots({
            doctorId,
            clinicDate: "2026-12-20",
            now,
          });
        expect(
          slotsAfterCancellation.some(
            (slot) => slot.startsAt.getTime() === cancellationStart.getTime(),
          ),
        ).toBe(true);

        const appointmentRows = await client.query(
          `SELECT id, status, needs_rescheduling
             FROM appointments
            WHERE id IN ($1, $2)
            ORDER BY id`,
          [cancellationAppointmentId, confirmationAppointmentId],
        );
        expect(appointmentRows.rows).toContainEqual(
          expect.objectContaining({
            id: cancellationAppointmentId,
            status: "Cancelled",
            needs_rescheduling: false,
          }),
        );
        expect(appointmentRows.rows).toContainEqual(
          expect.objectContaining({
            id: confirmationAppointmentId,
            status: "Confirmed",
          }),
        );

        const messageRows = await client.query(
          `SELECT message_type, status, rendered_text
             FROM message_log
            WHERE appointment_id = $1`,
          [cancellationAppointmentId],
        );
        expect(messageRows.rows).toContainEqual(
          expect.objectContaining({
            message_type: "Reminder",
            status: "Cancelled",
          }),
        );
        expect(messageRows.rows).toContainEqual(
          expect.objectContaining({
            message_type: "Cancellation",
            status: "Queued",
          }),
        );

        const auditRows = await client.query(
          `SELECT actor_type, actor_id, old_values, new_values
             FROM audit_log
            WHERE entity_type = 'appointment'
              AND entity_id IN ($1, $2)`,
          [cancellationAppointmentId, confirmationAppointmentId],
        );
        expect(auditRows.rows).toHaveLength(2);
        expect(auditRows.rows.every(
          (row) => row.actor_type === "patient-link" && row.actor_id === null,
        )).toBe(true);
      } finally {
        await prisma.$disconnect();
      }
    });
  });
});
