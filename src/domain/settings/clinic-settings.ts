import type { CountryCode } from "libphonenumber-js";

export interface ClinicSettings {
  timeZone: string;
  defaultCountry: CountryCode;
  defaultSlotLengthMinutes: number;
  cancellationWindowMinutes: number;
  reminderLeadTimeMinutes: number;
  patientMinimumAdvanceMinutes: number;
  patientMaximumDaysAhead: number;
}

export const DEFAULT_CLINIC_SETTINGS: Readonly<ClinicSettings> = {
  timeZone: "Asia/Damascus",
  defaultCountry: "SY",
  defaultSlotLengthMinutes: 20,
  cancellationWindowMinutes: 180,
  reminderLeadTimeMinutes: 1_440,
  patientMinimumAdvanceMinutes: 120,
  patientMaximumDaysAhead: 60,
};
