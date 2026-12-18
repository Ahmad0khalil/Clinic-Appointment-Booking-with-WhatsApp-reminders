import { describe, expect, it } from "vitest";

import { Language, MessageType } from "../../../src/generated/prisma/client";
import { MESSAGE_CATALOG, renderMessage } from "../../../src/domain/messaging/message-catalog";
import type { MessageTemplateVariables } from "../../../src/domain/messaging/message-types";

describe("message content privacy", () => {
  it("renders the catalog without diagnosis, visit reason, or medical details", () => {
    const variables: MessageTemplateVariables & {
      diagnosis: string;
      visit_reason: string;
    } = {
      patient_name: "Lina",
      doctor_name: "Sami",
      date: "20 December",
      time: "09:00",
      clinic_name: "Clinic",
      cancel_link: "https://clinic.test/cancel",
      confirm_link: "https://clinic.test/confirm",
      booking_link: "https://clinic.test/book",
      new_date: "21 December",
      new_time: "10:00",
      diagnosis: "sensitive diagnosis",
      visit_reason: "sensitive visit reason",
    };

    for (const messageType of Object.values(MessageType)) {
      for (const language of Object.values(Language)) {
        const rendered = renderMessage(messageType, language, variables);
        expect(rendered).not.toContain(variables.diagnosis);
        expect(rendered).not.toContain(variables.visit_reason);
        expect(rendered).not.toMatch(/diagnosis|visit reason|medical details/i);
        expect(MESSAGE_CATALOG[messageType][language]).not.toMatch(
          /diagnosis|visit reason|medical details/i,
        );
      }
    }
  });
});
