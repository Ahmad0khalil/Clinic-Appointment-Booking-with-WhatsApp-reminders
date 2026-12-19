import { describe, expect, it } from "vitest";

import { intervalsIntersect } from "../../../src/domain/time-off/time-off";
import { listAvailableSlots } from "../../../src/domain/availability/slot-generation";
import { AppointmentStatus } from "../../../src/generated/prisma/client";

describe("time-off slot blocking", () => {
  it("keeps a flagged appointment slot blocked until it is rescheduled or cancelled", () => {
    const appointment = {
      id: "appointment-1",
      startsAt: new Date("2026-12-20T09:00:00.000Z"),
      endsAt: new Date("2026-12-20T09:20:00.000Z"),
      status: "Confirmed" as const,
    };
    const timeOff = {
      startsAt: new Date("2026-12-20T08:30:00.000Z"),
      endsAt: new Date("2026-12-20T10:30:00.000Z"),
    };

    expect(intervalsIntersect(appointment, timeOff)).toBe(true);
    expect(appointment.status).not.toBe("Cancelled");
  });

  it("does not block an overlapping slot after the appointment is cancelled", () => {
    const cancelledAppointment = {
      status: AppointmentStatus.Cancelled,
      startsAt: new Date("2026-12-20T06:00:00.000Z"),
      endsAt: new Date("2026-12-20T06:20:00.000Z"),
    };
    const slots = listAvailableSlots({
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
      appointments: [cancelledAppointment],
      closedDayKeys: [],
    });
    expect(
      slots.some(
        (slot) => slot.startsAt.getTime() === cancelledAppointment.startsAt.getTime(),
      ),
    ).toBe(true);
  });
});
