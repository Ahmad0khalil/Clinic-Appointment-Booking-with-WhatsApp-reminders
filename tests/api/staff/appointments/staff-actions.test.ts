import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { STAFF_SESSION_COOKIE } from "../../../../src/app/api/auth/session-cookie";

const { staffAuthService, staffActionService } = vi.hoisted(() => ({
  staffAuthService: { authenticate: vi.fn() },
  staffActionService: {
    cancel: vi.fn(),
    changeStatus: vi.fn(),
    reschedule: vi.fn(),
  },
}));

vi.mock("../../../../src/domain/auth/staff-auth-runtime", () => ({
  staffAuthService,
}));
vi.mock(
  "../../../../src/domain/appointments/staff-actions/staff-action-runtime",
  () => ({ staffActionService }),
);

import { POST as cancelAppointment } from "../../../../src/app/api/staff/appointments/[appointmentId]/cancel/route";
import { POST as changeAppointmentStatus } from "../../../../src/app/api/staff/appointments/[appointmentId]/status/route";
import { POST as rescheduleAppointment } from "../../../../src/app/api/staff/appointments/[appointmentId]/reschedule/route";

const cancelContext = {
  params: Promise.resolve({ appointmentId: "appointment-1" }),
};
const statusContext = {
  params: Promise.resolve({ appointmentId: "appointment-1" }),
};
const rescheduleContext = {
  params: Promise.resolve({ appointmentId: "appointment-1" }),
};

function authenticatedRequest(body?: unknown) {
  return new NextRequest(
    "http://localhost/api/staff/appointments/appointment-1/status",
    {
      method: "POST",
      headers: {
        cookie: `${STAFF_SESSION_COOKIE}=test-session`,
        "content-type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
  );
}

describe("staff appointment action routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("authenticates cancellation and supplies the staff identity", async () => {
    staffAuthService.authenticate.mockResolvedValue({
      user: {
        id: "staff-1",
        email: "reception@example.test",
        role: "Receptionist",
        doctorId: null,
      },
    });
    staffActionService.cancel.mockResolvedValue({
      kind: "cancelled",
      status: "Cancelled",
    });

    const response = await cancelAppointment(
      authenticatedRequest(),
      cancelContext,
    );

    expect(response.status).toBe(200);
    expect(staffActionService.cancel).toHaveBeenCalledWith(
      "appointment-1",
      expect.objectContaining({ id: "staff-1", active: true }),
    );
  });

  it("rejects unauthenticated status changes", async () => {
    staffAuthService.authenticate.mockResolvedValue(null);
    const response = await changeAppointmentStatus(
      authenticatedRequest({ status: "Completed" }),
      statusContext,
    );

    expect(response.status).toBe(401);
    expect(staffActionService.changeStatus).not.toHaveBeenCalled();
  });

  it("maps Completed and No-show status values", async () => {
    staffAuthService.authenticate.mockResolvedValue({
      user: {
        id: "staff-2",
        email: "doctor@example.test",
        role: "Doctor",
        doctorId: "doctor-1",
      },
    });
    staffActionService.changeStatus.mockResolvedValue({
      kind: "changed",
      status: "Completed",
    });

    const response = await changeAppointmentStatus(
      authenticatedRequest({ status: "Completed" }),
      statusContext,
    );

    expect(response.status).toBe(200);
    expect(staffActionService.changeStatus).toHaveBeenCalledWith(
      "appointment-1",
      "Completed",
      expect.objectContaining({ id: "staff-2", active: true }),
    );
  });

  it("validates and submits a reschedule time", async () => {
    staffAuthService.authenticate.mockResolvedValue({
      user: {
        id: "staff-1",
        email: "reception@example.test",
        role: "Receptionist",
        doctorId: null,
      },
    });
    staffActionService.reschedule.mockResolvedValue({
      kind: "rescheduled",
      status: "Booked",
    });
    const request = new NextRequest(
      "http://localhost/api/staff/appointments/appointment-1/reschedule",
      {
        method: "POST",
        headers: {
          cookie: `${STAFF_SESSION_COOKIE}=test-session`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          startsAt: "2026-12-20T08:00:00.000Z",
        }),
      },
    );

    const response = await rescheduleAppointment(request, rescheduleContext);

    expect(response.status).toBe(200);
    expect(staffActionService.reschedule).toHaveBeenCalledWith(
      "appointment-1",
      new Date("2026-12-20T08:00:00.000Z"),
      expect.objectContaining({ id: "staff-1", active: true }),
    );
  });
});
