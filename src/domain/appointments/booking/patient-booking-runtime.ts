import { patientBookingRepository } from "../../../db/patient-booking-repository";
import { createPatientBookingService } from "./patient-booking-service";

export const patientBookingService = createPatientBookingService(
  patientBookingRepository,
  process.env.PUBLIC_APP_URL,
);
