import { describe, expect, it } from "vitest";

import { Language, MessageStatus, MessageType } from "../../../src/generated/prisma/client";
import type {
  PatientConsentRepository,
  PatientMessagingConsent,
} from "../../../src/domain/consent/types";
import {
  createMessageEnqueueService,
  getMessageIdempotencyKey,
} from "../../../src/domain/messaging/message-enqueue-service";
import type {
  MessageLogEntry,
  MessageLogRepository,
  QueuedMessageInput,
} from "../../../src/domain/messaging/message-types";

const appointmentStartAt = new Date("2026-12-20T09:00:00.000Z");
const patientId = "patient-1";

function createConsentRepository(
  consent: PatientMessagingConsent | null = {
    consentAt: new Date("2026-12-18T10:00:00.000Z"),
    consentSource: "web",
    consentRecordedById: null,
    optedOutAt: null,
  },
): PatientConsentRepository {
  return {
    async recordConsent() {},
    async markOptedOut() {},
    async getMessagingConsent() {
      return consent;
    },
  };
}

function createMemoryMessageRepository() {
  const messages = new Map<string, MessageLogEntry>();
  const repository: MessageLogRepository = {
    async upsertQueued(input: QueuedMessageInput) {
      const key = getMessageIdempotencyKey(
        input.appointmentId,
        input.messageType,
        input.appointmentStartAt,
      );
      const existing = messages.get(key);
      if (existing) {
        return existing;
      }

      const message: MessageLogEntry = {
        ...input,
        id: `message-${messages.size + 1}`,
        status: MessageStatus.Queued,
        attemptCount: 0,
        nextAttemptAt: null,
        providerReference: null,
        lastError: null,
        createdAt: new Date("2026-12-18T10:00:00.000Z"),
      };
      messages.set(key, message);
      return message;
    },
    async cancelPendingReminders(appointmentId) {
      for (const [key, message] of messages) {
        if (
          message.appointmentId === appointmentId &&
          message.messageType === MessageType.Reminder &&
          message.status === MessageStatus.Queued
        ) {
          messages.set(key, {
            ...message,
            status: MessageStatus.Cancelled,
            nextAttemptAt: null,
          });
        }
      }
    },
    async markSent(id, providerReference) {
      for (const [key, message] of messages) {
        if (message.id === id) {
          messages.set(key, {
            ...message,
            status: MessageStatus.Sent,
            providerReference,
          });
        }
      }
    },
    async listForStaff() {
      return [...messages.values()];
    },
  };

  return { repository, messages };
}

const variables = {
  patient_name: "Lina",
  doctor_name: "Sami",
  date: "20 December",
  time: "09:00",
  clinic_name: "Clinic",
  cancel_link: "https://clinic.test/cancel",
  confirm_link: "https://clinic.test/confirm",
  booking_link: "https://clinic.test/book",
  new_date: "21 December",
  new_time: "10:00",
};

describe("message enqueue contract", () => {
  it("enqueues booking, cancellation, and reschedule messages using the BR-9 key", async () => {
    const { repository, messages } = createMemoryMessageRepository();
    const service = createMessageEnqueueService(
      repository,
      createConsentRepository(),
    );
    const types = [
      MessageType.BookingConfirmation,
      MessageType.Cancellation,
      MessageType.Reschedule,
    ];

    for (const [index, messageType] of types.entries()) {
      const result = await service.enqueue({
        appointmentId: `appointment-${index + 1}`,
        patientId,
        messageType,
        appointmentStartAt,
        language: Language.English,
        variables,
      });
      expect(result.status).toBe("enqueued");
      if (result.status === "enqueued") {
        expect(result.idempotencyKey).toBe(
          getMessageIdempotencyKey(
            `appointment-${index + 1}`,
            messageType,
            appointmentStartAt,
          ),
        );
      }
    }

    expect([...messages.values()].map(({ messageType }) => messageType)).toEqual(
      types,
    );
  });

  it("returns the existing log entry when the same BR-9 key is enqueued twice", async () => {
    const { repository, messages } = createMemoryMessageRepository();
    const service = createMessageEnqueueService(
      repository,
      createConsentRepository(),
    );
    const input = {
      appointmentId: "appointment-duplicate",
      patientId,
      messageType: MessageType.BookingConfirmation,
      appointmentStartAt,
      language: Language.English,
      variables,
    };

    const first = await service.enqueue(input);
    const second = await service.enqueue(input);
    expect(first).toMatchObject({ status: "enqueued" });
    expect(second).toMatchObject({ status: "enqueued" });
    if (first.status === "enqueued" && second.status === "enqueued") {
      expect(second.message.id).toBe(first.message.id);
      expect(second.idempotencyKey).toBe(first.idempotencyKey);
    }
    expect(messages.size).toBe(1);
  });

  it("does not enqueue a message without consent or after opt-out", async () => {
    const { repository, messages } = createMemoryMessageRepository();
    const noConsent = createMessageEnqueueService(
      repository,
      createConsentRepository({
        consentAt: null,
        consentSource: null,
        consentRecordedById: null,
        optedOutAt: null,
      }),
    );
    const optedOut = createMessageEnqueueService(
      repository,
      createConsentRepository({
        consentAt: new Date("2026-12-18T10:00:00.000Z"),
        consentSource: "web",
        consentRecordedById: null,
        optedOutAt: new Date("2026-12-18T11:00:00.000Z"),
      }),
    );
    const input = {
      appointmentId: "appointment-1",
      patientId,
      messageType: MessageType.BookingConfirmation,
      appointmentStartAt,
      language: Language.English,
      variables,
    };

    await expect(noConsent.enqueue(input)).resolves.toEqual({
      status: "skipped",
      reason: "no-consent",
    });
    await expect(optedOut.enqueue(input)).resolves.toEqual({
      status: "skipped",
      reason: "opted-out",
    });
    expect(messages.size).toBe(0);
  });
});
