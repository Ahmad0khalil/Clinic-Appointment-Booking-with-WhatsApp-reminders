import type {
  Language,
  MessageType,
  MessageStatus,
} from "../generated/prisma/client";
import type { MessageDispatchResult } from "../domain/messaging/message-dispatch-service";

export interface WorkerMessage {
  messageLogId: string;
  appointmentId: string;
  messageType: MessageType;
  appointmentStartAt: Date;
  destinationPhoneE164: string;
  language: Language;
  renderedText: string;
  idempotencyKey: string;
  patientId: string;
}

export interface MessageWorkerRepository {
  claimDueMessages(now: Date): Promise<WorkerMessage[]>;
  markCancelled(messageLogId: string): Promise<void>;
}

export interface MessageDispatcher {
  dispatch(
    message: WorkerMessage,
  ): Promise<MessageDispatchResult>;
}

export function createMessageWorker(
  repository: MessageWorkerRepository,
  dispatcher: MessageDispatcher,
  clock: () => Date = () => new Date(),
) {
  return {
    async runOnce(): Promise<readonly MessageDispatchResult[]> {
      const now = clock();
      if (Number.isNaN(now.getTime())) {
        throw new RangeError("Worker time must be a valid instant.");
      }

      const claimed = await repository.claimDueMessages(now);
      const results: MessageDispatchResult[] = [];
      for (const message of claimed) {
        const result = await dispatcher.dispatch(message);
        if (result.status === "skipped") {
          await repository.markCancelled(message.messageLogId);
        }
        results.push(result);
      }
      return results;
    },
  };
}

export function handleInboundPatientReply(): false {
  return false;
}
