import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { STAFF_SESSION_COOKIE } from "../../../../src/app/api/auth/session-cookie";

const { staffAuthService, patientBookingService } = vi.hoisted(() => ({
  staffAuthService: {
    authenticate: vi.fn(),
  },
  patientBookingService: {
    book: vi.fn(),
    bookForStaff: vi.fn(),
    getAvailableSlots: vi.fn(),
    getAvailableSlotsForInstant: vi.fn(),
  },
}));

vi.mock("../../../../src/domain/auth/staff-auth-runtime", () => ({
  staffAuthService,
}));
vi.mock(
  "../../../../src/domain/appointments/booking/patient-booking-runtime",
  () => ({ patientBookingService }),
);

import { POST } from "../../../../src/app/api/staff/appointments/route";

const body = {
  doctorId: "550e8400-e29b-41d4-a716-446655440000",
  startsAt: "2026-12-20T06:00:00.000Z",
  fullName: "Patient One",
  phoneNumber: "0944123456",
  language: "en",
  patientAgreedByPhone: true,
};

function createRequest() {
  return new NextRequest("http://localhost/api/staff/appointments", {
    method: "POST",
    headers: {
      cookie: `${STAFF_SESSION_COOKIE}=test-session`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

describe("staff manual booking endpoint", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows receptionist and admin bookings and supplies the authenticated staff ID", async () => {
    patientBookingService.bookForStaff.mockResolvedValue({
      appointment: {
        id: "appointment-1",
        patientName: "Patient One",
        doctorName: "Doctor One",
        status: "Booked",
        startsAt: new Date(body.startsAt),
        endsAt: new Date("2026-12-20T06:20:00.000Z"),
        timeZone: "Asia/Damascus",
      },
      cancelLink: "https://clinic.example/api/public/links/token",
    });

    for (const role of ["Receptionist", "Admin"] as const) {
      staffAuthService.authenticate.mockResolvedValueOnce({
        user: {
          id: `staff-${role.toLowerCase()}`,
          email: `${role.toLowerCase()}@example.test`,
          role,
          doctorId: null,
        },
      });

      const response = await POST(createRequest());

      expect(response.status).toBe(201);
      expect(patientBookingService.bookForStaff).toHaveBeenLastCalledWith(
        {
          doctorId: body.doctorId,
          startsAt: new Date(body.startsAt),
          fullName: body.fullName,
          phoneNumber: body.phoneNumber,
          language: "English",
          patientAgreedByPhone: true,
        },
        `staff-${role.toLowerCase()}`,
      );
    }
  });

  it("rejects unauthenticated users and doctors", async () => {
    staffAuthService.authenticate.mockResolvedValueOnce(null);
    expect((await POST(createRequest())).status).toBe(401);

    staffAuthService.authenticate.mockResolvedValueOnce({
      user: {
        id: "doctor-staff",
        email: "doctor@example.test",
        role: "Doctor",
        doctorId: "550e8400-e29b-41d4-a716-446655440000",
      },
    });
    expect((await POST(createRequest())).status).toBe(403);
    expect(patientBookingService.bookForStaff).not.toHaveBeenCalled();
  });

  it("returns field errors for a malformed phone-agreement value", async () => {
    staffAuthService.authenticate.mockResolvedValue({
      user: {
        id: "staff-1",
        email: "receptionist@example.test",
        role: "Receptionist",
        doctorId: null,
      },
    });
    const request = new NextRequest(
      "http://localhost/api/staff/appointments",
      {
        method: "POST",
        headers: {
          cookie: `${STAFF_SESSION_COOKIE}=test-session`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          ...body,
          patientAgreedByPhone: "yes",
        }),
      },
    );

    const response = await POST(request);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      fieldErrors: { patientAgreedByPhone: expect.any(String) },
    });
    expect(patientBookingService.bookForStaff).not.toHaveBeenCalled();
  });
});
