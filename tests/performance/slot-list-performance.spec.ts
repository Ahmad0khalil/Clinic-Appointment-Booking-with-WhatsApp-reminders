import { describe, expect, it } from "vitest";

import { listAvailableSlots } from "../../src/domain/availability/slot-generation";

describe("slot-list performance", () => {
  it("generates 10 doctors and 5,000 appointment exclusions in under one second", () => {
    const started = performance.now();
    for (let doctor = 0; doctor < 10; doctor += 1) {
      const appointments = Array.from({ length: 500 }, (_, index) => ({
        startsAt: new Date(
          2026,
          11,
          20,
          9,
          index % 60,
        ),
        endsAt: new Date(
          2026,
          11,
          20,
          9,
          (index % 60) + 1,
        ),
        status: "Cancelled" as const,
        needsRescheduling: false,
      }));
      listAvailableSlots({
        clinicDate: "2026-12-20",
        timeZone: "Asia/Damascus",
        workingHours: [{ weekday: 0, startMinute: 540, endMinute: 600 }],
        slotLengthMinutes: 20,
        now: new Date("2026-12-18T10:00:00.000Z"),
        bookingWindow: {
          patientMinimumAdvanceMinutes: 120,
          patientMaximumDaysAhead: 60,
        },
        timeOff: [],
        appointments,
        closedDayKeys: [],
      });
    }
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
