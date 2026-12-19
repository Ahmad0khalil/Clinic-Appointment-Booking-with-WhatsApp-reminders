import { describe, expect, it } from "vitest";

import {
  createMessageWorker,
  MESSAGE_RETRY_DELAYS_MS,
  type MessageWorkerRepository,
  type WorkerMessage,
} from "../../../src/workers/message-worker";

function createMessage(attemptCount = 0): WorkerMessage {
  return {
    messageLogId: "message-1",
    appointmentId: "appointment-1",
    messageType: "Reminder",
    appointmentStartAt: new Date("2026-12-20T09:00:00.000Z"),
    destinationPhoneE164: "+963944123456",
    language: "English",
    renderedText: "Reminder",
    idempotencyKey: "appointment-1|Reminder|2026-12-20T09:00:00.000Z",
    patientId: "patient-1",
    attemptCount,
  };
}

describe("message retry policy", () => {
  it("uses 1 initial attempt and retries at 1, 5, and 15 minutes", async () => {
    expect(MESSAGE_RETRY_DELAYS_MS).toEqual([60_000, 300_000, 900_000]);

    const now = new Date("2026-12-20T08:00:00.000Z");
    const retries: Array<{ count: number; delay: number }> = [];
    const failures: string[] = [];
    const repository: MessageWorkerRepository = {
      async claimDueMessages() {
        return [createMessage(retries.length)];
      },
      async markCancelled() {},
      async scheduleRetry(_id, count, next, _error) {
        retries.push({
          count,
          delay: next.getTime() - now.getTime(),
        });
      },
      async markFailed(_messageId, _appointmentId, error) {
        failures.push(error);
      },
    };
    const worker = createMessageWorker(
      repository,
      {
        async dispatch() {
          return {
            status: "retryable-failure",
            error: "provider unavailable",
          };
        },
      },
      () => now,
    );

    await worker.runOnce();
    await worker.runOnce();
    await worker.runOnce();
    await worker.runOnce();

    expect(retries).toEqual([
      { count: 1, delay: 60_000 },
      { count: 2, delay: 300_000 },
      { count: 3, delay: 900_000 },
    ]);
    expect(failures).toEqual(["provider unavailable"]);
  });
});
