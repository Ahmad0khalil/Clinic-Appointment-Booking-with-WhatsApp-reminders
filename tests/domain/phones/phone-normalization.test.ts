import { describe, expect, it } from "vitest";

import {
  InvalidPhoneNumberError,
  normalizePhoneNumber,
} from "../../../src/domain/phones/normalize-phone-number";

describe("phone number normalization", () => {
  it("normalizes Syrian local input to E.164 using the default country", () => {
    expect(normalizePhoneNumber("0944123456")).toBe("+963944123456");
  });

  it("preserves valid international input in E.164 format", () => {
    expect(normalizePhoneNumber("+963944123456")).toBe("+963944123456");
  });

  it("rejects invalid numbers without exposing the input in the error", () => {
    expect(() => normalizePhoneNumber("not a phone")).toThrow(
      InvalidPhoneNumberError,
    );
    expect(() => normalizePhoneNumber("not a phone")).toThrow(
      "Enter a valid phone number.",
    );
  });
});
