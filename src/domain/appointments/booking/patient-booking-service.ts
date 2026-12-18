import {
  AppointmentStatus,
  Language,
} from "../../../generated/prisma/client";
import { isWithinPatientBookingWindow } from "../../time/booking-window";
import { getClinicDateKey } from "../../time/clinic-time";
import { listAvailableSlots } from "../../availability/slot-generation";
import {
  InvalidPhoneNumberError,
  normalizePhoneNumber,
} from "../../phones/normalize-phone-number";
import type { AuditActor } from "../../audit/audit-types";
import type {
  PatientBookingAvailabilityInput,
  PatientBookingRepository,
  PatientBookingSettings,
} from "./patient-booking-types";

export interface AppointmentBookingInput {
  doctorId: string;
  startsAt: Date;
  fullName: string;
  phoneNumber: string;
  language?: Language;
}

export interface PatientBookingInput extends AppointmentBookingInput {
  whatsappConsent?: boolean;
}

export interface StaffAppointmentBookingInput extends AppointmentBookingInput {
  patientAgreedByPhone?: boolean;
}

export interface PatientBookingConfirmation {
  appointment: {
    id: string;
    patientName: string;
    doctorName: string;
    status: AppointmentStatus;
    startsAt: Date;
    endsAt: Date;
    timeZone: string;
  };
  cancelLink: string;
}

export class PatientBookingValidationError extends Error {
  constructor(
    readonly fieldErrors: Readonly<Record<string, string>>,
  ) {
    super("The appointment details are invalid.");
    this.name = "PatientBookingValidationError";
  }
}

export class ClinicSettingsNotConfiguredError extends Error {
  constructor() {
    super("Clinic settings have not been configured.");
    this.name = "ClinicSettingsNotConfiguredError";
  }
}

export class PublicAppUrlNotConfiguredError extends Error {
  constructor() {
    super("PUBLIC_APP_URL must be configured to create patient links.");
    this.name = "PublicAppUrlNotConfiguredError";
  }
}

export class DoctorUnavailableError extends Error {
  constructor() {
    super("The selected doctor is not available for booking.");
    this.name = "DoctorUnavailableError";
  }
}

export class AppointmentSlotUnavailableError extends Error {
  constructor() {
    super("This slot is no longer available.");
    this.name = "AppointmentSlotUnavailableError";
  }
}

export class PatientAppointmentLimitError extends Error {
  constructor() {
    super("This phone number already has the maximum of 3 future appointments.");
    this.name = "PatientAppointmentLimitError";
  }
}

export class AppointmentBookingWindowError extends Error {
  constructor(readonly fieldMessage: string) {
    super(fieldMessage);
    this.name = "AppointmentBookingWindowError";
  }
}

function assertBookingInput(
  input: AppointmentBookingInput,
  consentChecked: unknown,
  consentFieldName: string,
) {
  const fieldErrors: Record<string, string> = {};

  if (!input.doctorId.trim()) {
    fieldErrors.doctorId = "Select a doctor.";
  }
  if (!(input.startsAt instanceof Date) || Number.isNaN(input.startsAt.getTime())) {
    fieldErrors.startsAt = "Select a valid appointment time.";
  }
  if (!input.fullName.trim()) {
    fieldErrors.fullName = "Enter your full name.";
  }
  if (!input.phoneNumber.trim()) {
    fieldErrors.phoneNumber = "Enter a phone number.";
  }
  if (
    input.language !== undefined &&
    input.language !== Language.Arabic &&
    input.language !== Language.English
  ) {
    fieldErrors.language = "Choose Arabic or English.";
  }
  if (consentChecked !== undefined && typeof consentChecked !== "boolean") {
    fieldErrors[consentFieldName] =
      "Consent must be selected or left unchecked.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new PatientBookingValidationError(fieldErrors);
  }
}

function parsePublicAppUrl(publicAppUrl: string | undefined) {
  if (!publicAppUrl) {
    throw new PublicAppUrlNotConfiguredError();
  }

  try {
    const baseUrl = new URL(publicAppUrl);
    if (
      (baseUrl.protocol !== "https:" && baseUrl.protocol !== "http:") ||
      baseUrl.username ||
      baseUrl.password
    ) {
      throw new PublicAppUrlNotConfiguredError();
    }
    return baseUrl;
  } catch {
    throw new PublicAppUrlNotConfiguredError();
  }
}

