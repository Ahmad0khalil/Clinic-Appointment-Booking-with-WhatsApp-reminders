import { describe, expect, it, vi } from "vitest";

import { createMessageDispatchService } from "../../../src/domain/messaging/message-dispatch-service";
import { Language, MessageType } from "../../../src/generated/prisma/client";

describe("provider at-least-once integration", () => {
  it("reuses the same idempotency key when an acknowledgement is lost", async () => {
    const provider = {
      send: vi.fn(async (_message: { idempotencyKey: string }) => ({
        status: "accepted" as const,
        providerReference: "mock:message-1",
      })),
    };
    const dispatch = createMessageDispatchService(
      { markSent: vi.fn(async () => undefined) },
      {
        async handoffIfEligible(_patientId, handoff) {
          await handoff();
          return true;
        },
      },
      provider,
    );
    const message = {
      messageLogId: "message-1",
      appointmentId: "appointment-1",
      messageType: MessageType.Reminder,
      appointmentStartAt: new Date("2026-12-20T09:00:00.000Z"),
      destinationPhoneE164: "+963944123456",
      language: Language.English,
      renderedText: "Reminder",
      idempotencyKey: "appointment-1|Reminder|2026-12-20T09:00:00.000Z",
      patientId: "patient-1",
    };

    await dispatch.dispatch(message);
    await dispatch.dispatch(message);
    expect(provider.send).toHaveBeenCalledTimes(2);
    expect(provider.send.mock.calls[0]?.[0].idempotencyKey).toBe(
      provider.send.mock.calls[1]?.[0].idempotencyKey,
    );
  });
});
