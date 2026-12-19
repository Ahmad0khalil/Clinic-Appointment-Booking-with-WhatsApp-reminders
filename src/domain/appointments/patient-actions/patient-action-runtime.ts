import { patientActionRepository } from "../../../db/patient-action-repository";
import { appointmentLinkService } from "../../appointment-links/appointment-link-runtime";
import { createPatientActionService } from "./patient-action-service";

export const patientActionService = createPatientActionService(
  patientActionRepository,
  appointmentLinkService,
  process.env.PUBLIC_APP_URL,
);
