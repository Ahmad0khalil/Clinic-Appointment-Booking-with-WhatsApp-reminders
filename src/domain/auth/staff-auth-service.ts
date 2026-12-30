import { createHash, randomBytes } from "node:crypto";
import type { StaffRole } from "../../generated/prisma/client";

export const STAFF_SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1_000;
export const STAFF_SESSION_MAX_LIFETIME_MS = 12 * 60 * 60 * 1_000;

export interface StaffAuthUser {
  id: string;
  email: string;
  role: StaffRole;
  doctorId: string | null;
  active: boolean;
}

interface StaffLoginRecord extends StaffAuthUser {
  passwordHash: string;
}

interface StaffSessionRecord {
  id: string;
  createdAt: Date;
  lastActivityAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  staffUser: StaffAuthUser;
}

export interface StaffAuthRepository {
  findStaffByEmail(email: string): Promise<StaffLoginRecord | null>;
  createSession(session: {
    staffUserId: string;
    tokenHash: string;
    createdAt: Date;
    lastActivityAt: Date;
    expiresAt: Date;
  }): Promise<void>;
  findSessionByTokenHash(tokenHash: string): Promise<StaffSessionRecord | null>;
  updateSessionActivity(
    id: string,
    lastActivityAt: Date,
    expiresAt: Date,
  ): Promise<boolean>;
  revokeSession(id: string, revokedAt: Date): Promise<void>;
}

export interface StaffSessionUser {
  id: string;
  email: string;
  role: StaffRole;
  doctorId: string | null;
}

export interface AuthenticatedStaffSession {
  user: StaffSessionUser;
  expiresAt: Date;
  absoluteExpiresAt: Date;
}

export interface StaffLoginSession extends AuthenticatedStaffSession {
  token: string;
}

type PasswordVerifier = (passwordHash: string, password: string) => Promise<boolean>;

function hashSessionToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function toSessionUser(user: StaffAuthUser): StaffSessionUser {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    doctorId: user.doctorId,
  };
}

function isSessionToken(token: string) {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

export function createStaffAuthService(
  repository: StaffAuthRepository,
  verifyPassword: PasswordVerifier,
  clock: () => Date = () => new Date(),
) {
  return {
    async login(email: string, password: string): Promise<StaffLoginSession | null> {
      const user = await repository.findStaffByEmail(email.trim().toLowerCase());
      if (!user?.active || !(await verifyPassword(user.passwordHash, password))) {
        return null;
      }

      const now = clock();
      const token = randomBytes(32).toString("base64url");
      const absoluteExpiresAt = new Date(now.getTime() + STAFF_SESSION_MAX_LIFETIME_MS);
      const expiresAt = new Date(
        Math.min(
          now.getTime() + STAFF_SESSION_IDLE_TIMEOUT_MS,
          absoluteExpiresAt.getTime(),
        ),
      );

      await repository.createSession({
        staffUserId: user.id,
        tokenHash: hashSessionToken(token),
        createdAt: now,
        lastActivityAt: now,
        expiresAt,
      });

      return {
        token,
        user: toSessionUser(user),
        expiresAt,
        absoluteExpiresAt,
      };
    },

    async authenticate(token: string | undefined): Promise<AuthenticatedStaffSession | null> {
      if (!token || !isSessionToken(token)) {
        return null;
      }

      const session = await repository.findSessionByTokenHash(hashSessionToken(token));
      if (!session) {
        return null;
      }

      const now = clock();
      if (
        session.revokedAt ||
        !session.staffUser.active ||
        now.getTime() > session.expiresAt.getTime()
      ) {
        if (!session.revokedAt) {
          await repository.revokeSession(session.id, now);
        }
        return null;
      }

      const absoluteExpiresAt = new Date(
        session.createdAt.getTime() + STAFF_SESSION_MAX_LIFETIME_MS,
      );
      const expiresAt = new Date(
        Math.min(
          now.getTime() + STAFF_SESSION_IDLE_TIMEOUT_MS,
          absoluteExpiresAt.getTime(),
        ),
      );
      const updated = await repository.updateSessionActivity(
        session.id,
        now,
        expiresAt,
      );

      if (!updated) {
        return null;
      }

      return {
        user: toSessionUser(session.staffUser),
        expiresAt,
        absoluteExpiresAt,
      };
    },

    async logout(token: string | undefined): Promise<void> {
      if (!token || !isSessionToken(token)) {
        return;
      }

      const session = await repository.findSessionByTokenHash(hashSessionToken(token));
      if (session && !session.revokedAt) {
        await repository.revokeSession(session.id, clock());
      }
    },
  };
}
