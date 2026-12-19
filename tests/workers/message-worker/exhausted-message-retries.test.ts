import { describe, expect, it } from "vitest";

import { createMessageWorker, type MessageWorkerRepository } from "../../../src/workers/message-worker";

describe("exhausted message retries", () => {
  it("marks Failed and flags the appointment after the third retry fails", async () => {
    const failed: string[] = [];
    const flagged: string[] = [];
    const repository: MessageWorkerRepository = {
      async claimDueMessages() {
        return [
          {
            messageLogId: "message-1",
            appointmentId: "appointment-1",
            messageType: "Reminder",
            appointmentStartAt: new Date("2026-12-20T09:00:00.000Z"),
            destinationPhoneE164: "+963944123456",
            language: "English",
            renderedText: "Reminder",
            idempotencyKey: "key",
            patientId: "patient-1",
            attemptCount: 3,
          },
        ];
      },
      async markCancelled() {},
      async scheduleRetry() {
        throw new Error("The fourth attempt is exhausted.");
      },
      async markFailed(messageId, appointmentId, error) {
        failed.push(`${messageId}:${error}`);
        flagged.push(appointmentId);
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
    );

    await expect(worker.runOnce()).resolves.toHaveLength(1);
    expect(failed).toEqual(["message-1:provider unavailable"]);
    expect(flagged).toEqual(["appointment-1"]);
  });
});
