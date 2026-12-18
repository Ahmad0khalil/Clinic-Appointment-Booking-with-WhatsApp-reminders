import { describe, expect, it } from "vitest";

import { listAvailableSlots } from "../../../src/domain/availability/slot-generation";
import { DEFAULT_CLINIC_SETTINGS } from "../../../src/domain/settings/clinic-settings";
import { getClinicDateTimeParts } from "../../../src/domain/time/clinic-time";

const clinicDate = "2026-01-04";
const timeZone = DEFAULT_CLINIC_SETTINGS.timeZone;

function getInput(
  overrides: Partial<Parameters<typeof listAvailableSlots>[0]> = {},
) {
  return {
    clinicDate,
    timeZone,
    workingHours: [{ weekday: 0, startMinute: 540, endMinute: 600 }],
    slotLengthMinutes: 20,
    now: new Date("2026-01-01T00:00:00.000Z"),
    bookingWindow: {
      patientMinimumAdvanceMinutes: 120,
      patientMaximumDaysAhead: 60,
    },
    timeOff: [],
    appointments: [],
    closedDayKeys: [],
    ...overrides,
  };
}

function localStartMinutes(date: Date) {
  const parts = getClinicDateTimeParts(date, timeZone);
  return parts.hour * 60 + parts.minute;
}

describe("availability exclusions", () => {
  it("excludes slots intersecting time off and active appointments, including flagged appointments", () => {
    const slots = listAvailableSlots(
      getInput({
        timeOff: [
          {
            startsAt: new Date("2026-01-04T06:19:00.000Z"),
            endsAt: new Date("2026-01-04T06:30:00.000Z"),
          },
        ],
        appointments: [
          {
            startsAt: new Date("2026-01-04T06:20:00.000Z"),
            endsAt: new Date("2026-01-04T06:40:00.000Z"),
            status: "Booked",
          },
          {
            startsAt: new Date("2026-01-04T06:40:00.000Z"),
            endsAt: new Date("2026-01-04T07:00:00.000Z"),
            status: "Confirmed",
            needsRescheduling: true,
          },
          {
            startsAt: new Date("2026-01-04T06:00:00.000Z"),
            endsAt: new Date("2026-01-04T06:20:00.000Z"),
            status: "Cancelled",
          },
        ],
      }),
    );

    expect(slots).toEqual([]);
  });

  it("leaves a slot available when a final-status appointment intersects it", () => {
    const slots = listAvailableSlots(
      getInput({
        workingHours: [{ weekday: 0, startMinute: 540, endMinute: 560 }],
        appointments: [
          {
            startsAt: new Date("2026-01-04T06:00:00.000Z"),
            endsAt: new Date("2026-01-04T06:20:00.000Z"),
            status: "Cancelled",
          },
        ],
      }),
    );

    expect(slots).toHaveLength(1);
  });

  it("excludes past slots and enforces the inclusive patient lead-time boundary", () => {
    const pastSlots = listAvailableSlots(
      getInput({
        now: new Date("2026-01-04T06:10:00.000Z"),
        bookingWindow: {
          patientMinimumAdvanceMinutes: 0,
          patientMaximumDaysAhead: 60,
        },
      }),
    );
    expect(pastSlots.map(({ startsAt }) => localStartMinutes(startsAt))).toEqual([
      560, 580,
    ]);

    const atLeadTime = listAvailableSlots(
      getInput({ now: new Date("2026-01-04T04:00:00.000Z") }),
    );
    expect(atLeadTime.map(({ startsAt }) => localStartMinutes(startsAt))).toEqual([
      540, 560, 580,
    ]);

    const insideLeadTime = listAvailableSlots(
      getInput({ now: new Date("2026-01-04T04:00:00.001Z") }),
    );
    expect(
      insideLeadTime.map(({ startsAt }) => localStartMinutes(startsAt)),
    ).toEqual([560, 580]);
  });
});
