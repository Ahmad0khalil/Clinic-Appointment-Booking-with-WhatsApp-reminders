import { describe, expect, it } from "vitest";

import { createMessageWorker, type MessageWorkerRepository } from "../../../src/workers/message-worker";

describe("permanent message failure", () => {
  it("skips retries, marks Failed, and flags the appointment", async () => {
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
            attemptCount: 0,
          },
        ];
      },
      async markCancelled() {},
      async scheduleRetry() {
        throw new Error("Permanent failures must not retry.");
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
            status: "permanent-failure",
            error: "invalid number",
          };
        },
      },
    );

    await expect(worker.runOnce()).resolves.toHaveLength(1);
    expect(failed).toEqual(["message-1:invalid number"]);
    expect(flagged).toEqual(["appointment-1"]);
  });
});
