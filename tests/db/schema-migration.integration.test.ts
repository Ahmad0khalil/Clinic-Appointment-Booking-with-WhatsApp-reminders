import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

import { withMigratedSchema } from "./postgres-harness";

const requiredTables = [
  "appointments",
  "appointment_link_tokens",
  "audit_log",
  "clinic_settings",
  "closed_days",
  "doctors",
  "message_log",
  "message_templates",
  "patients",
  "rate_limit_counters",
  "staff_sessions",
  "staff_users",
  "time_off",
  "working_hours",
];

describe("initial PostgreSQL migration", () => {
  it("applies to an empty schema and creates the required relations", async () => {
    await withMigratedSchema(async (client, schemaName) => {
      const result = await client.query<{ table_name: string }>(
        `SELECT table_name
         FROM information_schema.tables
         WHERE table_schema = $1 AND table_type = 'BASE TABLE'`,
        [schemaName],
      );

      expect(result.rows.map(({ table_name }) => table_name)).toEqual(
        expect.arrayContaining(requiredTables),
      );
    });
  });

  it("rejects updates and deletes from the append-only audit log", async () => {
    await withMigratedSchema(async (client) => {
      const auditId = randomUUID();
      await client.query(
        `INSERT INTO audit_log (id, actor_type, action, entity_type)
         VALUES ($1, 'staff', 'created', 'appointment')`,
        [auditId],
      );

      await expect(
        client.query(`UPDATE audit_log SET action = 'changed' WHERE id = $1`, [auditId]),
      ).rejects.toThrow("append-only");
      await expect(
        client.query(`DELETE FROM audit_log WHERE id = $1`, [auditId]),
      ).rejects.toThrow("append-only");
    });
  });
});
