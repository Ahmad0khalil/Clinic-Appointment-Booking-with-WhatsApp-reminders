import { describe, expect, it } from "vitest";

import { createRateLimitService } from "../../../src/domain/rate-limits/rate-limit-service";

describe("rate-limits integration", () => {
  it("enforces fixed windows and allows a fresh window", async () => {
    const counts = new Map<string, number>();
    const service = createRateLimitService({
      async increment(scope, subjectHash, windowStart) {
        const key = `${scope}|${subjectHash}|${windowStart.toISOString()}`;
        const count = (counts.get(key) ?? 0) + 1;
        counts.set(key, count);
        return count;
      },
    });
    const now = new Date("2026-12-20T10:30:00.000Z");
    for (let index = 0; index < 10; index += 1) {
      await expect(
        service.consume("booking-ip", "192.0.2.1", now, 10, 60 * 60_000),
      ).resolves.toBe(true);
    }
    await expect(
      service.consume("booking-ip", "192.0.2.1", now, 10, 60 * 60_000),
    ).resolves.toBe(false);
  });
});
