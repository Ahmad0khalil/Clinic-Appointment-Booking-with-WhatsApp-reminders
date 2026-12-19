import {
  MessageStatus,
  MessageType,
  type PrismaClient,
} from "../generated/prisma/client";
import type { MessageLogRepository } from "../domain/messaging/message-types";
import { prisma } from "./client";
import type { QueuedMessageInput } from "../domain/messaging/message-types";

type MessageLogPrismaClient = Pick<PrismaClient, "messageLog">;

export function createMessageLogRepository(
  client: MessageLogPrismaClient,
): MessageLogRepository {
  return {
    async upsertQueued(input: QueuedMessageInput) {
      return client.messageLog.upsert({
        where: {
          appointmentId_messageType_appointmentStartAt: {
            appointmentId: input.appointmentId,
            messageType: input.messageType,
            appointmentStartAt: input.appointmentStartAt,
          },
        },
        create: {
          ...input,
          status: MessageStatus.Queued,
          nextAttemptAt: input.nextAttemptAt ?? null,
        },
        update: {},
        select: {
          id: true,
          appointmentId: true,
          messageType: true,
          appointmentStartAt: true,
          language: true,
          renderedText: true,
          status: true,
          attemptCount: true,
          nextAttemptAt: true,
          providerReference: true,
          lastError: true,
          createdAt: true,
        },
      });
    },
    async cancelPendingReminders(appointmentId) {
      await client.messageLog.updateMany({
        where: {
          appointmentId,
          messageType: MessageType.Reminder,
          status: "Queued",
        },
        data: {
          status: MessageStatus.Cancelled,
          nextAttemptAt: null,
        },
      });
    },

    async markSent(id, providerReference) {
      await client.messageLog.update({
        where: { id },
        data: {
          status: MessageStatus.Sent,
          providerReference,
          lastError: null,
        },
      });
    },

    async listForStaff() {
      return client.messageLog.findMany({
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          appointmentId: true,
          messageType: true,
          appointmentStartAt: true,
          language: true,
          renderedText: true,
          status: true,
          attemptCount: true,
          nextAttemptAt: true,
          providerReference: true,
          lastError: true,
          createdAt: true,
        },
      });
    },
  };
}

export const messageLogRepository = createMessageLogRepository(prisma);
