import { prisma } from "../../db/client";
import type { StaffAuthRepository } from "./staff-auth-service";

export const staffAuthRepository: StaffAuthRepository = {
  async findStaffByEmail(email) {
    return prisma.staffUser.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        role: true,
        doctorId: true,
        active: true,
        passwordHash: true,
      },
    });
  },

  async createSession(session) {
    await prisma.staffSession.create({ data: session });
  },

  async findSessionByTokenHash(tokenHash) {
    return prisma.staffSession.findUnique({
      where: { tokenHash },
      include: {
        staffUser: {
          select: {
            id: true,
            email: true,
            role: true,
            doctorId: true,
            active: true,
          },
        },
      },
    });
  },

  async updateSessionActivity(id, lastActivityAt, expiresAt) {
    const result = await prisma.staffSession.updateMany({
      where: {
        id,
        revokedAt: null,
        staffUser: { is: { active: true } },
      },
      data: { lastActivityAt, expiresAt },
    });
    return result.count === 1;
  },

  async revokeSession(id, revokedAt) {
    await prisma.staffSession.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt },
    });
  },
};
