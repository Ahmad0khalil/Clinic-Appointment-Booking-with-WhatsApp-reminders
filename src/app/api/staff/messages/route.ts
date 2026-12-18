import { NextRequest, NextResponse } from "next/server";

import { messageLogRepository } from "../../../../db/message-log-repository";
import { canStaffPerform } from "../../../../domain/auth/staff-permissions";
import { staffAuthService } from "../../../../domain/auth/staff-auth-runtime";
import { STAFF_SESSION_COOKIE } from "../../auth/session-cookie";

export async function GET(request: NextRequest) {
  const session = await staffAuthService.authenticate(
    request.cookies.get(STAFF_SESSION_COOKIE)?.value,
  );
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }

  if (!canStaffPerform({ ...session.user, active: true }, "viewMessages")) {
    return NextResponse.json(
      { error: "You do not have permission to view messages." },
      { status: 403 },
    );
  }

  const messages = await messageLogRepository.listForStaff();
  return NextResponse.json({ messages });
}
