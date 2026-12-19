import { createHash } from "node:crypto";

export interface RateLimitRepository {
  increment(
    scope: string,
    subjectHash: string,
    windowStart: Date,
  ): Promise<number>;
}

export class RateLimitExceededError extends Error {
  constructor() {
    super("Too many requests. Please try again later.");
    this.name = "RateLimitExceededError";
  }
}

export function getFixedWindowStart(now: Date, windowMs: number) {
  if (Number.isNaN(now.getTime())) {
    throw new RangeError("Rate-limit time must be valid.");
  }
  if (!Number.isSafeInteger(windowMs) || windowMs <= 0) {
    throw new RangeError("Rate-limit window must be positive.");
  }
  return new Date(Math.floor(now.getTime() / windowMs) * windowMs);
}

export function hashRateLimitSubject(subject: string) {
  return createHash("sha256").update(subject).digest("hex");
}

export function createRateLimitService(repository: RateLimitRepository) {
  async function consume(
    scope: string,
    subject: string,
    now: Date,
    limit: number,
    windowMs: number,
  ) {
    if (!scope.trim() || !subject.trim()) {
      throw new TypeError("Rate-limit scope and subject are required.");
    }
    if (!Number.isSafeInteger(limit) || limit <= 0) {
      throw new RangeError("Rate-limit limit must be positive.");
    }
    const windowStart = getFixedWindowStart(now, windowMs);
    const count = await repository.increment(
      scope,
      hashRateLimitSubject(subject),
      windowStart,
    );
    return count <= limit;
  }

  return { consume };
}
