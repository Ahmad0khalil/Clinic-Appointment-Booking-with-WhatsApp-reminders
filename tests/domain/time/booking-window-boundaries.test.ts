import { describe, expect, it } from "vitest";

import { DEFAULT_CLINIC_SETTINGS } from "../../../src/domain/settings/clinic-settings";
import { isWithinPatientBookingWindow } from "../../../src/domain/time/booking-window";

describe("patient booking window boundaries", () => {
  const now = new Date("2026-01-01T10:00:00.000Z");

  it("includes the exact minimum-advance instant and rejects the instant before it", () => {
    const minimumStart = new Date(now.getTime() + 120 * 60_000);

    expect(
      isWithinPatientBookingWindow(minimumStart, now, DEFAULT_CLINIC_SETTINGS),
    ).toBe(true);
    expect(
      isWithinPatientBookingWindow(
        new Date(minimumStart.getTime() - 1),
        now,
        DEFAULT_CLINIC_SETTINGS,
      ),
    ).toBe(false);
  });

  it("includes the full clinic-local date 60 days ahead and rejects the next date", () => {
    expect(
      isWithinPatientBookingWindow(
        new Date("2026-03-02T20:59:00.000Z"),
        now,
        DEFAULT_CLINIC_SETTINGS,
      ),
    ).toBe(true);
    expect(
      isWithinPatientBookingWindow(
        new Date("2026-03-02T21:00:00.000Z"),
        now,
        DEFAULT_CLINIC_SETTINGS,
      ),
    ).toBe(false);
  });

  it("uses configured booking limits rather than fixed constants", () => {
    const settings = {
      ...DEFAULT_CLINIC_SETTINGS,
      patientMinimumAdvanceMinutes: 30,
      patientMaximumDaysAhead: 2,
    };

    expect(
      isWithinPatientBookingWindow(
        new Date(now.getTime() + 30 * 60_000),
        now,
        settings,
      ),
    ).toBe(true);
    expect(
      isWithinPatientBookingWindow(
        new Date("2026-01-04T00:00:00.000Z"),
        now,
        settings,
      ),
    ).toBe(false);
  });
});
