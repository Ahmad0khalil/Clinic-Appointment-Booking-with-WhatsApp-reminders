import { describe, expect, it, vi } from "vitest";

import {
  InvalidWorkingHoursError,
  saveDoctorWorkingHours,
  type WorkingHourRange,
  type WorkingHoursRepository,
} from "../../../src/domain/working-hours/working-hours";

describe("working-hour range saving", () => {
  it("rejects overlapping ranges before saving and accepts multiple separate ranges", async () => {
    const replaceDoctorWorkingHours = vi.fn<
      WorkingHoursRepository["replaceDoctorWorkingHours"]
    >(async () => undefined);
    const repository: WorkingHoursRepository = { replaceDoctorWorkingHours };
    const overlapping: WorkingHourRange[] = [
      { weekday: 0, startMinute: 540, endMinute: 660 },
      { weekday: 0, startMinute: 600, endMinute: 720 },
    ];

    await expect(
      saveDoctorWorkingHours(repository, "doctor-1", overlapping),
    ).rejects.toBeInstanceOf(InvalidWorkingHoursError);
    expect(replaceDoctorWorkingHours).not.toHaveBeenCalled();

    const separate: WorkingHourRange[] = [
      { weekday: 0, startMinute: 540, endMinute: 600 },
      { weekday: 0, startMinute: 660, endMinute: 720 },
      { weekday: 1, startMinute: 540, endMinute: 600 },
    ];
    await saveDoctorWorkingHours(repository, "doctor-1", separate);
    expect(replaceDoctorWorkingHours).toHaveBeenCalledWith(
      "doctor-1",
      separate,
    );
  });
});
