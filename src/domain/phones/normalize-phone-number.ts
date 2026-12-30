import {
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js";

export class InvalidPhoneNumberError extends Error {
  constructor() {
    super("Enter a valid phone number.");
    this.name = "InvalidPhoneNumberError";
  }
}

export function normalizePhoneNumber(
  input: string,
  defaultCountry: CountryCode = "SY",
): string {
  const phoneNumber = parsePhoneNumberFromString(input, defaultCountry);
  if (!phoneNumber?.isValid() || phoneNumber.ext) {
    throw new InvalidPhoneNumberError();
  }

  return phoneNumber.number;
}
