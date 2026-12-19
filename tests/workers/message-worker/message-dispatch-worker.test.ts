import { describe, expect, it, vi } from "vitest";

import { Language, MessageType } from "../../../src/generated/prisma/client";
import {
  createMessageWorker,
  handleInboundPatientReply,
  type MessageWorkerRepository,
  type WorkerMessage,
} from "../../../src/workers/message-worker";

function createDueMessage(): WorkerMessage {
  const appointmentStartAt = new Date("2026-12-20T09:00:00.000Z");
  return {
    messageLogId: "message-1",
    appointmentId: "appointment-1",
    messageType: MessageType.Reminder,
    appointmentStartAt,
    destinationPhoneE164: "+963944123456",
    language: Language.English,
    renderedText: "Reminder",
    idempotencyKey:
      "appointment-1|Reminder|2026-12-20T09:00:00.000Z",
    patientId: "patient-1",
    attemptCount: 0,
  };
}

describe("message dispatch worker", () => {
  it("claims due rows once locally and hands them to the provider", async () => {
    const message = createDueMessage();
    let claimed = 1;
    const repository: MessageWorkerRepository = {
      async claimDueMessages() {
        if (claimed === 0) return [];
        claimed = 0;
        return [message];
      },
      async markCancelled() {},
      async scheduleRetry() {},
      async markFailed() {},
    };
    const dispatch = vi.fn(async () => ({
      status: "sent" as const,
      providerReference: "mock:message-1",
    }));

    const worker = createMessageWorker(
      repository,
      { dispatch },
      () => new Date("2026-12-20T08:00:00.000Z"),
    );

    await expect(worker.runOnce()).resolves.toEqual([
      { status: "sent", providerReference: "mock:message-1" },
    ]);
    await expect(worker.runOnce()).resolves.toEqual([]);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it("does not process inbound patient replies in the MVP", () => {
    expect(handleInboundPatientReply()).toBe(false);
  });
});
