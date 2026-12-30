import { NextRequest, NextResponse } from "next/server";

import { staffAuthService } from "../../../../domain/auth/staff-auth-runtime";
import {
  STAFF_SESSION_COOKIE,
  STAFF_SESSION_COOKIE_OPTIONS,
} from "../session-cookie";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(STAFF_SESSION_COOKIE)?.value;
  const session = await staffAuthService.authenticate(token);

  if (!session) {
    const response = NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
    if (token) {
      response.cookies.set(STAFF_SESSION_COOKIE, "", {
        ...STAFF_SESSION_COOKIE_OPTIONS,
        maxAge: 0,
      });
    }
    return response;
  }

  return NextResponse.json({ user: session.user });
}
