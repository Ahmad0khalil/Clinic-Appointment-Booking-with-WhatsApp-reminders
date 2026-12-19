import "dotenv/config";

import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  AppointmentStatus,
  Language,
  PrismaClient,
  StaffRole,
} from "../../src/generated/prisma/client";
import { describe, expect, it } from "vitest";

import { createStaffActionRepository } from "../../src/db/staff-action-repository";
import {
  createStaffActionService,
  StaffRescheduleConflictError,
} from "../../src/domain/appointments/staff-actions/staff-action-service";
import { withMigratedSchema } from "./postgres-harness";

describe("staff reschedule conflict rollback", () => {
  it("rejects a taken slot without changing the original appointment", async () => {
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
        const originalId = randomUUID();
        const takenId = randomUUID();
        const originalStart = new Date("2026-12-20T06:00:00.000Z");
        const takenStart = new Date("2026-12-20T06:20:00.000Z");

        await client.query(
          `INSERT INTO clinic_settings (id, clinic_name, updated_at)
           VALUES (1, 'Example Clinic', NOW())`,
        );
        await prisma.doctor.create({
          data: { id: doctorId, displayName: "Doctor One" },
        });
        await prisma.workingHour.create({
          data: {
            id: randomUUID(),
            doctorId,
            weekday: 0,
            startTime: new Date("1970-01-01T09:00:00.000Z"),
            endTime: new Date("1970-01-01T10:00:00.000Z"),
          },
        });
        await prisma.patient.create({
          data: {
            id: patientId,
            fullName: "Patient",
            phoneE164: "+963944123456",
            preferredLanguage: Language.Arabic,
          },
        });
        await prisma.appointment.createMany({
          data: [
            {
              id: originalId,
              patientId,
              doctorId,
              startsAt: originalStart,
              endsAt: new Date(originalStart.getTime() + 20 * 60_000),
              slotLengthMinutes: 20,
              status: AppointmentStatus.Booked,
            },
            {
              id: takenId,
              patientId,
              doctorId,
              startsAt: takenStart,
              endsAt: new Date(takenStart.getTime() + 20 * 60_000),
              slotLengthMinutes: 20,
              status: AppointmentStatus.Confirmed,
            },
          ],
        });

        const service = createStaffActionService(
          createStaffActionRepository(prisma),
          "https://clinic.example",
          () => new Date("2026-12-18T10:00:00.000Z"),
        );
        await expect(
          service.reschedule(
            originalId,
            takenStart,
            {
              id: randomUUID(),
              role: StaffRole.Admin,
              doctorId: null,
              active: true,
            },
          ),
        ).rejects.toBeInstanceOf(StaffRescheduleConflictError);

        const original = await prisma.appointment.findUnique({
          where: { id: originalId },
          select: { startsAt: true, status: true },
        });
        expect(original).toEqual({
          startsAt: originalStart,
          status: AppointmentStatus.Booked,
        });
      } finally {
        await prisma.$disconnect();
      }
    });
  });
});
