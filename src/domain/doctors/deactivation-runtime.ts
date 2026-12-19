import { doctorDeactivationRepository } from "../../db/doctor-deactivation-repository";
import { createDoctorDeactivationService } from "./deactivation";

export const doctorDeactivationService = createDoctorDeactivationService(
  doctorDeactivationRepository,
);
