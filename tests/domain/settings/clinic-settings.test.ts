import { describe, expect, it } from "vitest";

import { DEFAULT_CLINIC_SETTINGS } from "../../../src/domain/settings/clinic-settings";

describe("default clinic settings", () => {
  it("uses the clinic defaults and booking limits from the specification", () => {
    expect(DEFAULT_CLINIC_SETTINGS).toEqual({
      timeZone: "Asia/Damascus",
      defaultCountry: "SY",
      defaultSlotLengthMinutes: 20,
      cancellationWindowMinutes: 180,
      reminderLeadTimeMinutes: 1_440,
      patientMinimumAdvanceMinutes: 120,
      patientMaximumDaysAhead: 60,
    });
  });
});
