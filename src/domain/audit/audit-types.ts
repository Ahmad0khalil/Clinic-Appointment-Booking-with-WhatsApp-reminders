import type { Prisma } from "../../generated/prisma/client";

export interface AuditActor {
  type: string;
  id?: string;
}

export interface AuditEntry {
  actorType: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  occurredAt: Date;
  oldValues?: Prisma.InputJsonObject;
  newValues?: Prisma.InputJsonObject;
}

export interface AuditRepository {
  append(entry: AuditEntry): Promise<void>;
}
