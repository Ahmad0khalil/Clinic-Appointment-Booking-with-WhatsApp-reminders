import type { PrismaClient } from "../generated/prisma/client";
import { prisma } from "./client";
import type { RateLimitRepository } from "../domain/rate-limits/rate-limit-service";

export function createRateLimitRepository(
  client: PrismaClient,
): RateLimitRepository {
  return {
    async increment(scope, subjectHash, windowStart) {
      const counter = await client.rateLimitCounter.upsert({
        where: {
          scope_subjectHash_windowStart: {
            scope,
            subjectHash,
            windowStart,
          },
        },
        create: {
          scope,
          subjectHash,
          windowStart,
          requestCount: 1,
        },
        update: {
          requestCount: { increment: 1 },
        },
        select: { requestCount: true },
      });
      return counter.requestCount;
    },
  };
}

export const rateLimitRepository = createRateLimitRepository(prisma);
