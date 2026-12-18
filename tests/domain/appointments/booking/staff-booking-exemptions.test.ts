import { describe, expect, it } from "vitest";

import {
  AppointmentBookingWindowError,
} from "../../../../src/domain/appointments/booking/patient-booking-service";
import {
  bookingAvailability,
  bookingNow,
  bookingSettings,
  createBookingFixture,
  validBookingInput,
} from "./booking-fixtures";
import { getClinicDateKey, getClinicDateTimeParts } from "../../../../src/domain/time/clinic-time";

const shortNoticeStart = new Date(bookingNow.getTime() + 60 * 60_000);

function getShortNoticeAvailability() {
  const clinicDate = getClinicDateKey(
    shortNoticeStart,
    bookingSettings.timeZone,
  );
  const local = getClinicDateTimeParts(
    shortNoticeStart,
    bookingSettings.timeZone,
  );
  const startMinute = local.hour * 60 + local.minute;

  return {
    ...bookingAvailability,
    workingHours: [
      {
        weekday: new Date(`${clinicDate}T00:00:00.000Z`).getUTCDay(),
        startMinute,
        endMinute: startMinute + 20,
      },
    ],
  };
}

describe("staff booking exemptions", () => {
  it("allows staff to book inside two hours while the public booking is rejected", async () => {
    const fixture = createBookingFixture({
      availability: getShortNoticeAvailability(),
    });
    const input = {
      ...validBookingInput,
      startsAt: shortNoticeStart,
    };

    await expect(fixture.service.book(input)).rejects.toBeInstanceOf(
      AppointmentBookingWindowError,
    );
    await expect(
      fixture.service.bookForStaff(input, "staff-17"),
    ).resolves.toMatchObject({
      appointment: { startsAt: shortNoticeStart },
    });
  });

  it("does not allow staff to book a slot in the past", async () => {
    const fixture = createBookingFixture();

    await expect(
      fixture.service.bookForStaff(
        {
          ...validBookingInput,
          startsAt: new Date(bookingNow.getTime() - 1),
        },
        "staff-17",
      ),
    ).rejects.toBeInstanceOf(AppointmentBookingWindowError);
  });
});
