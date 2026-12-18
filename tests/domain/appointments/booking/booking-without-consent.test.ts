import { describe, expect, it } from "vitest";

import { createBookingFixture, validBookingInput } from "./booking-fixtures";

describe("booking without WhatsApp consent", () => {
  it("creates a cancel link but does not record or enqueue a message", async () => {
    const fixture = createBookingFixture();

    const confirmation = await fixture.service.book(validBookingInput);

    expect(confirmation.cancelLink).toContain("/api/public/links/");
    expect(fixture.consentRecorded).toBe(false);
    expect(fixture.enqueuedMessages).toHaveLength(0);
    expect(fixture.messageRequests).toHaveLength(1);
    expect(fixture.messageRequests[0]?.cancelLink).toBe(
      confirmation.cancelLink,
    );
  });
});
