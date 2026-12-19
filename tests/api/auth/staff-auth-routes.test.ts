import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { staffAuthService, rateLimitService } = vi.hoisted(() => ({
  staffAuthService: {
    login: vi.fn(),
    authenticate: vi.fn(),
    logout: vi.fn(),
  },
  rateLimitService: { consume: vi.fn() },
}));

vi.mock("../../../src/domain/auth/staff-auth-runtime", () => ({
  staffAuthService,
}));
vi.mock("../../../src/domain/rate-limits/rate-limit-runtime", () => ({
  rateLimitService,
}));

import { POST as login } from "../../../src/app/api/auth/login/route";
import { POST as logout } from "../../../src/app/api/auth/logout/route";
import { GET as getSession } from "../../../src/app/api/auth/session/route";
import { STAFF_SESSION_COOKIE } from "../../../src/app/api/auth/session-cookie";

const sessionUser = {
  id: "staff-1",
  email: "admin@example.test",
  role: "Admin",
  doctorId: null,
};

describe("staff authentication routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rateLimitService.consume.mockResolvedValue(true);
  });

  it("sets a Secure, HttpOnly session cookie after successful login", async () => {
    staffAuthService.login.mockResolvedValue({
      token: "a".repeat(43),
      user: sessionUser,
    });
    const request = new NextRequest("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: sessionUser.email, password: "secret" }),
    });

    const response = await login(request);
    expect(response.status).toBe(200);
    expect(response.cookies.get(STAFF_SESSION_COOKIE)?.value).toBe("a".repeat(43));
    const cookieHeader = response.headers.get("set-cookie");
    expect(cookieHeader).toContain("HttpOnly");
    expect(cookieHeader).toContain("Secure");
    expect(cookieHeader).toContain("SameSite=lax");
    expect(cookieHeader).toContain("Path=/");
  });

  it("returns only the current authenticated staff user from the session route", async () => {
    staffAuthService.authenticate.mockResolvedValue({ user: sessionUser });
    const request = new NextRequest("http://localhost/api/auth/session", {
      headers: { cookie: `${STAFF_SESSION_COOKIE}=${"b".repeat(43)}` },
    });

    const response = await getSession(request);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ user: sessionUser });
    expect(staffAuthService.authenticate).toHaveBeenCalledWith("b".repeat(43));
  });

  it("revokes the server session and clears the cookie on logout", async () => {
    const request = new NextRequest("http://localhost/api/auth/logout", {
      method: "POST",
      headers: { cookie: `${STAFF_SESSION_COOKIE}=${"c".repeat(43)}` },
    });

    const response = await logout(request);
    expect(response.status).toBe(200);
    expect(staffAuthService.logout).toHaveBeenCalledWith("c".repeat(43));
    expect(response.cookies.get(STAFF_SESSION_COOKIE)?.maxAge).toBe(0);
  });
});
