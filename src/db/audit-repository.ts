import type { PrismaClient } from "../generated/prisma/client";
import { prisma } from "./client";
import type { AuditEntry, AuditRepository } from "../domain/audit/audit-types";

type AuditPrismaClient = Pick<PrismaClient, "auditLog">;

export function createAuditRepository(
  client: AuditPrismaClient,
): AuditRepository {
  return {
    async append(entry: AuditEntry) {
      await client.auditLog.create({
        data: {
          actorType: entry.actorType,
          actorId: entry.actorId,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId,
          occurredAt: entry.occurredAt,
          ...(entry.oldValues ? { oldValues: entry.oldValues } : {}),
          ...(entry.newValues ? { newValues: entry.newValues } : {}),
        },
      });
    },
  };
}

export const auditRepository = createAuditRepository(prisma);
