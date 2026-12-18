import { describe, expect, it } from "vitest";

import { Language, MessageType } from "../../../../src/generated/prisma/client";
import {
  createBookingFixture,
  validBookingInput,
} from "./booking-fixtures";

describe("patient booking confirmation message", () => {
  it("records web consent and enqueues a localized booking confirmation", async () => {
    const fixture = createBookingFixture();

    const confirmation = await fixture.service.book({
      ...validBookingInput,
      language: Language.Arabic,
      whatsappConsent: true,
    });

    expect(fixture.consentRecorded).toBe(true);
    expect(confirmation.cancelLink).toContain("/api/public/links/");
    expect(fixture.messageRequests).toMatchObject([
      {
        language: Language.Arabic,
        cancelLink: confirmation.cancelLink,
        clinicName: "Example Clinic",
      },
    ]);
    expect(fixture.messageRequests[0]).toMatchObject({
      appointment: { id: "appointment-created" },
      patientName: "Patient One",
      doctorName: "Doctor One",
    });
    expect(fixture.messageRequests[0]).toHaveProperty("date");
    expect(fixture.messageRequests[0]).toHaveProperty("time");
    expect(fixture.enqueuedMessages).toMatchObject([
      { messageType: MessageType.BookingConfirmation, status: "Queued" },
    ]);
  });

  it("defaults the booking language to Arabic", async () => {
    const fixture = createBookingFixture();

    await fixture.service.book(validBookingInput);

    expect(fixture.createdPatients[0]?.preferredLanguage).toBe(Language.Arabic);
    expect(fixture.messageRequests[0]?.language).toBe(Language.Arabic);
  });
});
