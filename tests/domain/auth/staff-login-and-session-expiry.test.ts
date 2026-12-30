import { beforeAll, describe, expect, it } from "vitest";

import {
  createStaffAuthService,
  STAFF_SESSION_IDLE_TIMEOUT_MS,
  STAFF_SESSION_MAX_LIFETIME_MS,
  type StaffAuthRepository,
} from "../../../src/domain/auth/staff-auth-service";
import { hashStaffPassword, verifyStaffPassword } from "../../../src/domain/auth/password";

const startTime = new Date("2026-12-18T10:00:00.000Z");
const staffUser = {
  id: "staff-1",
  email: "doctor@example.test",
  role: "Doctor" as const,
  doctorId: "doctor-1",
  active: true,
};

describe("staff login and session expiry", () => {
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await hashStaffPassword("correct horse battery staple");
  });

  function makeRepository(active = true) {
    let session:
      | {
          id: string;
          tokenHash: string;
          createdAt: Date;
          lastActivityAt: Date;
          expiresAt: Date;
          revokedAt: Date | null;
        }
      | undefined;

    const repository: StaffAuthRepository = {
      async findStaffByEmail(email) {
        if (email !== staffUser.email) {
          return null;
        }
        return { ...staffUser, active, passwordHash };
      },
      async createSession(value) {
        session = {
          ...value,
          id: "session-1",
          revokedAt: null,
        };
      },
      async findSessionByTokenHash(tokenHash) {
        if (!session || session.tokenHash !== tokenHash) {
          return null;
        }
        return { ...session, staffUser };
      },
      async updateSessionActivity(id, lastActivityAt, expiresAt) {
        if (!session || session.id !== id || session.revokedAt) {
          return false;
        }
        session = { ...session, lastActivityAt, expiresAt };
        return true;
      },
      async revokeSession(id, revokedAt) {
        if (session?.id === id) {
          session = { ...session, revokedAt };
        }
      },
    };

    return {
      repository,
      getSession: () => session,
    };
  }

  it("authenticates email and password while persisting only a token hash", async () => {
    let now = new Date(startTime);
    const { repository, getSession } = makeRepository();
    const service = createStaffAuthService(
      repository,
      (hash, password) => verifyStaffPassword(hash, password),
      () => now,
    );

    const login = await service.login("  DOCTOR@example.test ", "correct horse battery staple");
    expect(login?.user.email).toBe(staffUser.email);
    expect(login?.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(getSession()?.tokenHash).not.toBe(login?.token);
    expect(getSession()?.tokenHash).toHaveLength(64);

    await expect(
      service.login(staffUser.email, "incorrect password"),
    ).resolves.toBeNull();

    now = new Date(startTime.getTime() + STAFF_SESSION_IDLE_TIMEOUT_MS + 1);
    await expect(service.authenticate(login?.token)).resolves.toBeNull();
  });

  it("expires after idle timeout and never extends beyond 12 hours", async () => {
    let now = new Date(startTime);
    const { repository } = makeRepository();
    const service = createStaffAuthService(
      repository,
      async (_hash, password) => password === "correct",
      () => now,
    );
    const login = await service.login(staffUser.email, "correct");
    expect(login).not.toBeNull();

    now = new Date(startTime.getTime() + STAFF_SESSION_IDLE_TIMEOUT_MS);
    await expect(service.authenticate(login!.token)).resolves.not.toBeNull();

    now = new Date(
      startTime.getTime() + STAFF_SESSION_IDLE_TIMEOUT_MS * 2 + 1,
    );
    await expect(service.authenticate(login!.token)).resolves.toBeNull();

    now = new Date(startTime);
    const secondLogin = await service.login(staffUser.email, "correct");

    for (
      let elapsed = STAFF_SESSION_IDLE_TIMEOUT_MS - 60_000;
      elapsed < STAFF_SESSION_MAX_LIFETIME_MS;
      elapsed += STAFF_SESSION_IDLE_TIMEOUT_MS - 60_000
    ) {
      now = new Date(startTime.getTime() + elapsed);
      await expect(
        service.authenticate(secondLogin!.token),
      ).resolves.not.toBeNull();
    }

    now = new Date(startTime.getTime() + STAFF_SESSION_MAX_LIFETIME_MS);
    await expect(service.authenticate(secondLogin!.token)).resolves.not.toBeNull();
    now = new Date(startTime.getTime() + STAFF_SESSION_MAX_LIFETIME_MS + 1);
    await expect(service.authenticate(secondLogin!.token)).resolves.toBeNull();
  });

  it("rejects deactivated users at login", async () => {
    const { repository } = makeRepository(false);
    const service = createStaffAuthService(
      repository,
      async () => true,
      () => new Date(startTime),
    );

    await expect(
      service.login(staffUser.email, "correct"),
    ).resolves.toBeNull();
  });
});
