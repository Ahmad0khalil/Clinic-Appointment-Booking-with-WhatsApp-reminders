import {
  MessageStatus,
  MessageType,
  type Prisma,
  type PrismaClient,
} from "../generated/prisma/client";
import { createAppointmentLinkRepository } from "../domain/appointment-links/appointment-link-repository";
import { createAuditRepository } from "./audit-repository";
import { createAuditService } from "../domain/audit/audit-service";
import { createPatientConsentRepository } from "../domain/patients/patient-consent-repository";
import { createMessageEnqueueService } from "../domain/messaging/message-enqueue-service";
import { createMessageLogRepository } from "./message-log-repository";
import { prisma } from "./client";
import type {
  PatientActionRepository,
  PatientActionTransaction,
} from "../domain/appointments/patient-actions/patient-action-types";

type PatientActionTransactionClient = Pick<
  Prisma.TransactionClient,
  | "appointment"
  | "appointmentLinkToken"
  | "auditLog"
  | "clinicSettings"
  | "doctor"
  | "messageLog"
  | "patient"
>;

function createTransaction(
  client: PatientActionTransactionClient,
): PatientActionTransaction {
  const consentRepository = createPatientConsentRepository(client);
  const messageEnqueueService = createMessageEnqueueService(
    createMessageLogRepository(client),
    consentRepository,
  );
  const auditService = createAuditService(createAuditRepository(client));

  return {
    linkRepository: createAppointmentLinkRepository(client),
    async getSettings() {
      const settings = await client.clinicSettings.findUnique({
        where: { id: 1 },
        select: {
          cancellationWindowMinutes: true,
          timeZone: true,
          clinicName: true,
        },
      });
      if (!settings) {
        throw new Error("Clinic settings are not configured.");
      }
      return settings;
    },
    getMessagingConsent: (patientId) =>
      consentRepository.getMessagingConsent(patientId),
    async lockAppointment(appointmentId, status) {
      const result = await client.appointment.updateMany({
        where: { id: appointmentId, status },
        data: { status },
      });
      return result.count === 1;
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
          doctor: {
            select: { displayName: true },
          },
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
    async updateStatus(
      appointmentId,
      previousStatus,
      status,
      needsRescheduling,
      tokenHash,
      tokenAction,
    ) {
      const result = await client.appointment.updateMany({
        where: {
          id: appointmentId,
          status: previousStatus,
          linkTokens: {
            some: {
              tokenHash,
              action: tokenAction,
              revokedAt: null,
            },
          },
        },
        data: {
          status,
          needsRescheduling,
        },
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
    async recordStatusChanged(change) {
      await auditService.record({
        actor: { type: "patient-link" },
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

export function createPatientActionRepository(
  client: Pick<PrismaClient, "$transaction">,
): PatientActionRepository {
  return {
    async transaction(work) {
      return client.$transaction(async (transaction) =>
        work(createTransaction(transaction)),
      );
    },
  };
}

export const patientActionRepository = createPatientActionRepository(prisma);
