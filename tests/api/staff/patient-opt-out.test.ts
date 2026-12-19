import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { STAFF_SESSION_COOKIE } from "../../../src/app/api/auth/session-cookie";

const { staffAuthService, patientConsentService } = vi.hoisted(() => ({
  staffAuthService: { authenticate: vi.fn() },
  patientConsentService: { optOutPatient: vi.fn() },
}));

vi.mock("../../../src/domain/auth/staff-auth-runtime", () => ({
  staffAuthService,
}));
vi.mock("../../../src/domain/consent/consent-runtime", () => ({
  patientConsentService,
}));

import { POST } from "../../../src/app/api/staff/patients/[patientId]/opt-out/route";

const patientId = "550e8400-e29b-41d4-a716-446655440000";

describe("staff patient opt-out API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows staff with consent permission to opt a patient out", async () => {
    staffAuthService.authenticate.mockResolvedValue({
      user: {
        id: "staff-1",
        email: "reception@example.test",
        role: "Receptionist",
        doctorId: null,
      },
    });
    patientConsentService.optOutPatient.mockResolvedValue(undefined);
    const request = new NextRequest(
      `http://localhost/api/staff/patients/${patientId}/opt-out`,
      {
        method: "POST",
        headers: { cookie: `${STAFF_SESSION_COOKIE}=session` },
      },
    );
    const response = await POST(request, {
      params: Promise.resolve({ patientId }),
    });

    expect(response.status).toBe(200);
    expect(patientConsentService.optOutPatient).toHaveBeenCalledWith(patientId);
  });
});
