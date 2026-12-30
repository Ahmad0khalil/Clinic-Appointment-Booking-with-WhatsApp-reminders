import { NextRequest, NextResponse } from "next/server";

import { staffAuthService } from "../../../../domain/auth/staff-auth-runtime";
import {
  STAFF_SESSION_COOKIE,
  STAFF_SESSION_COOKIE_OPTIONS,
} from "../session-cookie";

export async function POST(request: NextRequest) {
  await staffAuthService.logout(
    request.cookies.get(STAFF_SESSION_COOKIE)?.value,
  );

  const response = NextResponse.json({ ok: true });
  response.cookies.set(STAFF_SESSION_COOKIE, "", {
    ...STAFF_SESSION_COOKIE_OPTIONS,
    maxAge: 0,
  });
  return response;
}
