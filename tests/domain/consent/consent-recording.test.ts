import { describe, expect, it } from "vitest";

import { createPatientConsentService } from "../../../src/domain/consent/consent-service";
import type {
  PatientConsentRepository,
  PatientMessagingConsent,
} from "../../../src/domain/consent/types";

describe("patient consent recording", () => {
  it("records consent timestamp, source, and staff identity when applicable", async () => {
    let now = new Date("2026-12-18T10:00:00.000Z");
    const records = new Map<string, PatientMessagingConsent>();
    const repository: PatientConsentRepository = {
      async recordConsent(patientId, consent) {
        records.set(patientId, {
          consentAt: consent.consentAt,
          consentSource: consent.source,
          consentRecordedById: consent.recordedByStaffId,
          optedOutAt: null,
        });
      },
      async markOptedOut(patientId, optedOutAt) {
        const existing = records.get(patientId);
        records.set(patientId, {
          consentAt: existing?.consentAt ?? null,
          consentSource: existing?.consentSource ?? null,
          consentRecordedById: existing?.consentRecordedById ?? null,
          optedOutAt,
        });
      },
      async getMessagingConsent(patientId) {
        return records.get(patientId) ?? null;
      },
    };
    const service = createPatientConsentService(repository, () => now);

    await service.recordConsent("patient-web", "web");
    expect(records.get("patient-web")).toEqual({
      consentAt: now,
      consentSource: "web",
      consentRecordedById: null,
      optedOutAt: null,
    });

    now = new Date("2026-12-18T10:05:00.000Z");
    await service.recordConsent("patient-staff", "staff", "staff-1");
    expect(records.get("patient-staff")).toEqual({
      consentAt: now,
      consentSource: "staff",
      consentRecordedById: "staff-1",
      optedOutAt: null,
    });
  });

  it("requires a staff identity for staff-recorded consent", async () => {
    const repository: PatientConsentRepository = {
      async recordConsent() {},
      async markOptedOut() {},
      async getMessagingConsent() {
        return null;
      },
    };
    const service = createPatientConsentService(repository);

    await expect(
      service.recordConsent("patient-1", "staff"),
    ).rejects.toThrow("Staff-recorded consent requires a staff ID.");
  });
});
