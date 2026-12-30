import { describe, expect, it } from "vitest";

import {
  clinicDateTimeToInstant,
  formatClinicDateTime,
  getClinicDateKey,
  getClinicDateRange,
  getClinicDateTimeParts,
} from "../../../src/domain/time/clinic-time";

describe("clinic time", () => {
  it("formats a stored UTC instant in the clinic time zone without changing it", () => {
    const appointmentStart = new Date("2026-01-01T10:00:00.000Z");
    const originalInstant = appointmentStart.getTime();

    expect(getClinicDateTimeParts(appointmentStart, "Asia/Damascus")).toEqual({
      year: 2026,
      month: 1,
      day: 1,
      hour: 13,
      minute: 0,
    });
    expect(getClinicDateKey(appointmentStart, "Asia/Damascus")).toBe(
      "2026-01-01",
    );
    expect(formatClinicDateTime(appointmentStart, "Asia/Damascus", "en-GB")).toContain(
      "13:00",
    );

    getClinicDateTimeParts(appointmentStart, "UTC");
    expect(appointmentStart.getTime()).toBe(originalInstant);
    expect(appointmentStart.toISOString()).toBe("2026-01-01T10:00:00.000Z");
  });

  it("converts clinic-local date boundaries and form values to UTC instants", () => {
    expect(
      clinicDateTimeToInstant("2026-01-01T09:30", "Asia/Damascus").toISOString(),
    ).toBe("2026-01-01T06:30:00.000Z");
    expect(getClinicDateRange("2026-01-01", "Asia/Damascus")).toEqual({
      startsAt: new Date("2025-12-31T21:00:00.000Z"),
      endsAt: new Date("2026-01-01T21:00:00.000Z"),
    });
  });

  it("rejects malformed or nonexistent clinic-local times", () => {
    expect(() => clinicDateTimeToInstant("2026-02-30T09:00", "Asia/Damascus"))
      .toThrow(RangeError);
    expect(() => clinicDateTimeToInstant("2026-01-01T25:00", "Asia/Damascus"))
      .toThrow(RangeError);
  });
});
