import { describe, expect, it } from "vitest";

import { createMessageWorker, MESSAGE_RETRY_DELAYS_MS } from "../../../src/workers/message-worker";

describe("messaging integration", () => {
  it("schedules 1 initial attempt plus 3 retry delays and flags exhausted failures", async () => {
    expect(MESSAGE_RETRY_DELAYS_MS).toEqual([60_000, 300_000, 900_000]);
    let flagged = false;
    const repository = {
      async claimDueMessages() {
        return [{
          messageLogId: "message-1",
          appointmentId: "appointment-1",
          messageType: "Reminder" as const,
          appointmentStartAt: new Date("2026-12-20T09:00:00.000Z"),
          destinationPhoneE164: "+963944123456",
          language: "English" as const,
          renderedText: "Reminder",
          idempotencyKey: "appointment-1|Reminder|2026-12-20T09:00:00.000Z",
          patientId: "patient-1",
          attemptCount: 3,
        }];
      },
      async markCancelled() {},
      async scheduleRetry() {
        throw new Error("No fourth retry.");
      },
      async markFailed() {
        flagged = true;
      },
    };
    const worker = createMessageWorker(repository, {
      async dispatch() {
        return { status: "retryable-failure" as const, error: "down" };
      },
    });
    await worker.runOnce();
    expect(flagged).toBe(true);
  });
});
