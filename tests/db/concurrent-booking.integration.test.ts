import "dotenv/config";

import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { describe, expect, it } from "vitest";

import { createPatientBookingRepository } from "../../src/db/patient-booking-repository";
import {
  AppointmentSlotUnavailableError,
  PatientAppointmentLimitError,
  createPatientBookingService,
} from "../../src/domain/appointments/booking/patient-booking-service";
import { withMigratedSchema } from "./postgres-harness";

describe("concurrent patient bookings", () => {
  it("allows exactly one booking for a slot and returns a conflict to the other request", async () => {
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

        const service = createPatientBookingService(
          createPatientBookingRepository(prisma),
          "https://clinic.example",
          () => new Date("2026-12-18T10:00:00.000Z"),
        );
        const input = {
          doctorId,
          startsAt: new Date("2026-12-20T06:00:00.000Z"),
          fullName: "Patient",
        };
        const results = await Promise.allSettled([
          service.book({ ...input, phoneNumber: "0944123456" }),
          service.book({ ...input, phoneNumber: "0944123457" }),
        ]);
        const succeeded = results.filter(
          (result) => result.status === "fulfilled",
        );
        const failed = results.filter(
          (result): result is PromiseRejectedResult =>
            result.status === "rejected",
        );

        expect(succeeded).toHaveLength(1);
        expect(failed).toHaveLength(1);
        expect(failed[0]?.reason).toBeInstanceOf(
          AppointmentSlotUnavailableError,
        );

        const appointments = await client.query(
          `SELECT status FROM appointments WHERE doctor_id = $1`,
          [doctorId],
        );
        expect(appointments.rows).toHaveLength(1);
        expect(appointments.rows[0]?.status).toBe("Booked");

        const winnerIndex = results.findIndex(
          (result) => result.status === "fulfilled",
        );
        const winningPhone =
          winnerIndex === 0 ? "0944123456" : "0944123457";
        const patientResult = await client.query(
          `SELECT id FROM patients WHERE phone_e164 = $1`,
          [winningPhone === "0944123456" ? "+963944123456" : "+963944123457"],
        );
        const patientId: string | undefined = patientResult.rows[0]?.id;
        if (!patientId) {
          throw new Error("The successful booking did not create its patient.");
        }
        const secondDoctorId = randomUUID();
        await client.query(
          `INSERT INTO doctors (id, display_name, updated_at)
           VALUES ($1, 'Doctor Two', NOW())`,
          [secondDoctorId],
        );
        await client.query(
          `INSERT INTO working_hours
             (id, doctor_id, weekday, start_time, end_time)
           VALUES ($1, $2, 0, '09:00:00', '10:00:00')`,
          [randomUUID(), secondDoctorId],
        );
        await client.query(
          `INSERT INTO appointments
             (id, patient_id, doctor_id, starts_at, ends_at, slot_length_minutes, status, updated_at)
           VALUES
             ($1, $2, $3, '2026-12-22T06:00:00Z', '2026-12-22T06:20:00Z', 20, 'Confirmed', NOW()),
             ($4, $2, $3, '2026-12-23T06:00:00Z', '2026-12-23T06:20:00Z', 20, 'Cancelled', NOW()),
             ($5, $2, $3, '2026-12-17T06:00:00Z', '2026-12-17T06:20:00Z', 20, 'Confirmed', NOW())`,
          [randomUUID(), patientId, secondDoctorId, randomUUID(), randomUUID()],
        );

        await expect(
          service.book({
            ...input,
            startsAt: new Date("2026-12-20T06:20:00.000Z"),
            phoneNumber: winningPhone,
          }),
        ).resolves.toMatchObject({ appointment: { status: "Booked" } });

        const consentedBooking = await service.book({
          ...input,
          startsAt: new Date("2026-12-20T06:40:00.000Z"),
          phoneNumber: "0944123458",
          whatsappConsent: true,
        });
        const messageRows = await client.query(
          `SELECT status, rendered_text
             FROM message_log
            WHERE appointment_id = $1
              AND message_type = 'BookingConfirmation'`,
          [consentedBooking.appointment.id],
        );
        expect(messageRows.rows).toHaveLength(1);
        expect(messageRows.rows[0]?.status).toBe("Queued");
        expect(messageRows.rows[0]?.rendered_text).toContain(
          consentedBooking.cancelLink,
        );
        const consentRows = await client.query(
          `SELECT consent_source
             FROM patients
            WHERE phone_e164 = '+963944123458'`,
        );
        expect(consentRows.rows[0]?.consent_source).toBe("web");

        await expect(
          service.book({
            ...input,
            doctorId: secondDoctorId,
            startsAt: new Date("2026-12-20T06:00:00.000Z"),
            phoneNumber: winningPhone,
          }),
        ).rejects.toBeInstanceOf(PatientAppointmentLimitError);
      } finally {
        await prisma.$disconnect();
      }
    });
  });
});
