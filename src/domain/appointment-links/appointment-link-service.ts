import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  AppointmentStatus,
  LinkAction,
  type AppointmentStatus as AppointmentStatusType,
  type LinkAction as LinkActionType,
} from "../../generated/prisma/client";

export interface AppointmentLinkTokenToPersist {
  appointmentId: string;
  action: LinkActionType;
  tokenHash: string;
  createdAt: Date;
}

export interface AppointmentLinkTokenRecord {
  appointmentId: string;
  action: LinkActionType;
  tokenHash: string;
  revokedAt: Date | null;
  appointment: {
    status: AppointmentStatusType;
    startsAt: Date;
    endsAt: Date;
  };
}

export interface AppointmentLinkRepository {
  createTokens(tokens: readonly AppointmentLinkTokenToPersist[]): Promise<void>;
  replaceTokens(
    appointmentId: string,
    revokedAt: Date,
    tokens: readonly AppointmentLinkTokenToPersist[],
  ): Promise<void>;
  findTokenByHash(tokenHash: string): Promise<AppointmentLinkTokenRecord | null>;
}

export interface AppointmentLinkTokens {
  cancelToken: string;
  confirmToken: string;
}

export interface AppointmentLinkResolution {
  appointmentId: string;
  action: LinkActionType;
  status: AppointmentStatusType;
  startsAt: Date;
  endsAt: Date;
}

export function hashAppointmentLinkToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function isWellFormedToken(token: string) {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

function matchesTokenHash(tokenHash: string, storedHash: string) {
  if (!/^[a-f0-9]{64}$/i.test(storedHash)) {
    return false;
  }

  return timingSafeEqual(
    Buffer.from(tokenHash, "hex"),
    Buffer.from(storedHash, "hex"),
  );
}

function createTokenSet(
  appointmentId: string,
  createdAt: Date,
): { tokens: AppointmentLinkTokenToPersist[]; links: AppointmentLinkTokens } {
  if (Number.isNaN(createdAt.getTime())) {
    throw new RangeError("Token creation time must be a valid instant.");
  }

  const cancelToken = randomBytes(32).toString("base64url");
  const confirmToken = randomBytes(32).toString("base64url");
  const tokenTime = new Date(createdAt);

  return {
    tokens: [
      {
        appointmentId,
        action: LinkAction.Cancel,
        tokenHash: hashAppointmentLinkToken(cancelToken),
        createdAt: tokenTime,
      },
      {
        appointmentId,
        action: LinkAction.Confirm,
        tokenHash: hashAppointmentLinkToken(confirmToken),
        createdAt: tokenTime,
      },
    ],
    links: { cancelToken, confirmToken },
  };
}

export function createAppointmentLinkService(
  repository: AppointmentLinkRepository,
  clock: () => Date = () => new Date(),
) {
  return {
    async issueTokens(appointmentId: string): Promise<AppointmentLinkTokens> {
      if (!appointmentId.trim()) {
        throw new TypeError("An appointment ID is required.");
      }

      const tokenSet = createTokenSet(appointmentId, clock());
      await repository.createTokens(tokenSet.tokens);
      return tokenSet.links;
    },

    async rotateTokens(appointmentId: string): Promise<AppointmentLinkTokens> {
      if (!appointmentId.trim()) {
        throw new TypeError("An appointment ID is required.");
      }

      const now = clock();
      const tokenSet = createTokenSet(appointmentId, now);
      await repository.replaceTokens(
        appointmentId,
        now,
        tokenSet.tokens,
      );
      return tokenSet.links;
    },

    async resolveToken(
      token: string | undefined,
      sourceRepository: AppointmentLinkRepository = repository,
    ): Promise<AppointmentLinkResolution | null> {
      if (!token || !isWellFormedToken(token)) {
        return null;
      }

      const tokenHash = hashAppointmentLinkToken(token);
      const record = await sourceRepository.findTokenByHash(tokenHash);
      if (
        !record ||
        record.revokedAt !== null ||
        !matchesTokenHash(tokenHash, record.tokenHash)
      ) {
        return null;
      }

      const now = clock();
      const startsAt = record.appointment.startsAt.getTime();
      const endsAt = record.appointment.endsAt.getTime();
      if (
        Number.isNaN(now.getTime()) ||
        Number.isNaN(startsAt) ||
        Number.isNaN(endsAt)
      ) {
        throw new RangeError("Link validation requires valid instants.");
      }
      if (now.getTime() > endsAt) {
        return null;
      }

      return {
        appointmentId: record.appointmentId,
        action: record.action,
        status: record.appointment.status,
        startsAt: record.appointment.startsAt,
        endsAt: record.appointment.endsAt,
      };
    },
  };
}

export type AppointmentLinkService = ReturnType<
  typeof createAppointmentLinkService
>;
