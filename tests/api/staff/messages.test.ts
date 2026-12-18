import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { staffAuthService, messageLogRepository } = vi.hoisted(() => ({
  staffAuthService: {
    authenticate: vi.fn(),
  },
  messageLogRepository: {
    listForStaff: vi.fn(),
  },
}));

vi.mock("../../../src/domain/auth/staff-auth-runtime", () => ({
  staffAuthService,
}));
vi.mock("../../../src/db/message-log-repository", () => ({
  messageLogRepository,
}));

import { GET } from "../../../src/app/api/staff/messages/route";
import { STAFF_SESSION_COOKIE } from "../../../src/app/api/auth/session-cookie";

const entry = {
  id: "message-1",
  appointmentId: "appointment-1",
  messageType: "Reminder",
  appointmentStartAt: new Date("2026-12-20T09:00:00.000Z"),
  language: "English",
  renderedText: "Reminder with patient action links.",
  status: "Sent",
  attemptCount: 1,
  nextAttemptAt: null,
  providerReference: "mock:message-1",
  lastError: null,
  createdAt: new Date("2026-12-18T10:00:00.000Z"),
};

describe("staff message log endpoint", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("exposes rendered messages to authorized receptionist users without phone numbers", async () => {
    staffAuthService.authenticate.mockResolvedValue({
      user: {
        id: "staff-1",
        email: "receptionist@example.test",
        role: "Receptionist",
        doctorId: null,
      },
    });
    messageLogRepository.listForStaff.mockResolvedValue([entry]);
    const request = new NextRequest("http://localhost/api/staff/messages", {
      headers: { cookie: `${STAFF_SESSION_COOKIE}=x` },
    });

    const response = await GET(request);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({
      messages: [
        {
          ...entry,
          appointmentStartAt: "2026-12-20T09:00:00.000Z",
          createdAt: "2026-12-18T10:00:00.000Z",
        },
      ],
    });
    expect(JSON.stringify(body)).not.toContain("phoneE164");
  });

  it("rejects unauthenticated and unauthorized staff users", async () => {
    const request = new NextRequest("http://localhost/api/staff/messages");

    staffAuthService.authenticate.mockResolvedValue(null);
    expect((await GET(request)).status).toBe(401);

    staffAuthService.authenticate.mockResolvedValue({
      user: {
        id: "doctor-staff",
        email: "doctor@example.test",
        role: "Doctor",
        doctorId: "doctor-1",
      },
    });
    expect((await GET(request)).status).toBe(403);
    expect(messageLogRepository.listForStaff).not.toHaveBeenCalled();
  });
});
