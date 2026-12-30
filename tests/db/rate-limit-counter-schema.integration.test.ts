import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

import { expectSqlState, withMigratedSchema } from "./postgres-harness";

describe("rate-limit counter schema", () => {
  it("uniquely identifies each scope, subject, and fixed window", async () => {
    await withMigratedSchema(async (client) => {
      const insertCounter = (windowStart: string) =>
        client.query(
          `INSERT INTO rate_limit_counters (id, scope, subject_hash, window_start)
           VALUES ($1, 'booking-ip', 'hashed-subject', $2)`,
          [randomUUID(), windowStart],
        );

      await insertCounter("2026-01-01T10:00:00Z");
      await expectSqlState(
        insertCounter("2026-01-01T10:00:00Z"),
        "23505",
      );
      await expect(
        insertCounter("2026-01-01T11:00:00Z"),
      ).resolves.toMatchObject({ rowCount: 1 });
    });
  });
});
