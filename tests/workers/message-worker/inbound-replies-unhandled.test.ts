import { describe, expect, it } from "vitest";

import { handleInboundPatientReply } from "../../../src/workers/message-worker";

describe("inbound replies", () => {
  it("ignores inbound patient replies in the MVP", () => {
    expect(handleInboundPatientReply()).toBe(false);
  });
});
