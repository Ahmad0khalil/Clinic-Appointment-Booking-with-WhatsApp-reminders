import type { Language, MessageType } from "../../generated/prisma/client";

export interface OutgoingMessage {
  messageLogId: string;
  appointmentId: string;
  messageType: MessageType;
  appointmentStartAt: Date;
  destinationPhoneE164: string;
  language: Language;
  renderedText: string;
  idempotencyKey: string;
}

export type ProviderHandoffResult =
  | { status: "accepted"; providerReference?: string }
  | { status: "retryable-failure"; error: string }
  | { status: "permanent-failure"; error: string };

export interface MessagingProvider {
  send(message: OutgoingMessage): Promise<ProviderHandoffResult>;
}
