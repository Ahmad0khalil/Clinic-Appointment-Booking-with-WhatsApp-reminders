import { describe, expect, it } from "vitest";

import {
  AppointmentBookingWindowError,
  PatientAppointmentLimitError,
} from "../../../../src/domain/appointments/booking/patient-booking-service";
import { getClinicDateKey, getClinicDateTimeParts } from "../../../../src/domain/time/clinic-time";
import {
  bookingNow,
  bookingSettings,
  createBookingFixture,
  validBookingInput,
} from "./booking-fixtures";
import type { BookingAvailabilityData } from "../../../../src/domain/appointments/booking/patient-booking-types";

function getAvailabilityFor(start: Date): BookingAvailabilityData {
  const clinicDate = getClinicDateKey(start, bookingSettings.timeZone);
  const local = getClinicDateTimeParts(start, bookingSettings.timeZone);
  const minute = local.hour * 60 + local.minute;

  return {
    settings: bookingSettings,
    doctor: {
      id: "doctor-1",
      displayName: "Doctor One",
      active: true,
      slotLengthMinutes: 20,
    },
    workingHours: [
      {
        weekday: new Date(`${clinicDate}T00:00:00.000Z`).getUTCDay(),
        startMinute: minute,
        endMinute: minute + 20,
      },
    ],
    timeOff: [],
    appointments: [],
    closedDayKeys: [],
  };
}

function getClinicDateAfter(days: number) {
  const currentDate = getClinicDateKey(bookingNow, bookingSettings.timeZone);
  const [year, month, day] = currentDate.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day! + days))
    .toISOString()
    .slice(0, 10);
}

describe("patient booking limits", () => {
  it("rejects past slots and slots inside the two-hour minimum advance", async () => {
    const past = createBookingFixture();
    await expect(
      past.service.book({
        ...validBookingInput,
        startsAt: new Date(bookingNow.getTime() - 1),
      }),
    ).rejects.toBeInstanceOf(AppointmentBookingWindowError);

    const insideLeadTime = new Date(bookingNow.getTime() + 120 * 60_000 - 1);
    const leadTimeFixture = createBookingFixture({
      availability: getAvailabilityFor(insideLeadTime),
    });
    await expect(
      leadTimeFixture.service.book({
        ...validBookingInput,
        startsAt: insideLeadTime,
      }),
    ).rejects.toBeInstanceOf(AppointmentBookingWindowError);
  });

  it("accepts the exact two-hour lead-time limit and the full 60-day horizon", async () => {
    const atLeadTime = new Date(bookingNow.getTime() + 120 * 60_000);
    const leadFixture = createBookingFixture({
      availability: getAvailabilityFor(atLeadTime),
    });
    await expect(
      leadFixture.service.book({
        ...validBookingInput,
        startsAt: atLeadTime,
      }),
    ).resolves.toMatchObject({ appointment: { startsAt: atLeadTime } });

    const dateAtHorizon = getClinicDateAfter(60);
    const horizonStart = new Date(`${dateAtHorizon}T06:00:00.000Z`);
    const horizonFixture = createBookingFixture({
      availability: getAvailabilityFor(horizonStart),
    });
    await expect(
      horizonFixture.service.book({
        ...validBookingInput,
        startsAt: horizonStart,
      }),
    ).resolves.toMatchObject({ appointment: { startsAt: horizonStart } });

    const beyondHorizon = new Date(`${getClinicDateAfter(61)}T06:00:00.000Z`);
    await expect(
      horizonFixture.service.book({
        ...validBookingInput,
        startsAt: beyondHorizon,
      }),
    ).rejects.toBeInstanceOf(AppointmentBookingWindowError);
  });

  it("rejects a fourth future active appointment for the same phone number", async () => {
    const fixture = createBookingFixture({
      existingPatient: true,
      futureAppointmentCount: 3,
    });

    await expect(
      fixture.service.book(validBookingInput),
    ).rejects.toBeInstanceOf(PatientAppointmentLimitError);
    expect(fixture.createdAppointments).toHaveLength(0);
  });
});
