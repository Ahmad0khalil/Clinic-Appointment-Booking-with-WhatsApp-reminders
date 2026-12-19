import type {
  AppointmentStatus,
  Language,
  StaffRole,
} from "../../../generated/prisma/client";
import type { EnqueueMessageInput, EnqueueMessageResult } from "../../messaging/message-enqueue-service";
import type { PatientMessagingConsent } from "../../consent/types";
import type { AppointmentLinkTokens } from "../../appointment-links/appointment-link-service";
import type { BookingAvailabilityData } from "../booking/patient-booking-types";

export interface StaffActionUser {
  id: string;
  role: StaffRole;
  doctorId: string | null;
  active: boolean;
}

export interface StaffAppointmentRecord {
  id: string;
  patientId: string;
  doctorId: string;
  startsAt: Date;
  endsAt: Date;
  status: AppointmentStatus;
  needsRescheduling: boolean;
  patientName: string;
  patientLanguage: Language;
  doctorName: string;
}

export interface StaffActionSettings {
  cancellationWindowMinutes: number;
  patientMaximumDaysAhead: number;
  reminderLeadTimeMinutes: number;
  timeZone: string;
  clinicName: string;
}

export interface StaffActionAuditChange {
  appointmentId: string;
  previousStatus: AppointmentStatus;
  status: AppointmentStatus;
  previousNeedsRescheduling: boolean;
  needsRescheduling: boolean;
}

export interface StaffActionTransaction {
  getSettings(): Promise<StaffActionSettings>;
  getAppointment(appointmentId: string): Promise<StaffAppointmentRecord | null>;
  getRescheduleAvailability(
    doctorId: string,
    clinicDate: string,
  ): Promise<BookingAvailabilityData | null>;
  getMessagingConsent(patientId: string): Promise<PatientMessagingConsent | null>;
  rescheduleAppointment(
    appointmentId: string,
    previousStatus: AppointmentStatus,
    startsAt: Date,
    endsAt: Date,
  ): Promise<boolean>;
  cancelPendingReminders(appointmentId: string): Promise<void>;
  rotateLinkTokens(
    appointmentId: string,
  ): Promise<AppointmentLinkTokens>;
  recordReschedule(
    staff: StaffActionUser,
    appointmentId: string,
    previousStatus: AppointmentStatus,
    status: AppointmentStatus,
    previousStartsAt: Date,
    startsAt: Date,
  ): Promise<void>;
  enqueueRescheduleMessage(
    input: EnqueueMessageInput,
  ): Promise<EnqueueMessageResult>;
  enqueueEligibleReminder(
    input: EnqueueMessageInput,
  ): Promise<EnqueueMessageResult>;
  updateStatus(
    appointmentId: string,
    previousStatus: AppointmentStatus,
    status: AppointmentStatus,
    needsRescheduling: boolean,
  ): Promise<boolean>;
  cancelPendingReminders(appointmentId: string): Promise<void>;
  recordStatusChanged(
    staff: StaffActionUser,
    change: StaffActionAuditChange,
  ): Promise<void>;
  enqueueCancellationMessage(
    input: EnqueueMessageInput,
  ): Promise<EnqueueMessageResult>;
}

export interface StaffActionRepository {
  transaction<T>(
    work: (transaction: StaffActionTransaction) => Promise<T>,
  ): Promise<T>;
}
