import type { ClinicSettings } from "../settings/clinic-settings";
import { getClinicDateKey } from "./clinic-time";

type BookingWindowSettings = Pick<
  ClinicSettings,
  "timeZone" | "patientMinimumAdvanceMinutes" | "patientMaximumDaysAhead"
>;

function assertValidDate(date: Date) {
  if (Number.isNaN(date.getTime())) {
    throw new RangeError("A valid instant is required.");
  }
}

function addCalendarDays(dateKey: string, days: number) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return [
    String(date.getUTCFullYear()).padStart(4, "0"),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

function validateSettings(settings: BookingWindowSettings) {
  if (
    !Number.isSafeInteger(settings.patientMinimumAdvanceMinutes) ||
    settings.patientMinimumAdvanceMinutes < 0
  ) {
    throw new RangeError("Minimum advance must be a non-negative integer.");
  }
  if (
    !Number.isSafeInteger(settings.patientMaximumDaysAhead) ||
    settings.patientMaximumDaysAhead < 0
  ) {
    throw new RangeError("Maximum days ahead must be a non-negative integer.");
  }
}

export function isWithinPatientBookingWindow(
  slotStart: Date,
  now: Date,
  settings: BookingWindowSettings,
): boolean {
  assertValidDate(slotStart);
  assertValidDate(now);
  validateSettings(settings);

  const minimumStart =
    now.getTime() + settings.patientMinimumAdvanceMinutes * 60_000;
  if (slotStart.getTime() < minimumStart) {
    return false;
  }

  const latestBookableDate = addCalendarDays(
    getClinicDateKey(now, settings.timeZone),
    settings.patientMaximumDaysAhead,
  );
  return getClinicDateKey(slotStart, settings.timeZone) <= latestBookableDate;
}
