import { patientConsentRepository } from "../patients/patient-consent-repository";
import { createPatientConsentService } from "./consent-service";

export const patientConsentService = createPatientConsentService(
  patientConsentRepository,
);
