import { appointmentLinkRepository } from "./appointment-link-repository";
import { createAppointmentLinkService } from "./appointment-link-service";

export const appointmentLinkService = createAppointmentLinkService(
  appointmentLinkRepository,
);
