import { NextRequest, NextResponse } from "next/server";

import { staffAuthService } from "../../../../domain/auth/staff-auth-runtime";
import {
  STAFF_SESSION_COOKIE,
  STAFF_SESSION_COOKIE_OPTIONS,
} from "../session-cookie";
import { rateLimitService } from "../../../../domain/rate-limits/rate-limit-runtime";
import { getRequestIp } from "../../../../domain/rate-limits/request-ip";

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("email" in body) ||
    !("password" in body) ||
    typeof body.email !== "string" ||
    typeof body.password !== "string" ||
    !body.email.trim() ||
    !body.password
  ) {
    return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
  }

  const accountAllowed = await rateLimitService.consume(
    "staff-login",
    body.email.trim().toLowerCase(),
    new Date(),
    5,
    15 * 60_000,
  );
  if (!accountAllowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please try again later." },
      { status: 429 },
    );
  }

  const session = await staffAuthService.login(body.email, body.password);
  if (!session) {
    return NextResponse.json(
      { error: "Invalid email or password." },
      { status: 401 },
    );
  }

  const response = NextResponse.json({ user: session.user });
  response.cookies.set(
    STAFF_SESSION_COOKIE,
    session.token,
    STAFF_SESSION_COOKIE_OPTIONS,
  );
  return response;
}
