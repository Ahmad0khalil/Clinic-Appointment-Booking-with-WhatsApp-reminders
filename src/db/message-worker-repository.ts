import {
  MessageStatus,
  type PrismaClient,
} from "../generated/prisma/client";
import { prisma } from "./client";
import { getMessageIdempotencyKey } from "../domain/messaging/message-enqueue-service";
import type {
  MessageWorkerRepository,
  WorkerMessage,
} from "../workers/message-worker";

type MessageWorkerPrismaClient = Pick<
  PrismaClient,
  "messageLog"
>;

export function createMessageWorkerRepository(
  client: MessageWorkerPrismaClient,
): MessageWorkerRepository {
  return {
    async claimDueMessages(now) {
      const due = await client.messageLog.findMany({
        where: {
          status: MessageStatus.Queued,
          OR: [
            { nextAttemptAt: null },
            { nextAttemptAt: { lte: now } },
          ],
        },
        select: {
          id: true,
          appointmentId: true,
          messageType: true,
          appointmentStartAt: true,
          language: true,
          renderedText: true,
          appointment: {
            select: {
              patientId: true,
              patient: { select: { phoneE164: true } },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      });

      const claimed: WorkerMessage[] = [];
      for (const row of due) {
        const result = await client.messageLog.updateMany({
          where: {
            id: row.id,
            status: MessageStatus.Queued,
            OR: [
              { nextAttemptAt: null },
              { nextAttemptAt: { lte: now } },
            ],
          },
          data: { status: MessageStatus.Sending },
        });
        if (result.count === 1) {
          claimed.push({
            messageLogId: row.id,
            appointmentId: row.appointmentId,
            messageType: row.messageType,
            appointmentStartAt: row.appointmentStartAt,
            destinationPhoneE164: row.appointment.patient.phoneE164,
            language: row.language,
            renderedText: row.renderedText,
            idempotencyKey: getMessageIdempotencyKey(
              row.appointmentId,
              row.messageType,
              row.appointmentStartAt,
            ),
            patientId: row.appointment.patientId,
          });
        }
      }
      return claimed;
    },
    async markCancelled(messageLogId) {
      await client.messageLog.update({
        where: { id: messageLogId },
        data: {
          status: MessageStatus.Cancelled,
          nextAttemptAt: null,
        },
      });
    },
  };
}

export const messageWorkerRepository =
  createMessageWorkerRepository(prisma);
