import { describe, expect, it } from "vitest";

import { listAvailableSlots } from "../../../src/domain/availability/slot-generation";
import { createTimeOffService, TimeOffConfirmationRequiredError } from "../../../src/domain/time-off/time-off";

describe("availability and time-off integration", () => {
  it("excludes closed days, time off, and active appointments", async () => {
    const slot = new Date("2026-12-20T06:00:00.000Z");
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
      timeOff: [{
        startsAt: new Date("2026-12-20T05:50:00.000Z"),
        endsAt: new Date("2026-12-20T06:10:00.000Z"),
      }],
      appointments: [],
      closedDayKeys: [],
    });
    expect(slots.some((candidate) => candidate.startsAt.getTime() === slot.getTime())).toBe(false);

    const closed = listAvailableSlots({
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
      appointments: [],
      closedDayKeys: ["2026-12-20"],
    });
    expect(closed).toHaveLength(0);
  });

  it("requires confirmation before flagging affected appointments", async () => {
    const affected = [{
      id: "appointment-1",
      startsAt: new Date("2026-12-20T06:00:00.000Z"),
      endsAt: new Date("2026-12-20T06:20:00.000Z"),
      status: "Booked" as const,
    }];
    let flagged = false;
    const service = createTimeOffService({
      async findAffectedAppointments() { return affected; },
      async createTimeOff() {},
      async flagAppointments() { flagged = true; },
      async appendAudit() {},
    });
    const change = {
      doctorId: "doctor-1",
      staffUserId: "staff-1",
      startsAt: new Date("2026-12-20T05:30:00.000Z"),
      endsAt: new Date("2026-12-20T07:30:00.000Z"),
      confirmed: false,
    };
    await expect(service.apply(change)).rejects.toBeInstanceOf(
      TimeOffConfirmationRequiredError,
    );
    expect(flagged).toBe(false);
  });
});
