import type {
  ConsentSource,
  PatientConsentRepository,
  PatientMessagingConsent,
} from "./types";

export class PatientNotFoundError extends Error {
  constructor() {
    super("Patient was not found.");
    this.name = "PatientNotFoundError";
  }
}

export function isEligibleForWhatsApp(
  consent: PatientMessagingConsent,
) {
  if (
    consent.optedOutAt !== null ||
    consent.consentAt === null ||
    consent.consentSource === null
  ) {
    return false;
  }

  if (consent.consentSource === "web") {
    return consent.consentRecordedById === null;
  }

  return consent.consentRecordedById !== null;
}

export function createPatientConsentService(
  repository: PatientConsentRepository,
  clock: () => Date = () => new Date(),
) {
  return {
    async recordConsent(
      patientId: string,
      source: ConsentSource,
      recordedByStaffId?: string,
    ) {
      if (!patientId.trim()) {
        throw new TypeError("A patient ID is required.");
      }
      if (source === "staff" && !recordedByStaffId?.trim()) {
        throw new TypeError("Staff-recorded consent requires a staff ID.");
      }
      if (source === "web" && recordedByStaffId !== undefined) {
        throw new TypeError("Web consent cannot have a recording staff ID.");
      }

      await repository.recordConsent(patientId, {
        consentAt: clock(),
        source,
        recordedByStaffId: source === "staff" ? recordedByStaffId! : null,
      });
    },

    async optOutPatient(patientId: string) {
      if (!patientId.trim()) {
        throw new TypeError("A patient ID is required.");
      }
      await repository.markOptedOut(patientId, clock());
    },

    async handoffIfEligible(
      patientId: string,
      handoff: () => Promise<void>,
    ) {
      const consent = await repository.getMessagingConsent(patientId);
      if (!consent) {
        throw new PatientNotFoundError();
      }
      if (!isEligibleForWhatsApp(consent)) {
        return false;
      }

      await handoff();
      return true;
    },
  };
}
