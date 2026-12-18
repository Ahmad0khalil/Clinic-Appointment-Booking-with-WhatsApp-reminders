import { messageLogRepository } from "../../db/message-log-repository";
import { patientConsentRepository } from "../patients/patient-consent-repository";
import { patientConsentService } from "../consent/consent-runtime";
import { createMessageDispatchService } from "./message-dispatch-service";
import { createMessageEnqueueService } from "./message-enqueue-service";
import { createMockMessagingProvider } from "../../providers/messaging/mock-messaging-provider";

export const messageEnqueueService = createMessageEnqueueService(
  messageLogRepository,
  patientConsentRepository,
);

export const messageDispatchService = createMessageDispatchService(
  messageLogRepository,
  patientConsentService,
  createMockMessagingProvider(),
);
