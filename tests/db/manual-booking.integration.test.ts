import "dotenv/config";

import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Language } from "../../src/generated/prisma/client";
import { describe, expect, it } from "vitest";

import { createPatientBookingRepository } from "../../src/db/patient-booking-repository";
import { createPatientBookingService } from "../../src/domain/appointments/booking/patient-booking-service";
import { withMigratedSchema } from "./postgres-harness";

describe("manual staff bookings", () => {
  it("persists the staff creator, phone consent, audit actor, and confirmation", async () => {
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
        const staffUserId = randomUUID();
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
          `INSERT INTO staff_users
             (id, email, password_hash, role, updated_at)
           VALUES ($1, 'reception@example.com', 'test-hash', 'Receptionist', NOW())`,
          [staffUserId],
        );
        await client.query(
          `INSERT INTO working_hours
             (id, doctor_id, weekday, start_time, end_time)
           VALUES ($1, $2, 5, '14:00:00', '15:00:00')`,
          [randomUUID(), doctorId],
        );

        const service = createPatientBookingService(
          createPatientBookingRepository(prisma),
          "https://clinic.example",
          () => new Date("2026-12-18T10:00:00.000Z"),
        );
        const result = await service.bookForStaff(
          {
            doctorId,
            startsAt: new Date("2026-12-18T11:00:00.000Z"),
            fullName: "Patient",
            phoneNumber: "0944123456",
            language: Language.English,
            patientAgreedByPhone: true,
          },
          staffUserId,
        );

        const patientResult = await client.query(
          `SELECT consent_source, consent_recorded_by_id
             FROM patients
            WHERE phone_e164 = '+963944123456'`,
        );
        expect(patientResult.rows[0]).toMatchObject({
          consent_source: "staff",
          consent_recorded_by_id: staffUserId,
        });

        const appointmentResult = await client.query(
          `SELECT created_by_staff_id FROM appointments WHERE id = $1`,
          [result.appointment.id],
        );
        expect(appointmentResult.rows[0]?.created_by_staff_id).toBe(staffUserId);

        const auditResult = await client.query(
          `SELECT actor_type, actor_id, action
             FROM audit_log
            WHERE entity_type = 'appointment' AND entity_id = $1`,
          [result.appointment.id],
        );
        expect(auditResult.rows[0]).toMatchObject({
          actor_type: "staff",
          actor_id: staffUserId,
          action: "created",
        });

        const messageResult = await client.query(
          `SELECT status, rendered_text
             FROM message_log
            WHERE appointment_id = $1
              AND message_type = 'BookingConfirmation'`,
          [result.appointment.id],
        );
        expect(messageResult.rows[0]?.status).toBe("Queued");
        expect(messageResult.rows[0]?.rendered_text).toContain(
          result.cancelLink,
        );
      } finally {
        await prisma.$disconnect();
      }
    });
  });
});
