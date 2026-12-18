import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { AppointmentStatus, LinkAction } from "../../../src/generated/prisma/client";
import {
  createAppointmentLinkService,
  type AppointmentLinkRepository,
  type AppointmentLinkTokenRecord,
} from "../../../src/domain/appointment-links/appointment-link-service";

describe("invalid appointment link privacy", () => {
  it("returns no appointment information for invalid or expired tokens", async () => {
    const records: AppointmentLinkTokenRecord[] = [];
    let now = new Date("2026-12-18T12:00:00.000Z");
    const repository: AppointmentLinkRepository = {
      async createTokens() {},
      async replaceTokens() {},
      async findTokenByHash(tokenHash) {
        return records.find((record) => record.tokenHash === tokenHash) ?? null;
      },
    };
    const service = createAppointmentLinkService(repository, () => now);

    await expect(service.resolveToken("invalid")).resolves.toBeNull();

    const token = "A".repeat(43);
    const tokenHash = await hashTokenForTest(token);
    records.push({
      appointmentId: "appointment-secret",
      action: LinkAction.Cancel,
      tokenHash,
      revokedAt: null,
      appointment: {
        status: AppointmentStatus.Booked,
        startsAt: new Date("2026-12-18T10:00:00.000Z"),
        endsAt: new Date("2026-12-18T11:00:00.000Z"),
      },
    });

    now = new Date("2026-12-18T11:00:00.001Z");
    await expect(service.resolveToken(token)).resolves.toBeNull();
  });
});

function hashTokenForTest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
