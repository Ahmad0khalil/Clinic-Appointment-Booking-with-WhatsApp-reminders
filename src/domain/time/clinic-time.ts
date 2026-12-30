export interface ClinicDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export interface ClinicDateRange {
  startsAt: Date;
  endsAt: Date;
}

function assertValidInstant(instant: Date) {
  if (Number.isNaN(instant.getTime())) {
    throw new RangeError("A valid instant is required.");
  }
}

function dateTimeAsUtc(parts: ClinicDateTimeParts) {
  return Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
  );
}

function assertValidDateKey(dateKey: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) {
    throw new RangeError("Clinic dates must use YYYY-MM-DD.");
  }
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    throw new RangeError("Clinic date is not a valid calendar date.");
  }
  return { year, month, day };
}

function clinicLocalTimeToInstant(
  parts: ClinicDateTimeParts,
  timeZone: string,
) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const target = dateTimeAsUtc(parts);
  let candidate = target;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const formatted = formatter.formatToParts(new Date(candidate));
    const localParts: ClinicDateTimeParts = {
      year: Number(formatted.find((part) => part.type === "year")?.value),
      month: Number(formatted.find((part) => part.type === "month")?.value),
      day: Number(formatted.find((part) => part.type === "day")?.value),
      hour: Number(formatted.find((part) => part.type === "hour")?.value),
      minute: Number(formatted.find((part) => part.type === "minute")?.value),
    };
    candidate += target - dateTimeAsUtc(localParts);
  }

  const resolved = getClinicDateTimeParts(new Date(candidate), timeZone);
  if (dateTimeAsUtc(resolved) !== target) {
    throw new RangeError(
      `Clinic-local time does not exist in ${timeZone}; DST handling is deferred.`,
    );
  }
  return new Date(candidate);
}

export function getClinicDateTimeParts(
  instant: Date,
  timeZone: string,
): ClinicDateTimeParts {
  assertValidInstant(instant);

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);

  function getNumericPart(type: keyof ClinicDateTimeParts) {
    const value = parts.find((part) => part.type === type)?.value;
    if (!value) {
      throw new RangeError(`Unable to format the instant in ${timeZone}.`);
    }

    return Number(value);
  }

  return {
    year: getNumericPart("year"),
    month: getNumericPart("month"),
    day: getNumericPart("day"),
    hour: getNumericPart("hour"),
    minute: getNumericPart("minute"),
  };
}

export function getClinicDateKey(instant: Date, timeZone: string): string {
  const { year, month, day } = getClinicDateTimeParts(instant, timeZone);
  return [
    String(year).padStart(4, "0"),
    String(month).padStart(2, "0"),
    String(day).padStart(2, "0"),
  ].join("-");
}

export function getClinicDateRange(
  dateKey: string,
  timeZone: string,
): ClinicDateRange {
  const { year, month, day } = assertValidDateKey(dateKey);
  const start = clinicLocalTimeToInstant(
    { year, month, day, hour: 0, minute: 0 },
    timeZone,
  );
  const nextDate = new Date(Date.UTC(year, month - 1, day + 1));
  const end = clinicLocalTimeToInstant(
    {
      year: nextDate.getUTCFullYear(),
      month: nextDate.getUTCMonth() + 1,
      day: nextDate.getUTCDate(),
      hour: 0,
      minute: 0,
    },
    timeZone,
  );
  return { startsAt: start, endsAt: end };
}

export function clinicDateTimeToInstant(
  localDateTime: string,
  timeZone: string,
) {
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(localDateTime);
  if (!match) {
    throw new RangeError("Clinic-local date and time are invalid.");
  }
  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const parts: ClinicDateTimeParts = {
    year: Number(yearText),
    month: Number(monthText),
    day: Number(dayText),
    hour: Number(hourText),
    minute: Number(minuteText),
  };
  assertValidDateKey(localDateTime.slice(0, 10));
  if (parts.hour > 23 || parts.minute > 59) {
    throw new RangeError("Clinic-local date and time are invalid.");
  }
  return clinicLocalTimeToInstant(parts, timeZone);
}

export function formatClinicDateTime(
  instant: Date,
  timeZone: string,
  locale = "en",
): string {
  assertValidInstant(instant);
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(instant);
}
