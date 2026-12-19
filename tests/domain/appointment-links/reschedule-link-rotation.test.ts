import { describe, expect, it } from "vitest";

import { AppointmentStatus } from "../../../src/generated/prisma/client";
import {
  createAppointmentLinkService,
  type AppointmentLinkRepository,
  type AppointmentLinkTokenRecord,
} from "../../../src/domain/appointment-links/appointment-link-service";

describe("reschedule link rotation", () => {
  it("revokes old cancel and confirm tokens and issues replacements", async () => {
    const records: AppointmentLinkTokenRecord[] = [];
    const repository: AppointmentLinkRepository = {
      async createTokens(tokens) {
        for (const token of tokens) {
          records.push({
            ...token,
            revokedAt: null,
            appointment: {
              status: AppointmentStatus.Booked,
              startsAt: new Date("2026-12-20T06:00:00.000Z"),
              endsAt: new Date("2026-12-20T06:20:00.000Z"),
            },
          });
        }
      },
      async replaceTokens(appointmentId, revokedAt, tokens) {
        for (let index = 0; index < records.length; index += 1) {
          if (records[index]?.appointmentId === appointmentId) {
            records[index] = { ...records[index]!, revokedAt };
          }
        }
        for (const token of tokens) {
          records.push({
            ...token,
            revokedAt: null,
            appointment: {
              status: AppointmentStatus.Booked,
              startsAt: new Date("2026-12-21T06:00:00.000Z"),
              endsAt: new Date("2026-12-21T06:20:00.000Z"),
            },
          });
        }
      },
      async findTokenByHash(tokenHash) {
        return records.find((record) => record.tokenHash === tokenHash) ?? null;
      },
    };
    const service = createAppointmentLinkService(
      repository,
      () => new Date("2026-12-18T10:00:00.000Z"),
    );
    const oldTokens = await service.issueTokens("appointment-1");

    const newTokens = await service.rotateTokens("appointment-1");

    await expect(service.resolveToken(oldTokens.cancelToken)).resolves.toBeNull();
    await expect(service.resolveToken(oldTokens.confirmToken)).resolves.toBeNull();
    await expect(service.resolveToken(newTokens.cancelToken)).resolves.not.toBeNull();
    await expect(service.resolveToken(newTokens.confirmToken)).resolves.not.toBeNull();
  });
});
