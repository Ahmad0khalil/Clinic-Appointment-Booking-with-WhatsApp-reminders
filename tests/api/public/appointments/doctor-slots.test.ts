import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppointmentStatus } from "../../../../src/generated/prisma/client";
import {
  bookingAvailability,
  bookingNow,
  createBookingFixture,
} from "../../../domain/appointments/booking/booking-fixtures";

const { patientBookingService, prisma } = vi.hoisted(() => ({
  patientBookingService: {
    book: vi.fn(),
    getAvailableSlots: vi.fn(),
    getAvailableSlotsForInstant: vi.fn(),
  },
  prisma: {
    clinicSettings: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("../../../../src/domain/appointments/booking/patient-booking-runtime", () => ({
  patientBookingService,
}));
vi.mock("../../../../src/db/client", () => ({ prisma }));

import { GET } from "../../../../src/app/api/public/doctors/[doctorId]/slots/route";

describe("public doctor slots endpoint", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(bookingNow);
    prisma.clinicSettings.findUnique.mockResolvedValue({
      timeZone: "Asia/Damascus",
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns nine working-hour slots minus an active appointment", async () => {
    const fixture = createBookingFixture({
      availability: {
        ...bookingAvailability,
        workingHours: [{ weekday: 0, startMinute: 540, endMinute: 720 }],
        appointments: [
          {
            startsAt: new Date("2026-12-20T06:20:00.000Z"),
            endsAt: new Date("2026-12-20T06:40:00.000Z"),
            status: AppointmentStatus.Booked,
          },
        ],
      },
    });
    patientBookingService.getAvailableSlots.mockImplementation(
      fixture.service.getAvailableSlots,
    );
    const request = new NextRequest(
      "http://localhost/api/public/doctors/550e8400-e29b-41d4-a716-446655440000/slots?date=2026-12-20",
    );

    const response = await GET(request, {
      params: Promise.resolve({
        doctorId: "550e8400-e29b-41d4-a716-446655440000",
      }),
    });

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.slots).toHaveLength(8);
    expect(
      body.slots.map((slot: { startsAt: string }) => slot.startsAt),
    ).not.toContain("2026-12-20T06:20:00.000Z");
    expect(patientBookingService.getAvailableSlots).toHaveBeenCalledWith({
      doctorId: "550e8400-e29b-41d4-a716-446655440000",
      clinicDate: "2026-12-20",
      now: expect.any(Date),
    });
  });
});
