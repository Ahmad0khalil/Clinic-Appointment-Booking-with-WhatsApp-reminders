import { describe, expect, it } from "vitest";

import {
  createRateLimitService,
  getFixedWindowStart,
  hashRateLimitSubject,
  type RateLimitRepository,
} from "../../../src/domain/rate-limits/rate-limit-service";

describe("fixed-window rate limits", () => {
  it("applies booking IP, phone, link IP, and login account thresholds", async () => {
    const counter = new Map<string, number>();
    const repository: RateLimitRepository = {
      async increment(scope, subjectHash, windowStart) {
        const key = `${scope}|${subjectHash}|${windowStart.toISOString()}`;
        const count = (counter.get(key) ?? 0) + 1;
        counter.set(key, count);
        return count;
      },
    };
    const service = createRateLimitService(repository);
    const now = new Date("2026-12-20T10:30:00.000Z");

    for (let attempt = 1; attempt <= 10; attempt += 1) {
      expect(
        await service.consume(
          "booking-ip",
          "192.0.2.1",
          now,
          10,
          60 * 60_000,
        ),
      ).toBe(true);
    }
    expect(
      await service.consume(
        "booking-ip",
        "192.0.2.1",
        now,
        10,
        60 * 60_000,
      ),
    ).toBe(false);

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      expect(
        await service.consume(
          "booking-phone",
          "+963944123456",
          now,
          3,
          60 * 60_000,
        ),
      ).toBe(true);
    }
    expect(
      await service.consume(
        "booking-phone",
        "+963944123456",
        now,
        3,
        60 * 60_000,
      ),
    ).toBe(false);

    for (let attempt = 1; attempt <= 30; attempt += 1) {
      await service.consume("link-ip", "192.0.2.2", now, 30, 60 * 60_000);
    }
    expect(
      await service.consume("link-ip", "192.0.2.2", now, 30, 60 * 60_000),
    ).toBe(false);

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await service.consume("staff-login", "user@example.test", now, 5, 15 * 60_000);
    }
    expect(
      await service.consume(
        "staff-login",
        "user@example.test",
        now,
        5,
        15 * 60_000,
      ),
    ).toBe(false);

    expect(getFixedWindowStart(now, 60 * 60_000)).toEqual(
      new Date("2026-12-20T10:00:00.000Z"),
    );
    expect(hashRateLimitSubject("same")).toBe(hashRateLimitSubject("same"));
  });
});
