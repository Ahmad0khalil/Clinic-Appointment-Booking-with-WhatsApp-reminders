import {
  AppointmentStatus,
  Language,
  MessageType,
  type AppointmentStatus as AppointmentStatusType,
  type Language as LanguageType,
  type MessageStatus,
} from "../../../generated/prisma/client";
import { isEligibleForWhatsApp } from "../../consent/consent-service";
import type {
  PatientConsentRepository,
  PatientMessagingConsent,
} from "../../consent/types";
import type {
  EnqueueMessageInput,
  EnqueueMessageResult,
  createMessageEnqueueService,
} from "../message-enqueue-service";
import type { MessageTemplateVariables } from "../message-types";

export interface ReminderAppointment {
  id: string;
  patientId: string;
  startsAt: Date;
  status: AppointmentStatusType;
  language: LanguageType;
  patientName: string;
  doctorName: string;
  clinicName: string;
  confirmLink: string;
  cancelLink: string;
  date: string;
  time: string;
}

export interface ReminderRecord {
  appointmentId: string;
  appointmentStartAt: Date;
  status: MessageStatus;
  attemptCount: number;
}

export interface ReminderRepository {
  cancelPendingReminders(appointmentId: string): Promise<void>;
}

export type ReminderEnqueueService = ReturnType<
  typeof createMessageEnqueueService
>;

export function createReminderService(
  enqueueService: ReminderEnqueueService,
  consentRepository: PatientConsentRepository,
  reminderRepository: ReminderRepository,
  clock: () => Date = () => new Date(),
) {
  async function schedule(
    appointment: ReminderAppointment,
    reminderLeadTimeMinutes: number,
  ): Promise<EnqueueMessageResult> {
    if (
      !Number.isSafeInteger(reminderLeadTimeMinutes) ||
      reminderLeadTimeMinutes < 0
    ) {
      throw new RangeError("Reminder lead time must be non-negative.");
    }
    if (
      !(appointment.startsAt instanceof Date) ||
      Number.isNaN(appointment.startsAt.getTime())
    ) {
      throw new RangeError("Appointment start must be a valid instant.");
    }
    if (
      appointment.status !== AppointmentStatus.Booked &&
      appointment.status !== AppointmentStatus.Confirmed
    ) {
      return { status: "skipped", reason: "no-consent" };
    }

    const now = clock();
    if (Number.isNaN(now.getTime())) {
      throw new RangeError("Current time must be a valid instant.");
    }
    const leadMs = reminderLeadTimeMinutes * 60_000;
    if (appointment.startsAt.getTime() - now.getTime() < leadMs) {
      return { status: "skipped", reason: "no-consent" };
    }

    const consent = await consentRepository.getMessagingConsent(
      appointment.patientId,
    );
    if (!consent) {
      return { status: "skipped", reason: "no-consent" };
    }
    if (!isEligibleForWhatsApp(consent)) {
      return {
        status: "skipped",
        reason: consent.optedOutAt === null ? "no-consent" : "opted-out",
      };
    }

    const variables: MessageTemplateVariables = {
      patient_name: appointment.patientName,
      doctor_name: appointment.doctorName,
      date: appointment.date,
      time: appointment.time,
      clinic_name: appointment.clinicName,
      confirm_link: appointment.confirmLink,
      cancel_link: appointment.cancelLink,
    };
    const input: EnqueueMessageInput = {
      appointmentId: appointment.id,
      patientId: appointment.patientId,
      messageType: MessageType.Reminder,
      appointmentStartAt: appointment.startsAt,
      language: appointment.language,
      variables,
      nextAttemptAt: new Date(
        appointment.startsAt.getTime() - leadMs,
      ),
    };
    return enqueueService.enqueue(input);
  }

  async function replacePending(
    oldAppointmentId: string,
    appointment: ReminderAppointment,
    reminderLeadTimeMinutes: number,
  ): Promise<EnqueueMessageResult> {
    await reminderRepository.cancelPendingReminders(oldAppointmentId);
    return schedule(appointment, reminderLeadTimeMinutes);
  }

  async function delayedEligibility(
    appointment: {
      id: string;
      patientId: string;
      startsAt: Date;
      status: AppointmentStatusType;
    },
    reminder: ReminderRecord,
  ): Promise<boolean> {
    const now = clock();
    if (Number.isNaN(now.getTime())) {
      throw new RangeError("Current time must be a valid instant.");
    }
    if (
      now.getTime() >= appointment.startsAt.getTime() ||
      reminder.appointmentId !== appointment.id ||
      reminder.appointmentStartAt.getTime() !== appointment.startsAt.getTime() ||
      reminder.status === "Sent" ||
      reminder.status === "Cancelled"
    ) {
      return false;
    }
    if (
      appointment.status !== AppointmentStatus.Booked &&
      appointment.status !== AppointmentStatus.Confirmed
    ) {
      return false;
    }
    const consent = await consentRepository.getMessagingConsent(
      appointment.patientId,
    );
    return consent !== null && isEligibleForWhatsApp(consent);
  }

  return { schedule, replacePending, delayedEligibility };
}
