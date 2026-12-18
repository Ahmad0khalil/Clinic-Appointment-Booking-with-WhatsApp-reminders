export type ConsentSource = "web" | "staff";

export interface PatientMessagingConsent {
  consentAt: Date | null;
  consentSource: ConsentSource | null;
  consentRecordedById: string | null;
  optedOutAt: Date | null;
}

export interface PatientConsentRepository {
  recordConsent(
    patientId: string,
    consent: {
      consentAt: Date;
      source: ConsentSource;
      recordedByStaffId: string | null;
    },
  ): Promise<void>;
  markOptedOut(patientId: string, optedOutAt: Date): Promise<void>;
  getMessagingConsent(patientId: string): Promise<PatientMessagingConsent | null>;
}
