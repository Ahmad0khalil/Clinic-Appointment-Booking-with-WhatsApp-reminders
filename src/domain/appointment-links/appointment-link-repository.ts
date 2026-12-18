import { prisma } from "../../db/client";
import type { AppointmentLinkRepository } from "./appointment-link-service";

export const appointmentLinkRepository: AppointmentLinkRepository = {
  async createTokens(tokens) {
    await prisma.appointmentLinkToken.createMany({ data: [...tokens] });
  },

  async replaceTokens(appointmentId, revokedAt, tokens) {
    await prisma.$transaction(async (transaction) => {
      await transaction.appointmentLinkToken.updateMany({
        where: { appointmentId, revokedAt: null },
        data: { revokedAt },
      });
      await transaction.appointmentLinkToken.createMany({ data: [...tokens] });
    });
  },

  async findTokenByHash(tokenHash) {
    return prisma.appointmentLinkToken.findUnique({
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
