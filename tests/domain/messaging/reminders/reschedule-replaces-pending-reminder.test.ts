import { describe, expect, it } from "vitest";

import {
  AppointmentStatus,
  Language,
  MessageStatus,
} from "../../../../src/generated/prisma/client";
import { createReminderService } from "../../../../src/domain/messaging/reminders/reminder-service";
import type { PatientConsentRepository } from "../../../../src/domain/consent/types";

describe("reschedule replaces pending reminder", () => {
  it("cancels the old key and schedules a reminder for the new start key", async () => {
    const cancelled: string[] = [];
    let queuedInput: any;
    const consentRepository: PatientConsentRepository = {
      async recordConsent() {},
      async markOptedOut() {},
      async getMessagingConsent() {
        return {
          consentAt: new Date("2026-12-18T09:00:00.000Z"),
          consentSource: "web",
          consentRecordedById: null,
          optedOutAt: null,
        };
      },
    };
    const enqueueService = {
      async enqueue(input: any) {
        queuedInput = input;
        return {
          status: "enqueued" as const,
          idempotencyKey: "new-key",
          message: {
            ...input,
            id: "message-new",
            renderedText: "Reminder",
            status: MessageStatus.Queued,
            attemptCount: 0,
            providerReference: null,
            lastError: null,
            createdAt: new Date("2026-12-18T10:00:00.000Z"),
          },
        };
      },
    };
    const service = createReminderService(
      enqueueService,
      consentRepository,
      {
        async cancelPendingReminders(appointmentId) {
          cancelled.push(appointmentId);
        },
      },
      () => new Date("2026-12-18T10:00:00.000Z"),
    );

    await expect(
      service.replacePending(
        "appointment-1",
        {
          id: "appointment-1",
          patientId: "patient-1",
          startsAt: new Date("2026-12-20T10:00:00.000Z"),
          status: AppointmentStatus.Booked,
          language: Language.English,
          patientName: "Patient",
          doctorName: "Doctor",
          clinicName: "Clinic",
          confirmLink: "https://clinic.test/confirm",
          cancelLink: "https://clinic.test/cancel",
          date: "20 December",
          time: "10:00",
        },
        24 * 60,
      ),
    ).resolves.toMatchObject({ status: "enqueued" });
    expect(cancelled).toEqual(["appointment-1"]);
    expect(queuedInput.appointmentStartAt).toEqual(
      new Date("2026-12-20T10:00:00.000Z"),
    );
    expect(queuedInput.nextAttemptAt).toEqual(
      new Date("2026-12-19T10:00:00.000Z"),
    );
  });
});
