import type {
  AppointmentStatus,
  Language,
  StaffRole,
} from "../../../generated/prisma/client";
import type { EnqueueMessageInput, EnqueueMessageResult } from "../../messaging/message-enqueue-service";
import type { PatientMessagingConsent } from "../../consent/types";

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
  getMessagingConsent(patientId: string): Promise<PatientMessagingConsent | null>;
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
