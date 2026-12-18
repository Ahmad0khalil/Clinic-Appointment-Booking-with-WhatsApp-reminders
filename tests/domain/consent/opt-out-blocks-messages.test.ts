import { describe, expect, it, vi } from "vitest";

import { createPatientConsentService } from "../../../src/domain/consent/consent-service";
import type {
  PatientConsentRepository,
  PatientMessagingConsent,
} from "../../../src/domain/consent/types";

describe("WhatsApp opt-out", () => {
  it("does not hand off messages when the patient has opted out", async () => {
    const consent: PatientMessagingConsent = {
      consentAt: new Date("2026-12-18T09:00:00.000Z"),
      consentSource: "web",
      consentRecordedById: null,
      optedOutAt: new Date("2026-12-18T10:00:00.000Z"),
    };
    const repository: PatientConsentRepository = {
      async recordConsent() {},
      async markOptedOut() {},
      async getMessagingConsent() {
        return consent;
      },
    };
    const service = createPatientConsentService(repository);
    const handoff = vi.fn(async () => undefined);

    await expect(
      service.handoffIfEligible("patient-1", handoff),
    ).resolves.toBe(false);
    expect(handoff).not.toHaveBeenCalled();
  });

  it("does not hand off messages without recorded consent", async () => {
    const repository: PatientConsentRepository = {
      async recordConsent() {},
      async markOptedOut() {},
      async getMessagingConsent() {
        return {
          consentAt: null,
          consentSource: null,
          consentRecordedById: null,
          optedOutAt: null,
        };
      },
    };
    const service = createPatientConsentService(repository);
    const handoff = vi.fn(async () => undefined);

    await expect(
      service.handoffIfEligible("patient-1", handoff),
    ).resolves.toBe(false);
    expect(handoff).not.toHaveBeenCalled();
  });
});
