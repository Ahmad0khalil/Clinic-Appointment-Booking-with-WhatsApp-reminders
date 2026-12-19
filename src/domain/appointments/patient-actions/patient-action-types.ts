import type {
  AppointmentStatus,
  Language,
  LinkAction,
} from "../../../generated/prisma/client";
import type { AppointmentLinkRepository } from "../../appointment-links/appointment-link-service";
import type { PatientMessagingConsent } from "../../consent/types";
import type {
  EnqueueMessageInput,
  EnqueueMessageResult,
} from "../../messaging/message-enqueue-service";

export interface PatientActionAppointment {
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

export interface PatientActionSettings {
  cancellationWindowMinutes: number;
  timeZone: string;
  clinicName: string;
}

export interface PatientActionAuditChange {
  appointmentId: string;
  previousStatus: AppointmentStatus;
  status: AppointmentStatus;
  previousNeedsRescheduling: boolean;
  needsRescheduling: boolean;
}

export interface PatientActionTransaction {
  linkRepository: AppointmentLinkRepository;
  getSettings(): Promise<PatientActionSettings>;
  getMessagingConsent(
    patientId: string,
  ): Promise<PatientMessagingConsent | null>;
  lockAppointment(
    appointmentId: string,
    status: AppointmentStatus,
  ): Promise<boolean>;
  getAppointment(
    appointmentId: string,
  ): Promise<PatientActionAppointment | null>;
  updateStatus(
    appointmentId: string,
    previousStatus: AppointmentStatus,
    status: AppointmentStatus,
    needsRescheduling: boolean,
    tokenHash: string,
    tokenAction: LinkAction,
  ): Promise<boolean>;
  cancelPendingReminders(appointmentId: string): Promise<void>;
  recordStatusChanged(change: PatientActionAuditChange): Promise<void>;
  enqueueCancellationMessage(
    input: EnqueueMessageInput,
  ): Promise<EnqueueMessageResult>;
}

export interface PatientActionRepository {
  transaction<T>(
    work: (transaction: PatientActionTransaction) => Promise<T>,
  ): Promise<T>;
}
