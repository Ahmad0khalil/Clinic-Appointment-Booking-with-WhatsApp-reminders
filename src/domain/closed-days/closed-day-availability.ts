export function isClinicClosedOnDate(
  clinicDate: string,
  closedDayKeys: readonly string[],
) {
  return closedDayKeys.includes(clinicDate);
}
