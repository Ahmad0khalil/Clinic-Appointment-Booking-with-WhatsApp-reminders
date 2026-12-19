import { describe, expect, it, vi } from "vitest";

import { Language, MessageStatus, MessageType } from "../../../src/generated/prisma/client";
import { createMessageEnqueueService } from "../../../src/domain/messaging/message-enqueue-service";
import type { PatientConsentRepository } from "../../../src/domain/consent/types";
import type { MessageLogRepository } from "../../../src/domain/messaging/message-types";

describe("booking provider outage", () => {
  it("allows booking confirmation enqueue to succeed while provider dispatch is unavailable", async () => {
    const consentRepository: PatientConsentRepository = {
      async recordConsent() {},
      async markOptedOut() {},
      async getMessagingConsent() {
        return {
          consentAt: new Date("2026-12-18T10:00:00.000Z"),
          consentSource: "web",
          consentRecordedById: null,
          optedOutAt: null,
        };
      },
    };
    const upsertQueued = vi.fn(async (input: any) => ({
      ...input,
      id: "message-1",
      status: MessageStatus.Queued,
      attemptCount: 0,
      nextAttemptAt: null,
      providerReference: null,
      lastError: null,
      createdAt: new Date("2026-12-18T10:00:00.000Z"),
    }));
    const messageRepository: MessageLogRepository = {
      upsertQueued: upsertQueued,
      async cancelPendingReminders() {},
      async markSent() {},
      async listForStaff() {
        return [];
      },
    };
    const enqueue = createMessageEnqueueService(
      messageRepository,
      consentRepository,
    );

    await expect(
      enqueue.enqueue({
        appointmentId: "appointment-1",
        patientId: "patient-1",
        messageType: MessageType.BookingConfirmation,
        appointmentStartAt: new Date("2026-12-20T09:00:00.000Z"),
        language: Language.English,
        variables: {
          patient_name: "Patient",
          doctor_name: "Doctor",
          clinic_name: "Clinic",
          date: "20 December",
          time: "09:00",
          cancel_link: "https://clinic.test/cancel",
          confirm_link: "https://clinic.test/confirm",
        },
      }),
    ).resolves.toMatchObject({ status: "enqueued" });
    expect(upsertQueued).toHaveBeenCalledTimes(1);
  });
});
