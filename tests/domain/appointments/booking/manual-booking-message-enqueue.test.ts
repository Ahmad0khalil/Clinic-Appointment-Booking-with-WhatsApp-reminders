import { describe, expect, it } from "vitest";

import { Language, MessageType } from "../../../../src/generated/prisma/client";
import {
  createBookingFixture,
  validBookingInput,
} from "./booking-fixtures";

describe("manual booking confirmation message", () => {
  it("enqueues the confirmation after staff records phone consent", async () => {
    const fixture = createBookingFixture();

    await fixture.service.bookForStaff(
      {
        ...validBookingInput,
        language: Language.English,
        patientAgreedByPhone: true,
      },
      "staff-17",
    );

    expect(fixture.enqueuedMessages).toMatchObject([
      {
        messageType: MessageType.BookingConfirmation,
        language: Language.English,
        status: "Queued",
      },
    ]);
  });
});
