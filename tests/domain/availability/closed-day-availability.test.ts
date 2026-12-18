import { describe, expect, it } from "vitest";

import { listAvailableSlots } from "../../../src/domain/availability/slot-generation";
import { DEFAULT_CLINIC_SETTINGS } from "../../../src/domain/settings/clinic-settings";

describe("clinic closed-day availability", () => {
  it("returns no slots on an admin-configured clinic-wide closed day", () => {
    const slots = listAvailableSlots({
      clinicDate: "2026-01-04",
      timeZone: DEFAULT_CLINIC_SETTINGS.timeZone,
      workingHours: [{ weekday: 0, startMinute: 540, endMinute: 600 }],
      slotLengthMinutes: 20,
      now: new Date("2026-01-01T00:00:00.000Z"),
      bookingWindow: {
        patientMinimumAdvanceMinutes: 120,
        patientMaximumDaysAhead: 60,
      },
      timeOff: [],
      appointments: [],
      closedDayKeys: ["2026-01-04"],
    });

    expect(slots).toEqual([]);
  });
});
