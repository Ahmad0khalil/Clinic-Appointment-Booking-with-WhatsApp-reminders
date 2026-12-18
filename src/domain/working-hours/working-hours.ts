export interface WorkingHourRange {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

export interface WorkingHoursRepository {
  replaceDoctorWorkingHours(
    doctorId: string,
    ranges: readonly WorkingHourRange[],
  ): Promise<void>;
}

export class InvalidWorkingHoursError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidWorkingHoursError";
  }
}

export function validateWorkingHourRanges(
  ranges: readonly WorkingHourRange[],
) {
  const ordered = [...ranges].sort(
    (left, right) =>
      left.weekday - right.weekday ||
      left.startMinute - right.startMinute ||
      left.endMinute - right.endMinute,
  );

  for (const range of ordered) {
    if (
      !Number.isInteger(range.weekday) ||
      range.weekday < 0 ||
      range.weekday > 6 ||
      !Number.isInteger(range.startMinute) ||
      !Number.isInteger(range.endMinute) ||
      range.startMinute < 0 ||
      range.startMinute >= range.endMinute ||
      range.endMinute > 1_440
    ) {
      throw new InvalidWorkingHoursError(
        "Working hours must use a weekday and a non-empty clock-time range.",
      );
    }
  }

  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1]!;
    const current = ordered[index]!;
    if (
      previous.weekday === current.weekday &&
      current.startMinute < previous.endMinute
    ) {
      throw new InvalidWorkingHoursError(
        "Working-hour ranges for the same day cannot overlap.",
      );
    }
  }
}

export async function saveDoctorWorkingHours(
  repository: WorkingHoursRepository,
  doctorId: string,
  ranges: readonly WorkingHourRange[],
) {
  if (!doctorId.trim()) {
    throw new TypeError("A doctor ID is required.");
  }

  validateWorkingHourRanges(ranges);
  await repository.replaceDoctorWorkingHours(doctorId, ranges);
}
