import { describe, expect, it } from "vitest";

import { generateSlotGrid } from "../../../src/domain/availability/slot-generation";
import { getClinicDateTimeParts } from "../../../src/domain/time/clinic-time";

describe("slot grid", () => {
  const dateInput = {
    clinicDate: "2026-01-04",
    timeZone: "Asia/Damascus",
  };

  it("starts at the range start and advances by slot length to create nine Sunday slots", () => {
    const slots = generateSlotGrid({
      ...dateInput,
      workingHours: [{ weekday: 0, startMinute: 9 * 60, endMinute: 12 * 60 }],
      slotLengthMinutes: 20,
    });

    expect(slots).toHaveLength(9);
    expect(
      slots.map(({ startsAt }) =>
        getClinicDateTimeParts(startsAt, dateInput.timeZone).hour * 60 +
        getClinicDateTimeParts(startsAt, dateInput.timeZone).minute,
      ),
    ).toEqual([540, 560, 580, 600, 620, 640, 660, 680, 700]);
    expect(slots.every(({ endsAt }, index) =>
      endsAt.getTime() - slots[index]!.startsAt.getTime() === 20 * 60_000,
    )).toBe(true);
  });

  it("drops a partial final slot and restarts the grid for each range", () => {
    const partialRangeSlots = generateSlotGrid({
      ...dateInput,
      workingHours: [{ weekday: 0, startMinute: 540, endMinute: 650 }],
      slotLengthMinutes: 20,
    });
    expect(partialRangeSlots).toHaveLength(5);

    const multipleRangeSlots = generateSlotGrid({
      ...dateInput,
      workingHours: [
        { weekday: 0, startMinute: 540, endMinute: 600 },
        { weekday: 0, startMinute: 660, endMinute: 720 },
      ],
      slotLengthMinutes: 20,
    });
    expect(multipleRangeSlots).toHaveLength(6);
    expect(
      getClinicDateTimeParts(
        multipleRangeSlots[3]!.startsAt,
        dateInput.timeZone,
      ),
    ).toMatchObject({ hour: 11, minute: 0 });
  });
});
