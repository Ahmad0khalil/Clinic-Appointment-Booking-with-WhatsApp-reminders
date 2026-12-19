import { messageWorkerRepository } from "../db/message-worker-repository";
import { messageDispatchService } from "../domain/messaging/messaging-runtime";
import { createMessageWorker } from "./message-worker";

export const messageWorker = createMessageWorker(
  messageWorkerRepository,
  messageDispatchService,
);
