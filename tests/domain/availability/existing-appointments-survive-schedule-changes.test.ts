import { describe, expect, it } from "vitest";

import { listAvailableSlots } from "../../../src/domain/availability/slot-generation";
import { DEFAULT_CLINIC_SETTINGS } from "../../../src/domain/settings/clinic-settings";

describe("existing appointments and schedule changes", () => {
  it("keeps appointment instants unchanged while new hours and slot length change generated availability", () => {
    const appointment = {
      startsAt: new Date("2026-01-04T06:00:00.000Z"),
      endsAt: new Date("2026-01-04T06:20:00.000Z"),
      status: "Booked" as const,
    };
    const originalStartsAt = appointment.startsAt.getTime();
    const originalEndsAt = appointment.endsAt.getTime();
    const common = {
      clinicDate: "2026-01-04",
      timeZone: DEFAULT_CLINIC_SETTINGS.timeZone,
      now: new Date("2026-01-01T00:00:00.000Z"),
      bookingWindow: {
        patientMinimumAdvanceMinutes: 120,
        patientMaximumDaysAhead: 60,
      },
      timeOff: [],
      appointments: [appointment],
      closedDayKeys: [],
    };

    const before = listAvailableSlots({
      ...common,
      workingHours: [{ weekday: 0, startMinute: 540, endMinute: 600 }],
      slotLengthMinutes: 20,
    });
    const after = listAvailableSlots({
      ...common,
      workingHours: [{ weekday: 0, startMinute: 600, endMinute: 660 }],
      slotLengthMinutes: 30,
    });
    const afterTimeZoneChange = listAvailableSlots({
      ...common,
      timeZone: "UTC",
      workingHours: [{ weekday: 0, startMinute: 540, endMinute: 600 }],
      slotLengthMinutes: 20,
    });

    expect(before).toHaveLength(2);
    expect(after).toHaveLength(2);
    expect(afterTimeZoneChange).toHaveLength(3);
    expect(appointment.startsAt.getTime()).toBe(originalStartsAt);
    expect(appointment.endsAt.getTime()).toBe(originalEndsAt);
    expect(appointment.status).toBe("Booked");
  });
});
