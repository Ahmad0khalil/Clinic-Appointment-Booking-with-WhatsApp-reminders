import { describe, expect, it } from "vitest";

import { createAuditService } from "../../../src/domain/audit/audit-service";
import type {
  AuditEntry,
  AuditRepository,
} from "../../../src/domain/audit/audit-types";

describe("audit actor and change values", () => {
  it("records actor, action, time, and old/new values", async () => {
    const entries: AuditEntry[] = [];
    const repository: AuditRepository = {
      async append(entry) {
        entries.push(entry);
      },
    };
    const occurredAt = new Date("2026-12-18T10:15:00.000Z");
    const service = createAuditService(repository, () => occurredAt);

    await service.record({
      actor: { type: "staff", id: "staff-7" },
      action: "appointment.status-changed",
      entityType: "appointment",
      entityId: "appointment-3",
      oldValues: { status: "Booked" },
      newValues: { status: "Confirmed" },
    });
    await service.record({
      actor: { type: "patient-link" },
      action: "appointment.cancelled",
      entityType: "appointment",
      entityId: "appointment-3",
      oldValues: { status: "Booked" },
      newValues: { status: "Cancelled" },
    });

    expect(entries[0]).toEqual({
      actorType: "staff",
      actorId: "staff-7",
      action: "appointment.status-changed",
      entityType: "appointment",
      entityId: "appointment-3",
      occurredAt,
      oldValues: { status: "Booked" },
      newValues: { status: "Confirmed" },
    });
    expect(entries[1]).toMatchObject({
      actorType: "patient-link",
      actorId: null,
      action: "appointment.cancelled",
    });
  });

  it("rejects identifiers on patient-link actors", async () => {
    const repository: AuditRepository = { async append() {} };
    const service = createAuditService(repository);

    await expect(
      service.record({
        actor: { type: "patient-link", id: "token-secret" },
        action: "appointment.cancelled",
        entityType: "appointment",
      }),
    ).rejects.toThrow("Patient-link audit actors cannot include an ID.");
  });
});
