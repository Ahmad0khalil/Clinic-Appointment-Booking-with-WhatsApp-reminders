import { NextRequest, NextResponse } from "next/server";

import { STAFF_SESSION_COOKIE } from "../../auth/session-cookie";
import { staffAuthService } from "../../../../domain/auth/staff-auth-runtime";
import { canStaffPerform } from "../../../../domain/auth/staff-permissions";

export async function GET(request: NextRequest) {
  const session = await staffAuthService.authenticate(
    request.cookies.get(STAFF_SESSION_COOKIE)?.value,
  );
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canStaffPerform({ ...session.user, active: true }, "viewAuditLog")) {
    return NextResponse.json({ error: "Admin permission required." }, { status: 403 });
  }
  const { prisma } = await import("../../../../db/client");
  const entries = await prisma.auditLog.findMany({
    orderBy: { occurredAt: "desc" },
  });
  return NextResponse.json({ entries });
}
