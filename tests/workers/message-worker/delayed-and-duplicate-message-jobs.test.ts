import { describe, expect, it } from "vitest";

import { createMessageWorker } from "../../../src/workers/message-worker";
import { Language, MessageType } from "../../../src/generated/prisma/client";

describe("delayed and duplicate message jobs", () => {
  it("delays a job until due and repeated worker runs do not duplicate it", async () => {
    const now = new Date("2026-12-20T08:00:00.000Z");
    let status: "Queued" | "Sending" | "Sent" = "Queued";
    let dispatchCount = 0;
    const repository = {
      async claimDueMessages() {
        if (now.getTime() < new Date("2026-12-20T09:00:00.000Z").getTime()) {
          return [];
        }
        if (status !== "Queued") return [];
        status = "Sending";
        return [
          {
            messageLogId: "message-1",
            appointmentId: "appointment-1",
            messageType: MessageType.Reminder,
            appointmentStartAt: new Date("2026-12-20T09:00:00.000Z"),
            destinationPhoneE164: "+963944123456",
            language: Language.English,
            renderedText: "Reminder",
            idempotencyKey:
              "appointment-1|Reminder|2026-12-20T09:00:00.000Z",
            patientId: "patient-1",
            attemptCount: 0,
          },
        ];
      },
      async markCancelled() {},
      async scheduleRetry() {},
      async markFailed() {},
    };
    const dispatcher = {
      async dispatch() {
        dispatchCount += 1;
        status = "Sent";
        return { status: "sent" as const, providerReference: "mock:1" };
      },
    };

    const worker = createMessageWorker(repository, dispatcher, () => now);
    await expect(worker.runOnce()).resolves.toEqual([]);
    expect(dispatchCount).toBe(0);

    now.setTime(new Date("2026-12-20T09:00:00.000Z").getTime());
    await expect(worker.runOnce()).resolves.toHaveLength(1);
    await expect(worker.runOnce()).resolves.toEqual([]);
    expect(dispatchCount).toBe(1);
  });
});
