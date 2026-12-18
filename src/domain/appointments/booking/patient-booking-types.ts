import type {
  AppointmentStatus,
  Language,
} from "../../../generated/prisma/client";
import type { EnqueueMessageResult } from "../../messaging/message-enqueue-service";
import type { AppointmentLinkTokens } from "../../appointment-links/appointment-link-service";
import type { AuditActor } from "../../audit/audit-types";
import type {
  AvailableSlotsInput,
  SlotBlockingAppointment,
  TimeInterval,
} from "../../availability/slot-generation";
import type { ClinicSettings } from "../../settings/clinic-settings";
import type { WorkingHourRange } from "../../working-hours/working-hours";

export interface PatientBookingSettings extends ClinicSettings {
  clinicName: string;
}

export interface BookingAvailabilityData {
  settings: PatientBookingSettings;
  doctor: {
    id: string;
    displayName: string;
    active: boolean;
    slotLengthMinutes: number;
  };
  workingHours: readonly WorkingHourRange[];
  timeOff: readonly TimeInterval[];
  appointments: readonly SlotBlockingAppointment[];
  closedDayKeys: readonly string[];
}

export interface PatientBookingAppointment {
  id: string;
  patientId: string;
  doctorId: string;
  startsAt: Date;
  endsAt: Date;
  slotLengthMinutes: number;
  status: AppointmentStatus;
}

export interface PatientBookingTransaction {
  getClinicSettings(): Promise<PatientBookingSettings>;
  getAvailabilityData(
    doctorId: string,
    clinicDate: string,
  ): Promise<BookingAvailabilityData | null>;
  lockPatientPhone(phoneE164: string): Promise<void>;
  findPatientByPhone(phoneE164: string): Promise<{ id: string } | null>;
  countFutureActiveAppointments(patientId: string, from: Date): Promise<number>;
  createPatient(input: {
    fullName: string;
    phoneE164: string;
    preferredLanguage: Language;
  }): Promise<{ id: string }>;
  updatePatient(
    patientId: string,
    input: { fullName: string; preferredLanguage: Language },
  ): Promise<void>;
  createAppointment(input: {
    patientId: string;
    doctorId: string;
    startsAt: Date;
    endsAt: Date;
    slotLengthMinutes: number;
    createdByStaffId?: string | null;
  }): Promise<PatientBookingAppointment>;
  recordWebConsent(patientId: string): Promise<void>;
  recordStaffConsent(patientId: string, staffUserId: string): Promise<void>;
  issueLinkTokens(appointmentId: string): Promise<AppointmentLinkTokens>;
  recordAppointmentCreated(
    appointment: PatientBookingAppointment,
    actor: AuditActor,
  ): Promise<void>;
  enqueueBookingConfirmation(input: {
    appointment: PatientBookingAppointment;
    patientName: string;
    doctorName: string;
    clinicName: string;
    language: Language;
    date: string;
    time: string;
    cancelLink: string;
    confirmLink: string;
  }): Promise<EnqueueMessageResult>;
}

export interface PatientBookingRepository {
  getClinicSettings(): Promise<PatientBookingSettings>;
  getAvailabilityData(
    doctorId: string,
    clinicDate: string,
  ): Promise<BookingAvailabilityData | null>;
  transaction<T>(
    work: (transaction: PatientBookingTransaction) => Promise<T>,
  ): Promise<T>;
}

export type PatientBookingAvailabilityInput = Pick<
  AvailableSlotsInput,
  "clinicDate" | "now"
> & { doctorId: string };
