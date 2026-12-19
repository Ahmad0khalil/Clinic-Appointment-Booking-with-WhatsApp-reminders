import { messageEnqueueService } from "../messaging-runtime";
import { patientConsentRepository } from "../../patients/patient-consent-repository";
import { messageLogRepository } from "../../../db/message-log-repository";
import { createReminderService } from "./reminder-service";

export const reminderService = createReminderService(
  messageEnqueueService,
  patientConsentRepository,
  {
    async cancelPendingReminders(appointmentId) {
      await messageLogRepository.cancelPendingReminders(appointmentId);
    },
  },
);
