import "dotenv/config";

import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  AppointmentStatus,
  Language,
  MessageStatus,
  MessageType,
  PrismaClient,
  StaffRole,
} from "../../src/generated/prisma/client";
import { describe, expect, it } from "vitest";

import { createStaffActionRepository } from "../../src/db/staff-action-repository";
import { createStaffActionService } from "../../src/domain/appointments/staff-actions/staff-action-service";
import { withMigratedSchema } from "./postgres-harness";

describe("staff appointment actions", () => {
  it("persists cancellation, clears the rescheduling flag, and audits staff", async () => {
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
        const staffId = randomUUID();
        const patientId = randomUUID();
        const appointmentId = randomUUID();
        const startsAt = new Date("2026-12-20T06:00:00.000Z");

        await client.query(
          `INSERT INTO clinic_settings (id, clinic_name, updated_at)
           VALUES (1, 'Example Clinic', NOW())`,
        );
        await prisma.doctor.create({
          data: { id: doctorId, displayName: "Doctor One" },
        });
        await prisma.staffUser.create({
          data: {
            id: staffId,
            email: "reception@example.test",
            passwordHash: "test-hash",
            role: StaffRole.Receptionist,
          },
        });
        await prisma.patient.create({
          data: {
            id: patientId,
            fullName: "Patient One",
            phoneE164: "+963944123456",
            preferredLanguage: Language.English,
            consentAt: new Date("2026-12-18T10:00:00.000Z"),
            consentSource: "Web",
            consentRecordedById: null,
          },
        });
        await prisma.appointment.create({
          data: {
            id: appointmentId,
            patientId,
            doctorId,
            startsAt,
            endsAt: new Date(startsAt.getTime() + 20 * 60_000),
            slotLengthMinutes: 20,
            status: AppointmentStatus.Confirmed,
            needsRescheduling: true,
          },
        });
        await prisma.messageLog.create({
          data: {
            id: randomUUID(),
            appointmentId,
            messageType: MessageType.Reminder,
            appointmentStartAt: startsAt,
            language: Language.English,
            renderedText: "Reminder",
            status: MessageStatus.Queued,
          },
        });

        const service = createStaffActionService(
          createStaffActionRepository(prisma),
          "https://clinic.example",
          () => new Date("2026-12-20T02:00:00.000Z"),
        );
        await expect(
          service.cancel(appointmentId, {
            id: staffId,
            role: StaffRole.Receptionist,
            doctorId: null,
            active: true,
          }),
        ).resolves.toMatchObject({
          kind: "cancelled",
          status: AppointmentStatus.Cancelled,
        });

        const appointment = await prisma.appointment.findUnique({
          where: { id: appointmentId },
          select: { status: true, needsRescheduling: true },
        });
        expect(appointment).toEqual({
          status: AppointmentStatus.Cancelled,
          needsRescheduling: false,
        });

        const reminders = await prisma.messageLog.findMany({
          where: { appointmentId, messageType: MessageType.Reminder },
          select: { status: true },
        });
        expect(reminders).toEqual([{ status: MessageStatus.Cancelled }]);

        const auditRows = await client.query(
          `SELECT actor_type, actor_id, action, old_values, new_values
             FROM audit_log
            WHERE entity_type = 'appointment' AND entity_id = $1`,
          [appointmentId],
        );
        expect(auditRows.rows).toHaveLength(1);
        expect(auditRows.rows[0]).toMatchObject({
          actor_type: "staff",
          actor_id: staffId,
          action: "status_changed",
        });
      } finally {
        await prisma.$disconnect();
      }
    });
  });
});
