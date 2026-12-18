import type { AppointmentStatus } from "../../generated/prisma/client";
import type { ClinicSettings } from "../settings/clinic-settings";
import { isClinicClosedOnDate } from "../closed-days/closed-day-availability";
import { isWithinPatientBookingWindow } from "../time/booking-window";
import type { WorkingHourRange } from "../working-hours/working-hours";
import { validateWorkingHourRanges } from "../working-hours/working-hours";

export interface TimeInterval {
  startsAt: Date;
  endsAt: Date;
}

export interface SlotBlockingAppointment extends TimeInterval {
  status: AppointmentStatus;
  needsRescheduling?: boolean;
}

export interface AvailableSlot extends TimeInterval {}

type BookingWindowSettings = Pick<
  ClinicSettings,
  "patientMinimumAdvanceMinutes" | "patientMaximumDaysAhead"
>;

export interface SlotGridInput {
  clinicDate: string;
  timeZone: string;
  workingHours: readonly WorkingHourRange[];
  slotLengthMinutes: number;
}

export interface AvailableSlotsInput extends SlotGridInput {
  now: Date;
  bookingWindow: BookingWindowSettings;
  timeOff: readonly TimeInterval[];
  appointments: readonly SlotBlockingAppointment[];
  closedDayKeys: readonly string[];
}

interface LocalDateTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function assertValidInstant(instant: Date, label: string) {
  if (Number.isNaN(instant.getTime())) {
    throw new RangeError(`${label} must be a valid instant.`);
  }
}

function utcEpoch(parts: LocalDateTime) {
  const date = new Date(0);
  date.setUTCFullYear(parts.year, parts.month - 1, parts.day);
  date.setUTCHours(parts.hour, parts.minute, 0, 0);
  return date.getTime();
}

function parseClinicDate(dateKey: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) {
    throw new RangeError("Clinic dates must use YYYY-MM-DD.");
  }

  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(utcEpoch({ year, month, day, hour: 0, minute: 0 }));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    throw new RangeError("Clinic date is not a valid calendar date.");
  }

  return { year, month, day };
}

