import {
  AppointmentStatus,
  MessageStatus,
  MessageType,
  type Prisma,
  type PrismaClient,
} from "../generated/prisma/client";
import { createPatientConsentRepository } from "../domain/patients/patient-consent-repository";
import { createMessageEnqueueService } from "../domain/messaging/message-enqueue-service";
import { createMessageLogRepository } from "./message-log-repository";
import { createAuditRepository } from "./audit-repository";
import { createAuditService } from "../domain/audit/audit-service";
import { prisma } from "./client";
import type {
  StaffActionRepository,
  StaffActionTransaction,
} from "../domain/appointments/staff-actions/staff-action-types";
import { StaffRescheduleConflictError } from "../domain/appointments/staff-actions/staff-action-service";
import { generateSlotGrid } from "../domain/availability/slot-generation";
import { getClinicDateKey } from "../domain/time/clinic-time";
import { createAppointmentLinkRepository } from "../domain/appointment-links/appointment-link-repository";
import { createAppointmentLinkService } from "../domain/appointment-links/appointment-link-service";

type StaffActionTransactionClient = Pick<
  Prisma.TransactionClient,
  | "appointment"
  | "auditLog"
  | "clinicSettings"
  | "doctor"
  | "messageLog"
  | "patient"
  | "workingHour"
  | "timeOff"
  | "closedDay"
  | "appointmentLinkToken"
>;

