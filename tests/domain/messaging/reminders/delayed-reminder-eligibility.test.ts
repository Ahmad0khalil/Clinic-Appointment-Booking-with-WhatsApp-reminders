import { describe, expect, it } from "vitest";

import { AppointmentStatus, MessageStatus } from "../../../../src/generated/prisma/client";
import { createReminderService } from "../../../../src/domain/messaging/reminders/reminder-service";
import type { PatientConsentRepository } from "../../../../src/domain/consent/types";

describe("delayed reminder eligibility", () => {
  it("dispatches only before start, for active consented appointments, and before success", async () => {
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
      async enqueue() {
        throw new Error("Not used.");
      },
    };
    const service = createReminderService(
      enqueueService,
      consentRepository,
      { async cancelPendingReminders() {} },
      () => new Date("2026-12-20T08:00:00.000Z"),
    );
    const appointment = {
      id: "appointment-1",
      patientId: "patient-1",
      startsAt: new Date("2026-12-20T09:00:00.000Z"),
      status: AppointmentStatus.Booked,
    };

    await expect(
      service.delayedEligibility(appointment, {
        appointmentId: "appointment-1",
        appointmentStartAt: appointment.startsAt,
        status: MessageStatus.Queued,
        attemptCount: 2,
      }),
    ).resolves.toBe(true);

    await expect(
      service.delayedEligibility(appointment, {
        appointmentId: "appointment-1",
        appointmentStartAt: appointment.startsAt,
        status: MessageStatus.Sent,
        attemptCount: 1,
      }),
    ).resolves.toBe(false);
  });

  it("does not dispatch after appointment start or for cancelled appointments", async () => {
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
    const service = createReminderService(
      {
        async enqueue() {
          throw new Error("Not used.");
        },
      },
      consentRepository,
      { async cancelPendingReminders() {} },
      () => new Date("2026-12-20T09:00:00.001Z"),
    );
    const reminder = {
      appointmentId: "appointment-1",
      appointmentStartAt: new Date("2026-12-20T09:00:00.000Z"),
      status: MessageStatus.Queued,
      attemptCount: 0,
    };

    await expect(
      service.delayedEligibility(
        {
          id: "appointment-1",
          patientId: "patient-1",
          startsAt: reminder.appointmentStartAt,
          status: AppointmentStatus.Booked,
        },
        reminder,
      ),
    ).resolves.toBe(false);
    await expect(
      service.delayedEligibility(
        {
          id: "appointment-1",
          patientId: "patient-1",
          startsAt: reminder.appointmentStartAt,
          status: AppointmentStatus.Cancelled,
        },
        reminder,
      ),
    ).resolves.toBe(false);
  });
});
