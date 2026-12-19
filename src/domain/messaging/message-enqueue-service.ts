import type { Language, MessageType } from "../../generated/prisma/client";
import { PatientNotFoundError, isEligibleForWhatsApp } from "../consent/consent-service";
import type { PatientConsentRepository } from "../consent/types";
import { renderMessage } from "./message-catalog";
import type {
  MessageLogEntry,
  MessageLogRepository,
  MessageTemplateVariables,
} from "./message-types";

export interface EnqueueMessageInput {
  appointmentId: string;
  patientId: string;
  messageType: MessageType;
  appointmentStartAt: Date;
  language: Language;
  variables: MessageTemplateVariables;
  nextAttemptAt?: Date | null;
}

export type EnqueueMessageResult =
  | {
      status: "enqueued";
      message: MessageLogEntry;
      idempotencyKey: string;
    }
  | {
      status: "skipped";
      reason: "no-consent" | "opted-out";
    };

export function getMessageIdempotencyKey(
  appointmentId: string,
  messageType: MessageType,
  appointmentStartAt: Date,
) {
  if (!Number.isFinite(appointmentStartAt.getTime())) {
    throw new RangeError("Appointment start must be a valid instant.");
  }
  if (!appointmentId.trim()) {
    throw new TypeError("An appointment ID is required.");
  }

  return `${appointmentId}|${messageType}|${appointmentStartAt.toISOString()}`;
}

export function createMessageEnqueueService(
  repository: MessageLogRepository,
  consentRepository: PatientConsentRepository,
) {
  return {
    async enqueue(input: EnqueueMessageInput): Promise<EnqueueMessageResult> {
      if (!input.appointmentId.trim() || !input.patientId.trim()) {
        throw new TypeError("Appointment and patient IDs are required.");
      }

      const idempotencyKey = getMessageIdempotencyKey(
        input.appointmentId,
        input.messageType,
        input.appointmentStartAt,
      );
      const consent = await consentRepository.getMessagingConsent(input.patientId);
      if (!consent) {
        throw new PatientNotFoundError();
      }
      if (!isEligibleForWhatsApp(consent)) {
        return {
          status: "skipped",
          reason: consent.optedOutAt === null ? "no-consent" : "opted-out",
        };
      }

      const renderedText = renderMessage(
        input.messageType,
        input.language,
        input.variables,
      );
      const message = await repository.upsertQueued({
        appointmentId: input.appointmentId,
        messageType: input.messageType,
        appointmentStartAt: input.appointmentStartAt,
        language: input.language,
        renderedText,
        ...(input.nextAttemptAt !== undefined
          ? { nextAttemptAt: input.nextAttemptAt }
          : {}),
      });

      return { status: "enqueued", message, idempotencyKey };
    },
  };
}
