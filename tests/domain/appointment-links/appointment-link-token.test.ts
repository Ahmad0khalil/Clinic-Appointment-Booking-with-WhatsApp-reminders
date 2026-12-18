import { describe, expect, it } from "vitest";
import {
  AppointmentStatus,
  LinkAction,
} from "../../../src/generated/prisma/client";
import {
  createAppointmentLinkService,
  type AppointmentLinkRepository,
  type AppointmentLinkTokenRecord,
  type AppointmentLinkTokenToPersist,
} from "../../../src/domain/appointment-links/appointment-link-service";

describe("appointment link tokens", () => {
  it("issues unguessable action-specific tokens and stores only their hashes", async () => {
    const records: AppointmentLinkTokenRecord[] = [];
    const repository = createMemoryRepository(records);
    const service = createAppointmentLinkService(
      repository,
      () => new Date("2026-12-18T10:00:00.000Z"),
    );

    const tokens = await service.issueTokens("appointment-1");
    expect(tokens.cancelToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tokens.confirmToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tokens.cancelToken).not.toBe(tokens.confirmToken);
    expect(records).toHaveLength(2);
    expect(records.map(({ action }) => action)).toEqual([
      LinkAction.Cancel,
      LinkAction.Confirm,
    ]);
    expect(records.every(({ tokenHash }) => tokenHash.length === 64)).toBe(true);
    expect(records.some(({ tokenHash }) => tokenHash === tokens.cancelToken)).toBe(
      false,
    );

    await expect(service.resolveToken(tokens.cancelToken)).resolves.toMatchObject({
      appointmentId: "appointment-1",
      action: LinkAction.Cancel,
      status: AppointmentStatus.Booked,
    });
    await expect(
      service.resolveToken(tokens.confirmToken),
    ).resolves.toMatchObject({
      appointmentId: "appointment-1",
      action: LinkAction.Confirm,
    });
  });

  it("revokes previous tokens when rotating links for a rescheduled appointment", async () => {
    const records: AppointmentLinkTokenRecord[] = [];
    const repository = createMemoryRepository(records);
    let now = new Date("2026-12-18T10:00:00.000Z");
    const service = createAppointmentLinkService(repository, () => now);
    const original = await service.issueTokens("appointment-1");

    now = new Date("2026-12-18T10:30:00.000Z");
    const replacement = await service.rotateTokens("appointment-1");

    await expect(service.resolveToken(original.cancelToken)).resolves.toBeNull();
    await expect(service.resolveToken(original.confirmToken)).resolves.toBeNull();
    await expect(
      service.resolveToken(replacement.cancelToken),
    ).resolves.not.toBeNull();
    await expect(
      service.resolveToken(replacement.confirmToken),
    ).resolves.not.toBeNull();
  });

  it("keeps a token valid at appointment end and rejects it immediately afterward", async () => {
    const records: AppointmentLinkTokenRecord[] = [];
    const repository = createMemoryRepository(records);
    let now = new Date("2026-12-18T10:00:00.000Z");
    const service = createAppointmentLinkService(repository, () => now);
    const tokens = await service.issueTokens("appointment-1");

    now = new Date("2026-12-18T11:00:00.000Z");
    await expect(service.resolveToken(tokens.cancelToken)).resolves.not.toBeNull();
    now = new Date("2026-12-18T11:00:00.001Z");
    await expect(service.resolveToken(tokens.cancelToken)).resolves.toBeNull();
  });
});

function createMemoryRepository(
  records: AppointmentLinkTokenRecord[],
): AppointmentLinkRepository {
  const appointment = {
    status: AppointmentStatus.Booked,
    startsAt: new Date("2026-12-18T10:30:00.000Z"),
    endsAt: new Date("2026-12-18T11:00:00.000Z"),
  };

  function toRecord(token: AppointmentLinkTokenToPersist): AppointmentLinkTokenRecord {
    return {
      ...token,
      revokedAt: null,
      appointment,
    };
  }

  return {
    async createTokens(tokens) {
      records.push(...tokens.map(toRecord));
    },
    async replaceTokens(appointmentId, revokedAt, tokens) {
      for (let index = 0; index < records.length; index += 1) {
        if (
          records[index]!.appointmentId === appointmentId &&
          records[index]!.revokedAt === null
        ) {
          records[index] = { ...records[index]!, revokedAt };
        }
      }
      records.push(...tokens.map(toRecord));
    },
    async findTokenByHash(tokenHash) {
      return records.find((record) => record.tokenHash === tokenHash) ?? null;
    },
  };
}
