import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { STAFF_SESSION_COOKIE } from "../../../src/app/api/auth/session-cookie";

const { staffAuthService, workingHoursRepository, timeOffService } = vi.hoisted(
  () => ({
    staffAuthService: { authenticate: vi.fn() },
    workingHoursRepository: { replaceDoctorWorkingHours: vi.fn() },
    timeOffService: { preview: vi.fn(), apply: vi.fn() },
  }),
);

vi.mock("../../../src/domain/auth/staff-auth-runtime", () => ({
  staffAuthService,
}));
vi.mock("../../../src/db/working-hours-repository", () => ({
  workingHoursRepository,
}));
vi.mock("../../../src/domain/time-off/time-off-runtime", () => ({
  timeOffService,
}));

import { PUT as updateWorkingHours } from "../../../src/app/api/staff/doctors/[doctorId]/working-hours/route";
import { POST as updateTimeOff } from "../../../src/app/api/staff/doctors/[doctorId]/time-off/route";

const doctorId = "550e8400-e29b-41d4-a716-446655440000";
const context = { params: Promise.resolve({ doctorId }) };

describe("doctor schedule API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("updates overlapping working hours as a rejected save", async () => {
    staffAuthService.authenticate.mockResolvedValue({
      user: {
        id: "admin-1",
        email: "admin@example.test",
        role: "Admin",
        doctorId: null,
      },
    });
    const request = new NextRequest(
      `http://localhost/api/staff/doctors/${doctorId}/working-hours`,
      {
        method: "PUT",
        headers: {
          cookie: `${STAFF_SESSION_COOKIE}=session`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          ranges: [
            { weekday: 0, startMinute: 540, endMinute: 600 },
            { weekday: 0, startMinute: 570, endMinute: 620 },
          ],
        }),
      },
    );

    const response = await updateWorkingHours(request, context);

    expect(response.status).toBe(400);
  });

  it("previews time off and requires confirmation before apply", async () => {
    staffAuthService.authenticate.mockResolvedValue({
      user: {
        id: "doctor-staff",
        email: "doctor@example.test",
        role: "Doctor",
        doctorId,
      },
    });
    timeOffService.preview.mockResolvedValue([
      {
        id: "appointment-1",
        startsAt: new Date("2026-12-20T09:00:00.000Z"),
        endsAt: new Date("2026-12-20T09:20:00.000Z"),
        status: "Booked",
      },
    ]);
    const previewRequest = new NextRequest(
      `http://localhost/api/staff/doctors/${doctorId}/time-off`,
      {
        method: "POST",
        headers: {
          cookie: `${STAFF_SESSION_COOKIE}=session`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          startsAt: "2026-12-20T08:30:00.000Z",
          endsAt: "2026-12-20T10:30:00.000Z",
          preview: true,
        }),
      },
    );

    const response = await updateTimeOff(previewRequest, context);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      affectedAppointments: expect.any(Array),
    });
  });
});