function createTransaction(
  client: StaffActionTransactionClient,
): StaffActionTransaction {
  const consentRepository = createPatientConsentRepository(client);
  const messageEnqueueService = createMessageEnqueueService(
    createMessageLogRepository(client),
    consentRepository,
  );
  const auditService = createAuditService(createAuditRepository(client));
  const linkService = createAppointmentLinkService(
    createAppointmentLinkRepository(client),
  );

  return {
    async getSettings() {
      const settings = await client.clinicSettings.findUnique({
        where: { id: 1 },
        select: {
          cancellationWindowMinutes: true,
          patientMaximumDaysAhead: true,
          reminderLeadTimeMinutes: true,
          timeZone: true,
          clinicName: true,
        },
      });
      if (!settings) {
        throw new Error("Clinic settings are not configured.");
      }
      return settings;
    },
    async getAppointment(appointmentId) {
      const appointment = await client.appointment.findUnique({
        where: { id: appointmentId },
        select: {
          id: true,
          patientId: true,
          doctorId: true,
          startsAt: true,
          endsAt: true,
          status: true,
          needsRescheduling: true,
          patient: {
            select: { fullName: true, preferredLanguage: true },
          },
          doctor: { select: { displayName: true } },
        },
      });
      if (!appointment) {
        return null;
      }
      return {
        id: appointment.id,
        patientId: appointment.patientId,
        doctorId: appointment.doctorId,
        startsAt: appointment.startsAt,
        endsAt: appointment.endsAt,
        status: appointment.status,
        needsRescheduling: appointment.needsRescheduling,
        patientName: appointment.patient.fullName,
        patientLanguage: appointment.patient.preferredLanguage,
        doctorName: appointment.doctor.displayName,
      };
    },
    async getRescheduleAvailability(doctorId, clinicDate) {
      const settings = await client.clinicSettings.findUnique({
        where: { id: 1 },
      });
      const doctor = await client.doctor.findUnique({
        where: { id: doctorId },
        select: {
          id: true,
          displayName: true,
          active: true,
          slotLengthMinutes: true,
        },
      });
      if (!settings || !doctor) {
        return null;
      }
      const date = new Date(`${clinicDate}T00:00:00.000Z`);
      const weekday = date.getUTCDay();
      const hours = await client.workingHour.findMany({
        where: { doctorId, weekday },
        select: { weekday: true, startTime: true, endTime: true },
      });
      const workingHours = hours.map((range) => ({
        weekday: range.weekday,
        startMinute:
          range.startTime.getUTCHours() * 60 +
          range.startTime.getUTCMinutes(),
        endMinute:
          range.endTime.getUTCHours() * 60 +
          range.endTime.getUTCMinutes(),
      }));
      const grid = generateSlotGrid({
        clinicDate,
        timeZone: settings.timeZone,
        workingHours,
        slotLengthMinutes: doctor.slotLengthMinutes,
      });
      const startsAt =
        grid[0]?.startsAt ?? new Date(`${clinicDate}T00:00:00.000Z`);
      const endsAt =
        grid[grid.length - 1]?.endsAt ??
        new Date(`${clinicDate}T23:59:59.999Z`);
      const [timeOff, appointments, closedDay] = await Promise.all([
        client.timeOff.findMany({
          where: { doctorId, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
          select: { startsAt: true, endsAt: true },
        }),
        client.appointment.findMany({
          where: {
            doctorId,
            status: { in: [AppointmentStatus.Booked, AppointmentStatus.Confirmed] },
            startsAt: { lt: endsAt },
            endsAt: { gt: startsAt },
          },
          select: {
            startsAt: true,
            endsAt: true,
            status: true,
            needsRescheduling: true,
          },
        }),
        client.closedDay.findUnique({
          where: { date },
          select: { date: true },
        }),
      ]);
      return {
        settings: {
          timeZone: settings.timeZone,
          defaultCountry: settings.defaultCountry as "SY",
          defaultSlotLengthMinutes: settings.defaultSlotLengthMinutes,
          cancellationWindowMinutes: settings.cancellationWindowMinutes,
          reminderLeadTimeMinutes: settings.reminderLeadTimeMinutes,
          patientMinimumAdvanceMinutes:
            settings.patientMinimumAdvanceMinutes,
          patientMaximumDaysAhead: settings.patientMaximumDaysAhead,
          clinicName: settings.clinicName,
        },
        doctor,
        workingHours,
        timeOff,
        appointments,
        closedDayKeys: closedDay ? [clinicDate] : [],
      };
    },
    getMessagingConsent: (patientId) =>
      consentRepository.getMessagingConsent(patientId),
    async rescheduleAppointment(
      appointmentId,
      previousStatus,
      startsAt,
      endsAt,
    ) {
      const result = await client.appointment.updateMany({
        where: {
          id: appointmentId,
          status: {
            in: [AppointmentStatus.Booked, AppointmentStatus.Confirmed],
          },
        },
        data: {
          startsAt,
          endsAt,
          status: previousStatus === AppointmentStatus.Confirmed
            ? AppointmentStatus.Booked
            : AppointmentStatus.Booked,
          needsRescheduling: false,
        },
      });
      return result.count === 1;
    },
    rotateLinkTokens: (appointmentId) =>
      linkService.rotateTokens(appointmentId),
    async recordReschedule(
      staff,
      appointmentId,
      previousStatus,
      status,
      previousStartsAt,
      startsAt,
    ) {
      await auditService.record({
        actor: { type: "staff", id: staff.id },
        action: "rescheduled",
        entityType: "appointment",
        entityId: appointmentId,
        oldValues: {
          status: previousStatus,
          startsAt: previousStartsAt.toISOString(),
        },
        newValues: {
          status,
          startsAt: startsAt.toISOString(),
          needsRescheduling: false,
        },
      });
    },
    enqueueRescheduleMessage: (input) =>
      messageEnqueueService.enqueue(input),
    enqueueEligibleReminder: (input) =>
      messageEnqueueService.enqueue(input),
    async updateStatus(
      appointmentId,
      previousStatus,
      status,
      needsRescheduling,
    ) {
      const result = await client.appointment.updateMany({
        where: { id: appointmentId, status: previousStatus },
        data: { status, needsRescheduling },
      });
      return result.count === 1;
    },
    async cancelPendingReminders(appointmentId) {
      await client.messageLog.updateMany({
        where: {
          appointmentId,
          messageType: MessageType.Reminder,
          status: MessageStatus.Queued,
        },
        data: { status: MessageStatus.Cancelled, nextAttemptAt: null },
      });
    },
    async recordStatusChanged(staff, change) {
      await auditService.record({
        actor: { type: "staff", id: staff.id },
        action: "status_changed",
        entityType: "appointment",
        entityId: change.appointmentId,
        oldValues: {
          status: change.previousStatus,
          needsRescheduling: change.previousNeedsRescheduling,
        },
        newValues: {
          status: change.status,
          needsRescheduling: change.needsRescheduling,
        },
      });
    },
    enqueueCancellationMessage: (input) =>
      messageEnqueueService.enqueue(input),
  };
}

export function createStaffActionRepository(
  client: Pick<PrismaClient, "$transaction">,
): StaffActionRepository {
  return {
    async transaction(work) {
      try {
        return await client.$transaction(async (transaction) =>
          work(createTransaction(transaction)),
        );
      } catch (error) {
        const pending: unknown[] = [error];
        while (pending.length > 0) {
          const current = pending.pop();
          if (typeof current !== "object" || current === null) continue;
          const candidate = current as {
            code?: unknown;
            message?: unknown;
            meta?: unknown;
            cause?: unknown;
          };
          if (
            candidate.code === "23P01" ||
            (typeof candidate.message === "string" &&
              candidate.message.includes("appointments_active_doctor_time_excl"))
          ) {
            throw new StaffRescheduleConflictError();
          }
          pending.push(candidate.cause);
          pending.push(candidate.meta);
        }
        throw error;
      }
    },
  };
}

export const staffActionRepository = createStaffActionRepository(prisma);
