import { describe, expect, it } from "vitest";

import {
  AppointmentStatus,
  Language,
  MessageStatus,
  MessageType,
} from "../../../../src/generated/prisma/client";
import { createReminderService } from "../../../../src/domain/messaging/reminders/reminder-service";
import type {
  PatientConsentRepository,
  PatientMessagingConsent,
} from "../../../../src/domain/consent/types";
import type {
  EnqueueMessageInput,
  EnqueueMessageResult,
} from "../../../../src/domain/messaging/message-enqueue-service";

describe("reminder eligibility and scheduling", () => {
  it("uses the configured lead time and skips inside-lead, inactive, or unconsented appointments", async () => {
    const now = new Date("2026-12-18T10:00:00.000Z");
    const fixture = createFixture(now, eligibleConsent());
    const future = createAppointment(
      new Date("2026-12-19T10:00:00.000Z"),
      AppointmentStatus.Booked,
    );

    await expect(fixture.service.schedule(future, 24 * 60)).resolves.toMatchObject({
      status: "enqueued",
    });
    expect(fixture.lastInput?.nextAttemptAt).toEqual(
      new Date("2026-12-18T10:00:00.000Z"),
    );

    const insideLead = createAppointment(
      new Date("2026-12-18T11:00:00.000Z"),
      AppointmentStatus.Confirmed,
    );
    await expect(
      fixture.service.schedule(insideLead, 24 * 60),
    ).resolves.toEqual({
      status: "skipped",
      reason: "no-consent",
    });

    const cancelled = createAppointment(
      new Date("2026-12-20T10:00:00.000Z"),
      AppointmentStatus.Cancelled,
    );
    await expect(
      fixture.service.schedule(cancelled, 24 * 60),
    ).resolves.toEqual({
      status: "skipped",
      reason: "no-consent",
    });

    fixture.setConsent({
      consentAt: null,
      consentSource: null,
      consentRecordedById: null,
      optedOutAt: null,
    });
    await expect(
      fixture.service.schedule(future, 24 * 60),
    ).resolves.toEqual({
      status: "skipped",
      reason: "no-consent",
    });
  });
});

function eligibleConsent(): PatientMessagingConsent {
  return {
    consentAt: new Date("2026-12-18T09:00:00.000Z"),
    consentSource: "web",
    consentRecordedById: null,
    optedOutAt: null,
  };
}

function createAppointment(
  startsAt: Date,
  status: typeof AppointmentStatus.Booked | typeof AppointmentStatus.Confirmed | typeof AppointmentStatus.Cancelled,
) {
  return {
    id: "appointment-1",
    patientId: "patient-1",
    startsAt,
    status,
    language: Language.English,
    patientName: "Patient",
    doctorName: "Doctor",
    clinicName: "Clinic",
    confirmLink: "https://clinic.test/confirm",
    cancelLink: "https://clinic.test/cancel",
    date: "20 December",
    time: "10:00",
  };
}

function createFixture(now: Date, initialConsent: PatientMessagingConsent) {
  let consent = initialConsent;
  let lastInput: EnqueueMessageInput | null = null;
  const consentRepository: PatientConsentRepository = {
    async recordConsent() {},
    async markOptedOut() {},
    async getMessagingConsent() {
      return consent;
    },
  };
  const enqueueService = {
    async enqueue(input: EnqueueMessageInput): Promise<EnqueueMessageResult> {
      lastInput = input;
      return {
        status: "enqueued",
        idempotencyKey: "appointment-1|Reminder|appointment-start",
        message: {
          ...input,
          id: "message-1",
          nextAttemptAt: input.nextAttemptAt ?? null,
          renderedText: "Reminder",
          status: MessageStatus.Queued,
          attemptCount: 0,
          providerReference: null,
          lastError: null,
          createdAt: now,
        },
      };
    },
  };
  const service = createReminderService(
    enqueueService,
    consentRepository,
    { async cancelPendingReminders() {} },
    () => now,
  );
  return {
    service,
    get lastInput() {
      return lastInput;
    },
    setConsent(value: PatientMessagingConsent) {
      consent = value;
    },
  };
}
