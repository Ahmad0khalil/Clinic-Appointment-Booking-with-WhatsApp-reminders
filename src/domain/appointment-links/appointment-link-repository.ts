import type { Prisma, PrismaClient } from "../../generated/prisma/client";
import { prisma } from "../../db/client";
import type { AppointmentLinkRepository } from "./appointment-link-service";

type AppointmentLinkPrismaClient = Pick<
  Prisma.TransactionClient,
  "appointmentLinkToken"
> &
  Partial<Pick<PrismaClient, "$transaction">>;

export function createAppointmentLinkRepository(
  client: AppointmentLinkPrismaClient,
): AppointmentLinkRepository {
  return {
    async createTokens(tokens) {
      await client.appointmentLinkToken.createMany({ data: [...tokens] });
    },

    async replaceTokens(appointmentId, revokedAt, tokens) {
      if (client.$transaction) {
        await client.$transaction(async (transaction) => {
          await transaction.appointmentLinkToken.updateMany({
            where: { appointmentId, revokedAt: null },
            data: { revokedAt },
          });
          await transaction.appointmentLinkToken.createMany({ data: [...tokens] });
        });
        return;
      }

      await client.appointmentLinkToken.updateMany({
        where: { appointmentId, revokedAt: null },
        data: { revokedAt },
      });
      await client.appointmentLinkToken.createMany({ data: [...tokens] });
    },

    async findTokenByHash(tokenHash) {
      return client.appointmentLinkToken.findUnique({
        where: { tokenHash },
        select: {
          appointmentId: true,
          action: true,
          tokenHash: true,
          revokedAt: true,
          appointment: {
            select: {
              status: true,
              startsAt: true,
              endsAt: true,
            },
          },
        },
      });
    },
  };
}

export const appointmentLinkRepository =
  createAppointmentLinkRepository(prisma);
