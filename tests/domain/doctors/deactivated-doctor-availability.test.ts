import { describe, expect, it } from "vitest";

import { createPatientBookingService } from "../../../src/domain/appointments/booking/patient-booking-service";
import type {
  PatientBookingRepository,
  PatientBookingSettings,
  BookingAvailabilityData,
} from "../../../src/domain/appointments/booking/patient-booking-types";

describe("deactivated doctor availability", () => {
  it("hides the doctor from public booking without deleting historical appointments", async () => {
    const settings: PatientBookingSettings = {
      timeZone: "Asia/Damascus",
      defaultCountry: "SY",
      defaultSlotLengthMinutes: 20,
      cancellationWindowMinutes: 180,
      reminderLeadTimeMinutes: 1_440,
      patientMinimumAdvanceMinutes: 120,
      patientMaximumDaysAhead: 60,
      clinicName: "Example Clinic",
    };
    const availability: BookingAvailabilityData = {
      settings,
      doctor: {
        id: "doctor-1",
        displayName: "Doctor One",
        active: false,
        slotLengthMinutes: 20,
      },
      workingHours: [{ weekday: 0, startMinute: 540, endMinute: 600 }],
      timeOff: [],
      appointments: [
        {
          startsAt: new Date("2026-12-13T06:00:00.000Z"),
          endsAt: new Date("2026-12-13T06:20:00.000Z"),
          status: "Completed",
          needsRescheduling: false,
        },
      ],
      closedDayKeys: [],
    };
    const repository: PatientBookingRepository = {
      async getClinicSettings() {
        return settings;
      },
      async getAvailabilityData() {
        return availability;
      },
      async transaction(work) {
        throw new Error(work.name);
      },
    };
    const service = createPatientBookingService(
      repository,
      "https://clinic.example",
      () => new Date("2026-12-18T10:00:00.000Z"),
    );

    await expect(
      service.getAvailableSlots({
        doctorId: "doctor-1",
        clinicDate: "2026-12-20",
        now: new Date("2026-12-18T10:00:00.000Z"),
      }),
    ).rejects.toMatchObject({ name: "DoctorUnavailableError" });
    expect(availability.appointments).toHaveLength(1);
  });
});
