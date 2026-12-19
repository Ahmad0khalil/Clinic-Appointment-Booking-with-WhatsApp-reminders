import { describe, expect, it, vi } from "vitest";

import { Language, MessageStatus, MessageType } from "../../../src/generated/prisma/client";
import { createMessageDispatchService } from "../../../src/domain/messaging/message-dispatch-service";
import { createMockMessagingProvider } from "../../../src/providers/messaging/mock-messaging-provider";
import type { OutgoingMessage } from "../../../src/providers/messaging/messaging-provider";
import type { MessageLogEntry, MessageLogRepository } from "../../../src/domain/messaging/message-types";

describe("mock messaging provider", () => {
  it("logs rendered content, marks accepted handoff Sent, and leaves it available to staff", async () => {
    const message = createMessage();
    let status: MessageStatus = MessageStatus.Queued;
    let providerReference: string | null = null;
    const repository: MessageLogRepository = {
      async upsertQueued() {
        return message;
      },
      async cancelPendingReminders() {},
      async markSent(_id, reference) {
        status = MessageStatus.Sent;
        providerReference = reference;
      },
      async listForStaff() {
        return [{ ...message, status, providerReference }];
      },
    };
    const handoffIfEligible = vi.fn(
      async (_patientId: string, handoff: () => Promise<void>) => {
        await handoff();
        return true;
      },
    );
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const dispatch = createMessageDispatchService(
      repository,
      { handoffIfEligible },
      createMockMessagingProvider(),
    );

    try {
      await expect(
        dispatch.dispatch({ ...toOutgoingMessage(message), patientId: "patient-1" }),
      ).resolves.toEqual({
        status: "sent",
        providerReference: "mock:message-1",
      });
      expect(status).toBe(MessageStatus.Sent);
      expect(providerReference).toBe("mock:message-1");
      expect(consoleSpy).toHaveBeenCalledWith(message.renderedText);
      expect(consoleSpy.mock.calls[0]?.[0]).toContain("https://clinic.test/confirm");
      expect(consoleSpy.mock.calls[0]?.[0]).toContain("https://clinic.test/cancel");
      expect(consoleSpy.mock.calls[0]?.[0]).not.toContain("+963944123456");
      await expect(repository.listForStaff()).resolves.toMatchObject([
        { id: message.id, renderedText: message.renderedText, status: MessageStatus.Sent },
      ]);
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it("allows a fake provider and passes the idempotency key", async () => {
    const message = createMessage();
    const fakeProvider = {
      send: vi.fn(async () => ({
        status: "accepted" as const,
        providerReference: "fake-reference",
      })),
    };
    const repository: MessageLogRepository = {
      async upsertQueued() {
        return message;
      },
      async cancelPendingReminders() {},
      async markSent() {},
      async listForStaff() {
        return [];
      },
    };
    const dispatch = createMessageDispatchService(
      repository,
      {
        async handoffIfEligible(_patientId, handoff) {
          await handoff();
          return true;
        },
      },
      fakeProvider,
    );

    await dispatch.dispatch({
      ...toOutgoingMessage(message),
      patientId: "patient-1",
    });
    expect(fakeProvider.send).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: "appointment-1|Reminder|2026-12-20T09:00:00.000Z",
      }),
    );
  });

  it("does not call the provider after consent is revoked or the patient opts out", async () => {
    const message = createMessage();
    const provider = { send: vi.fn() };
    const repository: MessageLogRepository = {
      async upsertQueued() {
        return message;
      },
      async cancelPendingReminders() {},
      async markSent() {
        throw new Error("An ineligible message must not be marked sent.");
      },
      async listForStaff() {
        return [];
      },
    };
    const dispatch = createMessageDispatchService(
      repository,
      {
        async handoffIfEligible() {
          return false;
        },
      },
      provider,
    );

    await expect(
      dispatch.dispatch({ ...toOutgoingMessage(message), patientId: "patient-1" }),
    ).resolves.toEqual({ status: "skipped" });
    expect(provider.send).not.toHaveBeenCalled();
  });
});

function createMessage(): MessageLogEntry {
  return {
    id: "message-1",
    appointmentId: "appointment-1",
    messageType: MessageType.Reminder,
    appointmentStartAt: new Date("2026-12-20T09:00:00.000Z"),
    language: Language.English,
    renderedText:
      "Reminder: your appointment is at 09:00. To confirm: https://clinic.test/confirm. To cancel: https://clinic.test/cancel",
    status: MessageStatus.Queued,
    attemptCount: 0,
    nextAttemptAt: null,
    providerReference: null,
    lastError: null,
    createdAt: new Date("2026-12-18T10:00:00.000Z"),
  };
}

function toOutgoingMessage(message: MessageLogEntry): OutgoingMessage {
  return {
    messageLogId: message.id,
    appointmentId: message.appointmentId,
    messageType: message.messageType,
    appointmentStartAt: message.appointmentStartAt,
    destinationPhoneE164: "+963944123456",
    language: message.language,
    renderedText: message.renderedText,
    idempotencyKey: `${message.appointmentId}|${message.messageType}|${message.appointmentStartAt.toISOString()}`,
  };
}
