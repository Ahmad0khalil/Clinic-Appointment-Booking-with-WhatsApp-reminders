import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { describe, expect, it } from "vitest";

import { createRateLimitRepository } from "../../src/db/rate-limit-repository";
import { createRateLimitService } from "../../src/domain/rate-limits/rate-limit-service";
import { withMigratedSchema } from "./postgres-harness";

describe("PostgreSQL fixed-window counters", () => {
  it("increments atomically across concurrent requests", async () => {
    await withMigratedSchema(async (_client, schemaName) => {
      const databaseUrl = new URL(process.env.DATABASE_URL_TEST!);
      databaseUrl.searchParams.delete("schema");
      const prisma = new PrismaClient({
        adapter: new PrismaPg(
          { connectionString: databaseUrl.toString() },
          { schema: schemaName },
        ),
      });

      try {
        const service = createRateLimitService(
          createRateLimitRepository(prisma),
        );
        const now = new Date("2026-12-20T10:30:00.000Z");

        const results = await Promise.all(
          Array.from({ length: 12 }, () =>
            service.consume(
              "booking-ip",
              "192.0.2.1",
              now,
              10,
              60 * 60_000,
            ),
          ),
        );

        expect(results.filter((allowed) => allowed)).toHaveLength(10);
        expect(results.filter((allowed) => !allowed)).toHaveLength(2);
      } finally {
        await prisma.$disconnect();
      }
    });
  });
});
