import type { MessageLogRepository } from "./message-types";
import type { MessagingProvider, ProviderHandoffResult } from "../../providers/messaging/messaging-provider";
import type { OutgoingMessage } from "../../providers/messaging/messaging-provider";

export interface MessageConsentGate {
  handoffIfEligible(
    patientId: string,
    handoff: () => Promise<void>,
  ): Promise<boolean>;
}

export type MessageDispatchResult =
  | { status: "sent"; providerReference: string | null }
  | { status: "skipped" }
  | Extract<ProviderHandoffResult, { status: "retryable-failure" | "permanent-failure" }>;

export function createMessageDispatchService(
  repository: Pick<MessageLogRepository, "markSent">,
  consentGate: MessageConsentGate,
  provider: MessagingProvider,
) {
  return {
    async dispatch(message: OutgoingMessage & { patientId: string }): Promise<MessageDispatchResult> {
      let handoffResult: ProviderHandoffResult | undefined;
      const eligible = await consentGate.handoffIfEligible(
        message.patientId,
        async () => {
          handoffResult = await provider.send({
            messageLogId: message.messageLogId,
            appointmentId: message.appointmentId,
            messageType: message.messageType,
            appointmentStartAt: message.appointmentStartAt,
            destinationPhoneE164: message.destinationPhoneE164,
            language: message.language,
            renderedText: message.renderedText,
            idempotencyKey: message.idempotencyKey,
          });
        },
      );

      if (!eligible) {
        return { status: "skipped" };
      }
      if (!handoffResult) {
        throw new Error("Eligible provider handoff did not produce a result.");
      }
      if (handoffResult.status !== "accepted") {
        return handoffResult;
      }

      const providerReference = handoffResult.providerReference ?? null;
      await repository.markSent(message.messageLogId, providerReference);
      return { status: "sent", providerReference };
    },
  };
}
