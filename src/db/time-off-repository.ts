import {
  AppointmentStatus,
  type PrismaClient,
} from "../generated/prisma/client";
import { prisma } from "./client";
import { createAuditRepository } from "./audit-repository";
import { createAuditService } from "../domain/audit/audit-service";
import type {
  AffectedAppointment,
  TimeInterval,
  TimeOffRepository,
} from "../domain/time-off/time-off";

export function createTimeOffRepository(
  client: PrismaClient,
): TimeOffRepository {
  return {
    async findAffectedAppointments(doctorId, interval) {
      const appointments = await client.appointment.findMany({
        where: {
          doctorId,
          status: {
            in: [AppointmentStatus.Booked, AppointmentStatus.Confirmed],
          },
          startsAt: { lt: interval.endsAt },
          endsAt: { gt: interval.startsAt },
        },
        select: {
          id: true,
          startsAt: true,
          endsAt: true,
          status: true,
        },
      });
      return appointments as AffectedAppointment[];
    },
    async createTimeOff(doctorId, interval) {
      await client.timeOff.create({
        data: {
          doctorId,
          startsAt: interval.startsAt,
          endsAt: interval.endsAt,
        },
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
    async appendAudit(
      staffUserId,
      doctorId,
      interval,
      affectedAppointmentIds,
    ) {
      const audit = createAuditService(createAuditRepository(client));
      await audit.record({
        actor: { type: "staff", id: staffUserId },
        action: "time_off_changed",
        entityType: "time_off",
        newValues: {
          doctorId,
          startsAt: interval.startsAt.toISOString(),
          endsAt: interval.endsAt.toISOString(),
          affectedAppointmentIds: [...affectedAppointmentIds],
        },
      });
      for (const appointmentId of affectedAppointmentIds) {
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

export const timeOffRepository = createTimeOffRepository(prisma);
