import { NextRequest, NextResponse } from "next/server";

import { STAFF_SESSION_COOKIE } from "../../../auth/session-cookie";
import { staffAuthService } from "../../../../../domain/auth/staff-auth-runtime";
import { canStaffPerform } from "../../../../../domain/auth/staff-permissions";
import { isUuid } from "../../../../../domain/appointments/booking/booking-validation";

type RouteContext = { params: Promise<{ closedDayId: string }> };

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const session = await staffAuthService.authenticate(
    request.cookies.get(STAFF_SESSION_COOKIE)?.value,
  );
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }
  if (!canStaffPerform({ ...session.user, active: true }, "manageClosedDays")) {
    return NextResponse.json({ error: "Admin permission required." }, { status: 403 });
  }
  const { closedDayId } = await params;
  if (!isUuid(closedDayId)) {
    return NextResponse.json({ error: "A valid closed-day ID is required." }, { status: 400 });
  }
  const { prisma } = await import("../../../../../db/client");
  const result = await prisma.closedDay.deleteMany({
    where: { id: closedDayId },
  });
  if (result.count === 0) {
    return NextResponse.json({ error: "Closed day was not found." }, { status: 404 });
  }
  return NextResponse.json({ deleted: true });
}
