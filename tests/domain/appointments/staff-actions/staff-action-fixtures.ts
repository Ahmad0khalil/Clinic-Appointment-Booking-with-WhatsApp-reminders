import {
  AppointmentStatus,
  Language,
  MessageStatus,
  MessageType,
  StaffRole,
  type AppointmentStatus as AppointmentStatusType,
  type StaffRole as StaffRoleType,
} from "../../../../src/generated/prisma/client";
import { createStaffActionService } from "../../../../src/domain/appointments/staff-actions/staff-action-service";
import type {
  StaffActionRepository,
  StaffActionTransaction,
  StaffActionUser,
  StaffAppointmentRecord,
} from "../../../../src/domain/appointments/staff-actions/staff-action-types";
import type { PatientMessagingConsent } from "../../../../src/domain/consent/types";
import { isEligibleForWhatsApp } from "../../../../src/domain/consent/consent-service";

export function createStaffActionFixture(options: {
  status?: AppointmentStatusType;
  needsRescheduling?: boolean;
  startsAt?: Date;
  consent?: PatientMessagingConsent;
  now?: Date;
} = {}) {
  const now = options.now ?? new Date("2026-12-20T10:00:00.000Z");
  let appointment: StaffAppointmentRecord = {
    id: "appointment-1",
    patientId: "patient-1",
    doctorId: "doctor-1",
    startsAt: options.startsAt ?? new Date("2026-12-20T11:00:00.000Z"),
    endsAt: new Date(
      (options.startsAt ?? new Date("2026-12-20T11:00:00.000Z")).getTime() +
        20 * 60_000,
    ),
    status: options.status ?? AppointmentStatus.Booked,
    needsRescheduling: options.needsRescheduling ?? false,
    patientName: "Patient One",
    patientLanguage: Language.English,
    doctorName: "Doctor One",
  };
  const consent = options.consent ?? {
    consentAt: null,
    consentSource: null,
    consentRecordedById: null,
    optedOutAt: null,
  };
  const cancelledReminderIds: string[] = [];
  const auditChanges: unknown[] = [];
  const cancellationMessages: unknown[] = [];

  const transaction: StaffActionTransaction = {
    async getSettings() {
      return {
        cancellationWindowMinutes: 180,
        patientMaximumDaysAhead: 60,
        reminderLeadTimeMinutes: 1_440,
        timeZone: "Asia/Damascus",
        clinicName: "Example Clinic",
      };
    },
    async getAppointment() {
      return { ...appointment };
    },
    async getRescheduleAvailability(doctorId, clinicDate) {
      const startMinute = 9 * 60;
      return {
        settings: {
          timeZone: "Asia/Damascus",
          defaultCountry: "SY",
          defaultSlotLengthMinutes: 20,
          cancellationWindowMinutes: 180,
          reminderLeadTimeMinutes: 1_440,
          patientMinimumAdvanceMinutes: 120,
          patientMaximumDaysAhead: 60,
          clinicName: "Example Clinic",
        },
        doctor: {
          id: doctorId,
          displayName: "Doctor One",
          active: true,
          slotLengthMinutes: 20,
        },
        workingHours: [{ weekday: 0, startMinute, endMinute: 12 * 60 }],
        timeOff: [],
        appointments: [appointment],
        closedDayKeys: [],
      };
    },
    async getMessagingConsent() {
      return consent;
    },
    async rescheduleAppointment(
      id,
      _previousStatus,
      startsAt,
      endsAt,
    ) {
      if (appointment.id !== id) return false;
      appointment = { ...appointment, startsAt, endsAt, status: AppointmentStatus.Booked, needsRescheduling: false };
      return true;
    },
    async rotateLinkTokens() {
      return {
        cancelToken: "c".repeat(43),
        confirmToken: "f".repeat(43),
      };
    },
    async recordReschedule(_staff, appointmentId, previousStatus, status, previousStartsAt, startsAt) {
      auditChanges.push({
        action: "rescheduled",
        appointmentId,
        previousStatus,
        status,
        previousStartsAt,
        startsAt,
      });
    },
    async enqueueRescheduleMessage(input) {
      cancellationMessages.push({ kind: "reschedule", ...input });
      if (!isEligibleForWhatsApp(consent)) {
        return {
          status: "skipped",
          reason: consent.optedOutAt === null ? "no-consent" : "opted-out",
        };
      }
      return {
        status: "enqueued",
        idempotencyKey: "reschedule-key",
        message: {
          ...input,
          id: "reschedule-message",
          renderedText: "Reschedule",
          status: MessageStatus.Queued,
          attemptCount: 0,
          nextAttemptAt: null,
          providerReference: null,
          lastError: null,
          createdAt: now,
        },
      };
    },
    async enqueueEligibleReminder(input) {
      cancellationMessages.push({ kind: "reminder", ...input });
      if (!isEligibleForWhatsApp(consent)) {
        return {
          status: "skipped",
          reason: consent.optedOutAt === null ? "no-consent" : "opted-out",
        };
      }
      return {
        status: "enqueued",
        idempotencyKey: "reminder-key",
        message: {
          ...input,
          id: "reminder-message",
          renderedText: "Reminder",
          status: MessageStatus.Queued,
          attemptCount: 0,
          nextAttemptAt: null,
          providerReference: null,
          lastError: null,
          createdAt: now,
        },
      };
    },
    async updateStatus(id, previousStatus, status, needsRescheduling) {
      if (appointment.id !== id || appointment.status !== previousStatus) {
        return false;
      }
      appointment = { ...appointment, status, needsRescheduling };
      return true;
    },
    async cancelPendingReminders(appointmentId) {
      cancelledReminderIds.push(appointmentId);
    },
    async recordStatusChanged(staff, change) {
      auditChanges.push({ staff, ...change });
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
  const repository: StaffActionRepository = {
    async transaction(work) {
      return work(transaction);
    },
  };
  const service = createStaffActionService(
    repository,
    "https://clinic.example",
    () => now,
  );

  return {
    service,
    get appointment() {
      return appointment;
    },
    cancelledReminderIds,
    auditChanges,
    cancellationMessages,
  };
}

export function staffUser(
  role: StaffRoleType,
  overrides: Partial<StaffActionUser> = {},
): StaffActionUser {
  return {
    id: "staff-1",
    role,
    doctorId: role === StaffRole.Doctor ? "doctor-1" : null,
    active: true,
    ...overrides,
  };
}
