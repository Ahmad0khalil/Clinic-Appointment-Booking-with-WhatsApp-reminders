import {
  AppointmentStatus,
  Language,
  MessageStatus,
  MessageType,
} from "../../../../src/generated/prisma/client";
import {
  createPatientBookingService,
  type PatientBookingInput,
} from "../../../../src/domain/appointments/booking/patient-booking-service";
import type {
  BookingAvailabilityData,
  PatientBookingRepository,
  PatientBookingSettings,
  PatientBookingTransaction,
} from "../../../../src/domain/appointments/booking/patient-booking-types";
import { getMessageIdempotencyKey } from "../../../../src/domain/messaging/message-enqueue-service";

export const bookingNow = new Date("2026-12-18T10:00:00.000Z");
export const bookingStart = new Date("2026-12-20T06:00:00.000Z");

export const bookingSettings: PatientBookingSettings = {
  timeZone: "Asia/Damascus",
  defaultCountry: "SY",
  defaultSlotLengthMinutes: 20,
  cancellationWindowMinutes: 180,
  reminderLeadTimeMinutes: 1_440,
  patientMinimumAdvanceMinutes: 120,
  patientMaximumDaysAhead: 60,
  clinicName: "Example Clinic",
};

export const bookingAvailability: BookingAvailabilityData = {
  settings: bookingSettings,
  doctor: {
    id: "doctor-1",
    displayName: "Doctor One",
    active: true,
    slotLengthMinutes: 20,
  },
  workingHours: [{ weekday: 0, startMinute: 540, endMinute: 600 }],
  timeOff: [],
  appointments: [],
  closedDayKeys: [],
};

export const validBookingInput: PatientBookingInput = {
  doctorId: "doctor-1",
  startsAt: bookingStart,
  fullName: "Patient One",
  phoneNumber: "0944123456",
};

export function createBookingFixture(options: {
  futureAppointmentCount?: number;
  existingPatient?: boolean;
  publicAppUrl?: string;
  availability?: BookingAvailabilityData;
  settings?: PatientBookingSettings;
  now?: Date;
} = {}) {
  const settings = options.settings ?? bookingSettings;
  const availability = options.availability ?? bookingAvailability;
  const now = options.now ?? bookingNow;
  let patientId = options.existingPatient ? "patient-existing" : null;
  let consentRecorded = false;
  const createdAppointments: Array<{
    patientId: string;
    doctorId: string;
    startsAt: Date;
    endsAt: Date;
    slotLengthMinutes: number;
    createdByStaffId?: string | null;
  }> = [];
  const createdPatients: Array<{
    fullName: string;
    phoneE164: string;
    preferredLanguage: Language;
  }> = [];
  const updatedPatients: Array<{
    patientId: string;
    fullName: string;
    preferredLanguage: Language;
  }> = [];
  const auditEvents: unknown[] = [];
  const recordedStaffConsents: Array<{
    patientId: string;
    staffUserId: string;
  }> = [];
  const messageRequests: Parameters<
    PatientBookingTransaction["enqueueBookingConfirmation"]
  >[0][] = [];
  const enqueuedMessages: Array<{
    id: string;
    appointmentId: string;
    messageType: MessageType;
    appointmentStartAt: Date;
    language: Language;
    renderedText: string;
    status: MessageStatus;
    attemptCount: number;
    nextAttemptAt: Date | null;
    providerReference: string | null;
    lastError: string | null;
    createdAt: Date;
  }> = [];
  const transaction: PatientBookingTransaction = {
    async getClinicSettings() {
      return settings;
    },
    async getAvailabilityData() {
      return availability;
    },
    async lockPatientPhone() {},
    async findPatientByPhone() {
      return patientId ? { id: patientId } : null;
    },
    async countFutureActiveAppointments() {
      return options.futureAppointmentCount ?? 0;
    },
    async createPatient(input) {
      createdPatients.push(input);
      patientId = "patient-created";
      return { id: patientId };
    },
    async updatePatient(id, input) {
      updatedPatients.push({ patientId: id, ...input });
    },
    async createAppointment(input) {
      createdAppointments.push(input);
      return {
        id: "appointment-created",
        ...input,
        status: AppointmentStatus.Booked,
      };
    },
    async recordWebConsent() {
      consentRecorded = true;
    },
    async recordStaffConsent(id, staffUserId) {
      consentRecorded = true;
      recordedStaffConsents.push({ patientId: id, staffUserId });
    },
    async issueLinkTokens() {
      return {
        cancelToken: "a".repeat(43),
        confirmToken: "b".repeat(43),
      };
    },
    async recordAppointmentCreated(appointment, actor) {
      auditEvents.push({ appointment, actor });
    },
    async enqueueBookingConfirmation(input) {
      messageRequests.push(input);
      if (!consentRecorded) {
        return { status: "skipped", reason: "no-consent" };
      }

      const message = {
        id: "message-created",
        appointmentId: input.appointment.id,
        messageType: MessageType.BookingConfirmation,
        appointmentStartAt: input.appointment.startsAt,
        language: input.language,
        renderedText: "Booking confirmation",
        status: MessageStatus.Queued,
        attemptCount: 0,
        nextAttemptAt: null,
        providerReference: null,
        lastError: null,
        createdAt: bookingNow,
      };
      enqueuedMessages.push(message);
      return {
        status: "enqueued",
        idempotencyKey: getMessageIdempotencyKey(
          input.appointment.id,
          MessageType.BookingConfirmation,
          input.appointment.startsAt,
        ),
        message,
      };
    },
  };
  const repository: PatientBookingRepository = {
    async getClinicSettings() {
      return settings;
    },
    async getAvailabilityData() {
      return availability;
    },
    async transaction(work) {
      return work(transaction);
    },
  };

  return {
    service: createPatientBookingService(
      repository,
      options.publicAppUrl ?? "https://clinic.example",
      () => now,
    ),
    createdAppointments,
    createdPatients,
    updatedPatients,
    auditEvents,
    recordedStaffConsents,
    enqueuedMessages,
    messageRequests,
    get consentRecorded() {
      return consentRecorded;
    },
    get patientId() {
      return patientId;
    },
  };
}
