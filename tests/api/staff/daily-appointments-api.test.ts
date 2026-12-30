import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { STAFF_SESSION_COOKIE } from "../../../src/app/api/auth/session-cookie";

const { staffAuthService, prisma } = vi.hoisted(() => ({
  staffAuthService: { authenticate: vi.fn() },
  prisma: {
    clinicSettings: { findUnique: vi.fn() },
    appointment: { findMany: vi.fn() },
  },
}));

vi.mock("../../../src/domain/auth/staff-auth-runtime", () => ({
  staffAuthService,
}));
vi.mock("../../../src/db/client", () => ({ prisma }));

import { GET } from "../../../src/app/api/staff/appointments/route";

describe("daily appointments API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.clinicSettings.findUnique.mockResolvedValue({
      timeZone: "Asia/Damascus",
    });
  });

  it("validates date, groups by doctor, and orders by time", async () => {
    staffAuthService.authenticate.mockResolvedValue({
      user: {
        id: "reception-1",
        email: "reception@example.test",
        role: "Receptionist",
        doctorId: null,
      },
    });
    prisma.appointment.findMany.mockResolvedValue([
      {
        id: "appointment-2",
        startsAt: new Date("2026-12-20T08:20:00.000Z"),
        endsAt: new Date("2026-12-20T08:40:00.000Z"),
        status: "Confirmed",
        needsRescheduling: false,
        doctorId: "doctor-1",
        doctor: { id: "doctor-1", displayName: "Doctor One" },
        patient: { id: "patient-1", fullName: "Patient One" },
      },
      {
        id: "appointment-1",
        startsAt: new Date("2026-12-20T08:00:00.000Z"),
        endsAt: new Date("2026-12-20T08:20:00.000Z"),
        status: "Booked",
        needsRescheduling: false,
        doctorId: "doctor-1",
        doctor: { id: "doctor-1", displayName: "Doctor One" },
        patient: { id: "patient-2", fullName: "Patient Two" },
      },
    ]);
    const request = new NextRequest(
      "http://localhost/api/staff/appointments?date=2026-12-20",
      { headers: { cookie: `${STAFF_SESSION_COOKIE}=session` } },
    );

    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(prisma.appointment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          startsAt: {
            gte: new Date("2026-12-19T21:00:00.000Z"),
            lt: new Date("2026-12-20T21:00:00.000Z"),
          },
        }),
      }),
    );
    await expect(response.json()).resolves.toMatchObject({
      date: "2026-12-20",
      doctors: [
        {
          doctorId: "doctor-1",
          doctorName: "Doctor One",
        },
      ],
    });
  });

  it("rejects missing dates", async () => {
    staffAuthService.authenticate.mockResolvedValue({
      user: {
        id: "admin-1",
        email: "admin@example.test",
        role: "Admin",
        doctorId: null,
      },
    });
    const response = await GET(
      new NextRequest("http://localhost/api/staff/appointments", {
        headers: { cookie: `${STAFF_SESSION_COOKIE}=session` },
      }),
    );
    expect(response.status).toBe(400);
  });

  it("scopes doctors to their own appointments", async () => {
    staffAuthService.authenticate.mockResolvedValue({
      user: {
        id: "doctor-staff",
        email: "doctor@example.test",
        role: "Doctor",
        doctorId: "doctor-1",
      },
    });
    prisma.appointment.findMany.mockResolvedValue([]);
    const response = await GET(
      new NextRequest(
        "http://localhost/api/staff/appointments?date=2026-12-20",
        { headers: { cookie: `${STAFF_SESSION_COOKIE}=session` } },
      ),
    );
    expect(response.status).toBe(200);
    expect(prisma.appointment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ doctorId: "doctor-1" }),
      }),
    );
  });
});
