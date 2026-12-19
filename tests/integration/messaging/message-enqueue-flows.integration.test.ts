import { describe, expect, it } from "vitest";

import { getMessageIdempotencyKey } from "../../../src/domain/messaging/message-enqueue-service";
import { MessageType } from "../../../src/generated/prisma/client";

describe("message enqueue flows", () => {
  it("uses appointment and start-time keys for booking, cancellation, and reschedule", () => {
    const start = new Date("2026-12-20T09:00:00.000Z");
    for (const type of [
      MessageType.BookingConfirmation,
      MessageType.Cancellation,
      MessageType.Reschedule,
    ]) {
      expect(
        getMessageIdempotencyKey("appointment-1", type, start),
      ).toBe(`appointment-1|${type}|2026-12-20T09:00:00.000Z`);
    }
  });
});