function addCalendarDay(dateKey: string) {
  const { year, month, day } = parseClinicDate(dateKey);
  const next = new Date(utcEpoch({ year, month, day: day + 1, hour: 0, minute: 0 }));
  return [
    String(next.getUTCFullYear()).padStart(4, "0"),
    String(next.getUTCMonth() + 1).padStart(2, "0"),
    String(next.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

function getWeekday(dateKey: string) {
  const { year, month, day } = parseClinicDate(dateKey);
  return new Date(utcEpoch({ year, month, day, hour: 0, minute: 0 })).getUTCDay();
}

function getFormattedParts(
  formatter: Intl.DateTimeFormat,
  instant: Date,
): LocalDateTime {
  const parts = formatter.formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) => {
    const value = parts.find((part) => part.type === type)?.value;
    if (!value) {
      throw new RangeError("Unable to resolve clinic-local date and time.");
    }
    return Number(value);
  };

  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
  };
}

function getOffsetAt(utcMilliseconds: number, formatter: Intl.DateTimeFormat) {
  const instant = new Date(utcMilliseconds);
  return utcEpoch(getFormattedParts(formatter, instant)) - utcMilliseconds;
}

function localDateTimeToInstant(
  localDateTime: LocalDateTime,
  formatter: Intl.DateTimeFormat,
  timeZone: string,
) {
  const targetAsUtc = utcEpoch(localDateTime);
  const offsets = new Set<number>();
  const probeStep = 6 * 60 * 60 * 1_000;

  for (let delta = -36 * 60 * 60 * 1_000; delta <= 36 * 60 * 60 * 1_000; delta += probeStep) {
    offsets.add(getOffsetAt(targetAsUtc + delta, formatter));
  }

  const matches = new Set<number>();
  for (const offset of offsets) {
    const candidate = targetAsUtc - offset;
    const parts = getFormattedParts(formatter, new Date(candidate));
    if (
      parts.year === localDateTime.year &&
      parts.month === localDateTime.month &&
      parts.day === localDateTime.day &&
      parts.hour === localDateTime.hour &&
      parts.minute === localDateTime.minute
    ) {
      matches.add(candidate);
    }
  }

  if (matches.size !== 1) {
    throw new RangeError(
      `Clinic-local time does not map to exactly one instant in ${timeZone}; DST handling is deferred.`,
    );
  }

  return new Date([...matches][0]!);
}

function getLocalDateTime(dateKey: string, minuteOfDay: number): LocalDateTime {
  const nextDateKey = minuteOfDay === 1_440 ? addCalendarDay(dateKey) : dateKey;
  const { year, month, day } = parseClinicDate(nextDateKey);
  const minute = minuteOfDay === 1_440 ? 0 : minuteOfDay;

  return {
    year,
    month,
    day,
    hour: Math.floor(minute / 60),
    minute: minute % 60,
  };
}

function intervalsIntersect(left: TimeInterval, right: TimeInterval) {
  return left.startsAt.getTime() < right.endsAt.getTime() &&
    right.startsAt.getTime() < left.endsAt.getTime();
}

function isActiveAppointment(status: AppointmentStatus) {
  return status === "Booked" || status === "Confirmed";
}

function assertValidIntervals(intervals: readonly TimeInterval[]) {
  for (const interval of intervals) {
    assertValidInstant(interval.startsAt, "Interval start");
    assertValidInstant(interval.endsAt, "Interval end");
    if (interval.endsAt.getTime() <= interval.startsAt.getTime()) {
      throw new RangeError("Interval end must be after its start.");
    }
  }
}

export function generateSlotGrid(input: SlotGridInput): AvailableSlot[] {
  parseClinicDate(input.clinicDate);
  if (
    !Number.isSafeInteger(input.slotLengthMinutes) ||
    input.slotLengthMinutes <= 0 ||
    input.slotLengthMinutes > 1_440
  ) {
    throw new RangeError("Slot length must be a positive number of minutes.");
  }

  validateWorkingHourRanges(input.workingHours);
  const weekday = getWeekday(input.clinicDate);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: input.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const result: AvailableSlot[] = [];

  for (const range of input.workingHours) {
    if (range.weekday !== weekday) {
      continue;
    }

    for (
      let startMinute = range.startMinute;
      startMinute + input.slotLengthMinutes <= range.endMinute;
      startMinute += input.slotLengthMinutes
    ) {
      const endMinute = startMinute + input.slotLengthMinutes;
      const startsAt = localDateTimeToInstant(
        getLocalDateTime(input.clinicDate, startMinute),
        formatter,
        input.timeZone,
      );
      const endsAt = localDateTimeToInstant(
        getLocalDateTime(input.clinicDate, endMinute),
        formatter,
        input.timeZone,
      );

      if (endsAt.getTime() - startsAt.getTime() !== input.slotLengthMinutes * 60_000) {
        throw new RangeError(
          `A slot crosses a clinic time-zone offset change in ${input.timeZone}; DST handling is deferred.`,
        );
      }

      result.push({ startsAt, endsAt });
    }
  }

  return result;
}

export function listAvailableSlots(input: AvailableSlotsInput): AvailableSlot[] {
  assertValidInstant(input.now, "Current time");
  parseClinicDate(input.clinicDate);
  assertValidIntervals(input.timeOff);
  assertValidIntervals(input.appointments);

  if (isClinicClosedOnDate(input.clinicDate, input.closedDayKeys)) {
    return [];
  }

  return generateSlotGrid(input)
    .filter((slot) => {
      if (slot.startsAt.getTime() < input.now.getTime()) {
        return false;
      }
      if (
        !isWithinPatientBookingWindow(
          slot.startsAt,
          input.now,
          { timeZone: input.timeZone, ...input.bookingWindow },
        )
      ) {
        return false;
      }
      if (input.timeOff.some((interval) => intervalsIntersect(slot, interval))) {
        return false;
      }
      return !input.appointments.some(
        (appointment) =>
          isActiveAppointment(appointment.status) &&
          intervalsIntersect(slot, appointment),
      );
    });
}
