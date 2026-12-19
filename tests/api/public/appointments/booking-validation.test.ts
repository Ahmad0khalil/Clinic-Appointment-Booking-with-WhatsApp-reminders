import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  AppointmentSlotUnavailableError,
} from "../../../../src/domain/appointments/booking/patient-booking-service";
import {
  createBookingFixture,
  validBookingInput,
} from "../../../domain/appointments/booking/booking-fixtures";

const { patientBookingService, rateLimitService } = vi.hoisted(() => ({
  patientBookingService: {
    book: vi.fn(),
    getAvailableSlots: vi.fn(),
    getAvailableSlotsForInstant: vi.fn(),
  },
  rateLimitService: { consume: vi.fn() },
}));

vi.mock("../../../../src/domain/appointments/booking/patient-booking-runtime", () => ({
  patientBookingService,
}));
vi.mock("../../../../src/domain/rate-limits/rate-limit-runtime", () => ({
  rateLimitService,
}));

import { POST } from "../../../../src/app/api/public/appointments/route";

describe("public patient booking endpoint validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rateLimitService.consume.mockResolvedValue(true);
  });

  it("returns HTTP 429 with a friendly response when an IP limit is exceeded", async () => {
    rateLimitService.consume.mockResolvedValueOnce(false);
    const request = new NextRequest(
      "http://localhost/api/public/appointments",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(validBookingInput),
      },
    );

    const response = await POST(request);

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual({
      error: "Too many requests. Please try again later.",
    });
  });

  it("returns appointment details and a cancel link on success", async () => {
    const fixture = createBookingFixture();
    patientBookingService.book.mockImplementation(fixture.service.book);
    const request = new NextRequest(
      "http://localhost/api/public/appointments",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...validBookingInput,
          doctorId: "550e8400-e29b-41d4-a716-446655440000",
          startsAt: validBookingInput.startsAt.toISOString(),
          language: "en",
          whatsappConsent: false,
        }),
      },
    );

    const response = await POST(request);

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      appointment: {
        status: "Booked",
        patientName: "Patient One",
        doctorName: "Doctor One",
      },
      cancelLink: expect.stringContaining("/api/public/links/"),
    });
  });

  it("returns an invalid phone as a field error and creates nothing", async () => {
    const fixture = createBookingFixture();
    patientBookingService.book.mockImplementation(fixture.service.book);
    const request = new NextRequest(
      "http://localhost/api/public/appointments",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...validBookingInput,
          doctorId: "550e8400-e29b-41d4-a716-446655440000",
          startsAt: validBookingInput.startsAt.toISOString(),
          phoneNumber: "not-a-phone",
        }),
      },
    );

    const response = await POST(request);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      fieldErrors: { phoneNumber: expect.any(String) },
    });
    expect(fixture.createdPatients).toHaveLength(0);
    expect(fixture.createdAppointments).toHaveLength(0);
  });

  it("rejects malformed language and consent values before calling the service", async () => {
    const request = new NextRequest(
      "http://localhost/api/public/appointments",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...validBookingInput,
          doctorId: "550e8400-e29b-41d4-a716-446655440000",
          startsAt: validBookingInput.startsAt.toISOString(),
          language: "fr",
          whatsappConsent: "yes",
        }),
      },
    );

    const response = await POST(request);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      fieldErrors: {
        language: expect.any(String),
        whatsappConsent: expect.any(String),
      },
    });
    expect(patientBookingService.book).not.toHaveBeenCalled();
  });

  it("returns the AC-1.3 conflict and fresh availability", async () => {
    const freshSlots = [
      {
        startsAt: new Date("2026-12-20T06:20:00.000Z"),
        endsAt: new Date("2026-12-20T06:40:00.000Z"),
      },
    ];
    patientBookingService.book.mockRejectedValue(
      new AppointmentSlotUnavailableError(),
    );
    patientBookingService.getAvailableSlotsForInstant.mockResolvedValue(
      freshSlots,
    );
    const request = new NextRequest(
      "http://localhost/api/public/appointments",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...validBookingInput,
          doctorId: "550e8400-e29b-41d4-a716-446655440000",
          startsAt: validBookingInput.startsAt.toISOString(),
        }),
      },
    );

    const response = await POST(request);

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: "This slot is no longer available.",
      availableSlots: [
        {
          startsAt: freshSlots[0]?.startsAt.toISOString(),
          endsAt: freshSlots[0]?.endsAt.toISOString(),
        },
      ],
    });
  });
});
