import { describe, expect, it, vi } from "vitest";

import { createMessageDispatchService } from "../../../src/domain/messaging/message-dispatch-service";
import { Language, MessageType } from "../../../src/generated/prisma/client";

describe("message dispatch consent gate", () => {
  it("rechecks consent and opt-out before provider handoff", async () => {
    const provider = {
      send: vi.fn(async () => ({
        status: "accepted" as const,
        providerReference: "mock:message-1",
      })),
    };
    const markSent = vi.fn(async () => undefined);
    const dispatch = createMessageDispatchService(
      { markSent },
      {
        async handoffIfEligible(_patientId, handoff) {
          await handoff();
          return true;
        },
      },
      provider,
    );
    const result = await dispatch.dispatch({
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
    });

    expect(result.status).toBe("sent");
    expect(provider.send).toHaveBeenCalledTimes(1);
    expect(markSent).toHaveBeenCalledWith(
      "message-1",
      "mock:message-1",
    );
  });

  it("skips provider handoff after consent or opt-out revocation", async () => {
    const provider = {
      send: vi.fn(async () => ({
        status: "accepted" as const,
      })),
    };
    const dispatch = createMessageDispatchService(
      { markSent: vi.fn(async () => undefined) },
      {
        async handoffIfEligible() {
          return false;
        },
      },
      provider,
    );

    await expect(
      dispatch.dispatch({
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
      }),
    ).resolves.toEqual({ status: "skipped" });
    expect(provider.send).not.toHaveBeenCalled();
  });
});