function createLinkUrl(publicAppUrl: URL, token: string) {
  return new URL(
    `/api/public/links/${encodeURIComponent(token)}`,
    publicAppUrl,
  ).toString();
}

function formatMessageDate(
  date: Date,
  timeZone: string,
  language: Language,
) {
  const locale = language === Language.Arabic ? "ar" : "en";
  return {
    date: new Intl.DateTimeFormat(locale, {
      timeZone,
      dateStyle: "long",
    }).format(date),
    time: new Intl.DateTimeFormat(locale, {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
    }).format(date),
  };
}

export function createPatientBookingService(
  repository: PatientBookingRepository,
  publicAppUrl: string | undefined,
  clock: () => Date = () => new Date(),
) {
  async function getAvailableSlots(input: PatientBookingAvailabilityInput) {
    if (!input.doctorId.trim()) {
      throw new TypeError("A doctor ID is required.");
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.clinicDate)) {
      throw new RangeError("Clinic dates must use YYYY-MM-DD.");
    }
    if (Number.isNaN(input.now.getTime())) {
      throw new RangeError("Current time must be a valid instant.");
    }

    const data = await repository.getAvailabilityData(
      input.doctorId,
      input.clinicDate,
    );
    if (!data || !data.doctor.active) {
      throw new DoctorUnavailableError();
    }

    return listAvailableSlots({
      clinicDate: input.clinicDate,
      timeZone: data.settings.timeZone,
      workingHours: data.workingHours,
      slotLengthMinutes: data.doctor.slotLengthMinutes,
      now: input.now,
      bookingWindow: data.settings,
      timeOff: data.timeOff,
      appointments: data.appointments,
      closedDayKeys: data.closedDayKeys,
    });
  }

  async function bookWithOptions(
    input: AppointmentBookingInput,
    options: {
      consentChecked: boolean | undefined;
      consentFieldName: string;
      consentSource:
        | { type: "web" }
        | { type: "staff"; staffUserId: string }
        | null;
      actor: AuditActor;
      staffUserId?: string;
      allowShortNotice: boolean;
    },
  ): Promise<PatientBookingConfirmation> {
    assertBookingInput(input, options.consentChecked, options.consentFieldName);
    const baseUrl = parsePublicAppUrl(publicAppUrl);

    const now = clock();
    if (Number.isNaN(now.getTime())) {
      throw new RangeError("Current time must be a valid instant.");
    }

    return repository.transaction(async (transaction) => {
      const settings = await transaction.getClinicSettings();
      let phoneE164: string;
      try {
        phoneE164 = normalizePhoneNumber(
          input.phoneNumber,
          settings.defaultCountry,
        );
      } catch (error) {
        if (error instanceof InvalidPhoneNumberError) {
          throw new PatientBookingValidationError({
            phoneNumber: error.message,
          });
        }
        throw error;
      }

      const clinicDate = getClinicDateKey(input.startsAt, settings.timeZone);
      const availability = await transaction.getAvailabilityData(
        input.doctorId,
        clinicDate,
      );
      if (!availability || !availability.doctor.active) {
        throw new DoctorUnavailableError();
      }

      if (input.startsAt.getTime() < now.getTime()) {
        throw new AppointmentBookingWindowError(
          "Appointments in the past cannot be booked.",
        );
      }
      const bookingWindow = options.allowShortNotice
        ? { ...settings, patientMinimumAdvanceMinutes: 0 }
        : settings;
      if (
        !isWithinPatientBookingWindow(
          input.startsAt,
          now,
          bookingWindow,
        )
      ) {
        throw new AppointmentBookingWindowError(
          "Choose a time within the allowed booking window.",
        );
      }

      const availableSlots = listAvailableSlots({
        clinicDate,
        timeZone: settings.timeZone,
        workingHours: availability.workingHours,
        slotLengthMinutes: availability.doctor.slotLengthMinutes,
        now,
        bookingWindow,
        timeOff: availability.timeOff,
        appointments: availability.appointments,
        closedDayKeys: availability.closedDayKeys,
      });
      const slot = availableSlots.find(
        (candidate) =>
          candidate.startsAt.getTime() === input.startsAt.getTime(),
      );
      if (!slot) {
        throw new AppointmentSlotUnavailableError();
      }

      await transaction.lockPatientPhone(phoneE164);
      let patient = await transaction.findPatientByPhone(phoneE164);
      if (patient) {
        const count = await transaction.countFutureActiveAppointments(
          patient.id,
          now,
        );
        if (count >= 3) {
          throw new PatientAppointmentLimitError();
        }
        await transaction.updatePatient(patient.id, {
          fullName: input.fullName.trim(),
          preferredLanguage: input.language ?? Language.Arabic,
        });
      } else {
        patient = await transaction.createPatient({
          fullName: input.fullName.trim(),
          phoneE164,
          preferredLanguage: input.language ?? Language.Arabic,
        });
      }
      if (options.consentSource?.type === "web") {
        await transaction.recordWebConsent(patient.id);
      } else if (options.consentSource?.type === "staff") {
        await transaction.recordStaffConsent(
          patient.id,
          options.consentSource.staffUserId,
        );
      }

      const appointment = await transaction.createAppointment({
        patientId: patient.id,
        doctorId: availability.doctor.id,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        slotLengthMinutes: availability.doctor.slotLengthMinutes,
        createdByStaffId: options.staffUserId ?? null,
      });
      const tokens = await transaction.issueLinkTokens(appointment.id);
      await transaction.recordAppointmentCreated(appointment, options.actor);

      const cancelLink = createLinkUrl(baseUrl, tokens.cancelToken);
      const confirmLink = createLinkUrl(baseUrl, tokens.confirmToken);
      const messageDate = formatMessageDate(
        appointment.startsAt,
        settings.timeZone,
        input.language ?? Language.Arabic,
      );
      await transaction.enqueueBookingConfirmation({
        appointment,
        patientName: input.fullName.trim(),
        doctorName: availability.doctor.displayName,
        clinicName: settings.clinicName,
        language: input.language ?? Language.Arabic,
        date: messageDate.date,
        time: messageDate.time,
        cancelLink,
        confirmLink,
      });

      return {
        appointment: {
          id: appointment.id,
          patientName: input.fullName.trim(),
          doctorName: availability.doctor.displayName,
          status: AppointmentStatus.Booked,
          startsAt: appointment.startsAt,
          endsAt: appointment.endsAt,
          timeZone: settings.timeZone,
        },
        cancelLink,
      };
    });
  }

  return {
    getAvailableSlots,
    async getAvailableSlotsForInstant(
      doctorId: string,
      startsAt: Date,
      now: Date = clock(),
    ) {
      if (!doctorId.trim()) {
        throw new TypeError("A doctor ID is required.");
      }
      if (Number.isNaN(startsAt.getTime()) || Number.isNaN(now.getTime())) {
        throw new RangeError("Availability requires valid instants.");
      }

      const settings = await repository.getClinicSettings();
      const clinicDate = getClinicDateKey(startsAt, settings.timeZone);
      return getAvailableSlots({ doctorId, clinicDate, now });
    },

    book(input: PatientBookingInput): Promise<PatientBookingConfirmation> {
      return bookWithOptions(input, {
        consentChecked: input.whatsappConsent,
        consentFieldName: "whatsappConsent",
        consentSource:
          input.whatsappConsent === true ? { type: "web" } : null,
        actor: { type: "patient" },
        allowShortNotice: false,
      });
    },

    bookForStaff(
      input: StaffAppointmentBookingInput,
      staffUserId: string,
    ): Promise<PatientBookingConfirmation> {
      if (!staffUserId.trim()) {
        throw new TypeError("A staff user ID is required.");
      }
      return bookWithOptions(input, {
        consentChecked: input.patientAgreedByPhone,
        consentFieldName: "patientAgreedByPhone",
        consentSource:
          input.patientAgreedByPhone === true
            ? { type: "staff", staffUserId }
            : null,
        actor: { type: "staff", id: staffUserId },
        staffUserId,
        allowShortNotice: true,
      });
    },
  };
}
