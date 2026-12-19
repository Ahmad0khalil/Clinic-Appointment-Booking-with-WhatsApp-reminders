import {
  AppointmentStatus,
  type PrismaClient,
} from "../generated/prisma/client";
import { prisma } from "./client";
import { createAuditRepository } from "./audit-repository";
import { createAuditService } from "../domain/audit/audit-service";
import type {
  DoctorAppointmentRecord,
  DoctorDeactivationRepository,
} from "../domain/doctors/deactivation";

export function createDoctorDeactivationRepository(
  client: PrismaClient,
): DoctorDeactivationRepository {
  return {
    async findFutureActiveAppointments(doctorId, now) {
      const appointments = await client.appointment.findMany({
        where: {
          doctorId,
          startsAt: { gte: now },
          status: {
            in: [AppointmentStatus.Booked, AppointmentStatus.Confirmed],
          },
        },
        select: {
          id: true,
          startsAt: true,
          status: true,
          needsRescheduling: true,
        },
        orderBy: { startsAt: "asc" },
      });
      return appointments as DoctorAppointmentRecord[];
    },
    async deactivateDoctor(doctorId) {
      await client.doctor.update({
        where: { id: doctorId },
        data: { active: false },
      });
    },
    async flagAppointments(appointmentIds) {
      await client.appointment.updateMany({
        where: {
          id: { in: [...appointmentIds] },
          status: {
            in: [AppointmentStatus.Booked, AppointmentStatus.Confirmed],
          },
        },
        data: { needsRescheduling: true },
      });
    },
    async appendAudit(staffUserId, doctorId, appointmentIds) {
      const audit = createAuditService(createAuditRepository(client));
      await audit.record({
        actor: { type: "staff", id: staffUserId },
        action: "doctor_deactivated",
        entityType: "doctor",
        entityId: doctorId,
        oldValues: { active: true },
        newValues: { active: false, affectedAppointmentIds: [...appointmentIds] },
      });
      for (const appointmentId of appointmentIds) {
        await audit.record({
          actor: { type: "staff", id: staffUserId },
          action: "needs_rescheduling_changed",
          entityType: "appointment",
          entityId: appointmentId,
          oldValues: { needsRescheduling: false },
          newValues: { needsRescheduling: true },
        });
      }
    },
  };
}

export const doctorDeactivationRepository =
  createDoctorDeactivationRepository(prisma);
