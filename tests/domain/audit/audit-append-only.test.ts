import { describe, expect, it } from "vitest";

import { createAuditService } from "../../../src/domain/audit/audit-service";
import type {
  AuditEntry,
  AuditRepository,
} from "../../../src/domain/audit/audit-types";

describe("append-only audit service", () => {
  it("appends audit entries without exposing update or delete operations", async () => {
    const entries: AuditEntry[] = [];
    const repository: AuditRepository = {
      async append(entry) {
        entries.push(entry);
      },
    };
    const service = createAuditService(
      repository,
      () => new Date("2026-12-18T10:00:00.000Z"),
    );

    await service.record({
      actor: { type: "staff", id: "staff-1" },
      action: "settings.changed",
      entityType: "clinic-settings",
      entityId: "clinic",
    });

    expect(entries).toHaveLength(1);
    expect("update" in service).toBe(false);
    expect("delete" in service).toBe(false);
    expect("update" in repository).toBe(false);
    expect("delete" in repository).toBe(false);
  });
});
