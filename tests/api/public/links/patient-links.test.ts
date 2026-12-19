import { beforeEach, describe, expect, it, vi } from "vitest";

const { patientActionService, rateLimitService } = vi.hoisted(() => ({
  patientActionService: {
    getLinkStatus: vi.fn(),
    performLinkAction: vi.fn(),
  },
  rateLimitService: { consume: vi.fn() },
}));

vi.mock(
  "../../../../src/domain/appointments/patient-actions/patient-action-runtime",
  () => ({ patientActionService }),
);
vi.mock("../../../../src/domain/rate-limits/rate-limit-runtime", () => ({
  rateLimitService,
}));

import {
  GET,
  POST,
} from "../../../../src/app/api/public/links/[token]/route";

const routeContext = { params: Promise.resolve({ token: "a".repeat(43) }) };

describe("patient appointment links API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rateLimitService.consume.mockResolvedValue(true);
  });

  it("returns current status and allowed action for a valid link", async () => {
    patientActionService.getLinkStatus.mockResolvedValue({
      action: "Cancel",
      status: "Booked",
      startsAt: new Date("2026-12-20T06:00:00.000Z"),
      endsAt: new Date("2026-12-20T06:20:00.000Z"),
      actionAllowed: true,
    });

    const response = await GET(
      new Request("https://clinic.example/api/public/links/token"),
      routeContext,
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      action: "Cancel",
      status: "Booked",
      actionAllowed: true,
    });
  });

  it("returns a generic response without appointment information for invalid links", async () => {
    patientActionService.getLinkStatus.mockResolvedValue(null);

    const response = await GET(
      new Request("https://clinic.example/api/public/links/invalid"),
      routeContext,
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: "Link not valid.",
    });
  });

  it("requires a separate POST to confirm a cancellation", async () => {
    patientActionService.performLinkAction.mockResolvedValue({
      kind: "changed",
      status: "Cancelled",
    });

    const response = await POST(
      new Request("https://clinic.example/api/public/links/token", {
        method: "POST",
      }),
      routeContext,
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      status: "Cancelled",
      actionAllowed: false,
    });
  });

  it("returns the late-cancellation instruction without changing status", async () => {
    patientActionService.performLinkAction.mockResolvedValue({
      kind: "late-cancellation",
      status: "Booked",
    });

    const response = await POST(
      new Request("https://clinic.example/api/public/links/token", {
        method: "POST",
      }),
      routeContext,
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      status: "Booked",
      actionAllowed: false,
      message: "Please call the clinic to cancel.",
    });
  });
});
