import { describe, expect, it } from "vitest";

import { normalizePhoneNumber, InvalidPhoneNumberError } from "../../../src/domain/phones/normalize-phone-number";

describe("unnormalized phone rate limit", () => {
  it("normalizable phone numbers get phone and IP limits", () => {
    expect(normalizePhoneNumber("0944123456", "SY")).toBe("+963944123456");
  });

  it("unnormalizable phone numbers count against IP only", () => {
    expect(() => normalizePhoneNumber("landline", "SY")).toThrow(
      InvalidPhoneNumberError,
    );
  });
});
