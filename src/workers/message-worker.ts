import type {
  Language,
  MessageType,
  MessageStatus,
} from "../generated/prisma/client";
import type { MessageDispatchResult } from "../domain/messaging/message-dispatch-service";

export const MESSAGE_RETRY_DELAYS_MS = [60_000, 300_000, 900_000] as const;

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
  attemptCount: number;
}

export interface MessageWorkerRepository {
  claimDueMessages(now: Date): Promise<WorkerMessage[]>;
  markCancelled(messageLogId: string): Promise<void>;
  scheduleRetry(
    messageLogId: string,
    attemptCount: number,
    nextAttemptAt: Date,
    error: string,
  ): Promise<void>;
  markFailed(
    messageLogId: string,
    appointmentId: string,
    error: string,
  ): Promise<void>;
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
        if (result.status === "permanent-failure") {
          await repository.markFailed(
            message.messageLogId,
            message.appointmentId,
            result.error,
          );
        }
        if (result.status === "retryable-failure") {
          const nextAttemptCount = message.attemptCount + 1;
          if (nextAttemptCount <= 3) {
            await repository.scheduleRetry(
              message.messageLogId,
              nextAttemptCount,
              new Date(
                now.getTime() +
                  MESSAGE_RETRY_DELAYS_MS[nextAttemptCount - 1],
              ),
              result.error,
            );
          } else {
            await repository.markFailed(
              message.messageLogId,
              message.appointmentId,
              result.error,
            );
          }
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
