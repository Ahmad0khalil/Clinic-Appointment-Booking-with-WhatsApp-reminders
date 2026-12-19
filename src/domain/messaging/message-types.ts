import type {
  Language,
  MessageStatus,
  MessageType,
} from "../../generated/prisma/client";

export interface QueuedMessageInput {
  appointmentId: string;
  messageType: MessageType;
  appointmentStartAt: Date;
  language: Language;
  renderedText: string;
  nextAttemptAt?: Date | null;
}

export interface MessageLogEntry extends QueuedMessageInput {
  id: string;
  status: MessageStatus;
  attemptCount: number;
  nextAttemptAt: Date | null;
  providerReference: string | null;
  lastError: string | null;
  createdAt: Date;
}

export type StaffMessageLogEntry = Pick<
  MessageLogEntry,
  | "id"
  | "appointmentId"
  | "messageType"
  | "appointmentStartAt"
  | "language"
  | "renderedText"
  | "status"
  | "attemptCount"
  | "nextAttemptAt"
  | "providerReference"
  | "lastError"
  | "createdAt"
>;

export interface MessageLogRepository {
  upsertQueued(input: QueuedMessageInput): Promise<MessageLogEntry>;
  cancelPendingReminders(appointmentId: string): Promise<void>;
  markSent(id: string, providerReference: string | null): Promise<void>;
  listForStaff(): Promise<StaffMessageLogEntry[]>;
}

export type MessageTemplateVariables = Partial<
  Record<
    | "patient_name"
    | "doctor_name"
    | "date"
    | "time"
    | "clinic_name"
    | "cancel_link"
    | "confirm_link"
    | "booking_link"
    | "new_date"
    | "new_time",
    string
  >
>;
