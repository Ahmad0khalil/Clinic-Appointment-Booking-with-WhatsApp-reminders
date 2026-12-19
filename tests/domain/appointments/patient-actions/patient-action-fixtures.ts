import {
  AppointmentStatus,
  Language,
  MessageStatus,
  MessageType,
  type AppointmentStatus as AppointmentStatusType,
} from "../../../../src/generated/prisma/client";
import {
  createAppointmentLinkService,
  type AppointmentLinkRepository,
  type AppointmentLinkTokenRecord,
  type AppointmentLinkTokenToPersist,
} from "../../../../src/domain/appointment-links/appointment-link-service";
import { createPatientActionService } from "../../../../src/domain/appointments/patient-actions/patient-action-service";
import type {
  PatientActionAppointment,
  PatientActionRepository,
  PatientActionTransaction,
} from "../../../../src/domain/appointments/patient-actions/patient-action-types";
import type { PatientMessagingConsent } from "../../../../src/domain/consent/types";

const appointmentStart = new Date("2026-12-20T06:00:00.000Z");
const appointmentEnd = new Date("2026-12-20T06:20:00.000Z");

export function createPatientActionFixture(options: {
  now?: Date;
  status?: AppointmentStatusType;
  needsRescheduling?: boolean;
  consent?: PatientMessagingConsent;
} = {}) {
  const appointment: PatientActionAppointment = {
    id: "appointment-1",
    patientId: "patient-1",
    doctorId: "doctor-1",
    startsAt: appointmentStart,
    endsAt: appointmentEnd,
    status: options.status ?? AppointmentStatus.Booked,
    needsRescheduling: options.needsRescheduling ?? false,
    patientName: "Patient One",
    patientLanguage: Language.English,
    doctorName: "Doctor One",
  };
  const settings = {
    cancellationWindowMinutes: 180,
    timeZone: "Asia/Damascus",
    clinicName: "Example Clinic",
  };
  let now = options.now ?? new Date("2026-12-20T03:00:00.000Z");
  let consent = options.consent ?? {
    consentAt: null,
    consentSource: null,
    consentRecordedById: null,
    optedOutAt: null,
  };
  const linkRecords: AppointmentLinkTokenRecord[] = [];
  const cancelledReminderAppointmentIds: string[] = [];
  const statusChanges: Array<{
    appointmentId: string;
    previousStatus: AppointmentStatusType;
    status: AppointmentStatusType;
    previousNeedsRescheduling: boolean;
    needsRescheduling: boolean;
  }> = [];
  const cancellationMessages: Array<{
    appointmentId: string;
    patientId: string;
    messageType: MessageType;
    appointmentStartAt: Date;
    language: Language;
    variables: Record<string, string>;
  }> = [];

  const linkRepository: AppointmentLinkRepository = {
    async createTokens(tokens) {
      linkRecords.push(...tokens.map(toLinkRecord));
    },
    async replaceTokens(appointmentId, revokedAt, tokens) {
      for (let index = 0; index < linkRecords.length; index += 1) {
        if (
          linkRecords[index]?.appointmentId === appointmentId &&
          linkRecords[index]?.revokedAt === null
        ) {
          linkRecords[index] = { ...linkRecords[index]!, revokedAt };
        }
      }
      linkRecords.push(...tokens.map(toLinkRecord));
    },
    async findTokenByHash(tokenHash) {
      const record = linkRecords.find(
        (candidate) => candidate.tokenHash === tokenHash,
      );
      return record
        ? {
            ...record,
            appointment: {
              status: appointment.status,
              startsAt: appointment.startsAt,
              endsAt: appointment.endsAt,
            },
          }
        : null;
    },
  };
  const appointmentLinkService = createAppointmentLinkService(
    linkRepository,
    () => now,
  );
  const transaction: PatientActionTransaction = {
    linkRepository,
    async getSettings() {
      return settings;
    },
    async getMessagingConsent() {
      return consent;
    },
    async lockAppointment(_id, status) {
      return appointment.status === status;
    },
    async getAppointment() {
      return { ...appointment };
    },
    async updateStatus(
      _id,
      previousStatus,
      status,
      needsRescheduling,
    ) {
      if (appointment.status !== previousStatus) {
        return false;
      }
      appointment.status = status;
      appointment.needsRescheduling = needsRescheduling;
      return true;
    },
    async cancelPendingReminders(appointmentId) {
      cancelledReminderAppointmentIds.push(appointmentId);
    },
    async recordStatusChanged(change) {
      statusChanges.push(change);
    },
    async enqueueCancellationMessage(input) {
      cancellationMessages.push(input);
      return {
        status: "enqueued",
        idempotencyKey: "test-key",
        message: {
          ...input,
          id: "message-1",
          renderedText: "Cancellation",
          status: MessageStatus.Queued,
          attemptCount: 0,
          nextAttemptAt: null,
          providerReference: null,
          lastError: null,
          createdAt: now,
        },
      };
    },
  };
  const repository: PatientActionRepository = {
    async transaction(work) {
      return work(transaction);
    },
  };
  const service = createPatientActionService(
    repository,
    appointmentLinkService,
    "https://clinic.example",
    () => now,
  );

  function toLinkRecord(
    record: AppointmentLinkTokenToPersist,
  ): AppointmentLinkTokenRecord {
    return {
      ...record,
      revokedAt: null,
      appointment: {
        status: appointment.status,
        startsAt: appointment.startsAt,
        endsAt: appointment.endsAt,
      },
    };
  }

  return {
    appointment,
    service,
    async issueTokens() {
      return appointmentLinkService.issueTokens(appointment.id);
    },
    cancelledReminderAppointmentIds,
    statusChanges,
    cancellationMessages,
    setNow(value: Date) {
      now = value;
    },
  };
}
