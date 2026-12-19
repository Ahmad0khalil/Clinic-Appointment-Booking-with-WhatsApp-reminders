import { NextRequest, NextResponse } from "next/server";

import { STAFF_SESSION_COOKIE } from "../../../auth/session-cookie";
import { staffAuthService } from "../../../../../domain/auth/staff-auth-runtime";
import { canStaffPerform } from "../../../../../domain/auth/staff-permissions";
import { isUuid } from "../../../../../domain/appointments/booking/booking-validation";
import { doctorDeactivationService } from "../../../../../domain/doctors/deactivation-runtime";

type RouteContext = { params: Promise<{ doctorId: string }> };

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const session = await staffAuthService.authenticate(
    request.cookies.get(STAFF_SESSION_COOKIE)?.value,
  );
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canStaffPerform({ ...session.user, active: true }, "manageDoctorsAndStaff")) {
    return NextResponse.json({ error: "Admin permission required." }, { status: 403 });
  }
  const { doctorId } = await params;
  if (!isUuid(doctorId)) {
    return NextResponse.json({ error: "A valid doctor ID is required." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const { prisma } = await import("../../../../../db/client");
  const patch = body as Record<string, unknown>;
  const data: Record<string, unknown> = {};
  if (typeof patch.displayName === "string" && patch.displayName.trim()) {
    data.displayName = patch.displayName.trim();
  }
  if (
    typeof patch.slotLengthMinutes === "number" &&
    Number.isInteger(patch.slotLengthMinutes) &&
    patch.slotLengthMinutes > 0 &&
    patch.slotLengthMinutes <= 1440
  ) {
    data.slotLengthMinutes = patch.slotLengthMinutes;
  } else if ("slotLengthMinutes" in patch) {
    return NextResponse.json(
      { error: "Slot length must be a positive number of minutes." },
      { status: 400 },
    );
  }

  if (patch.active === false) {
    await doctorDeactivationService.deactivate(doctorId, session.user.id);
  } else if (typeof patch.active === "boolean") {
    data.active = patch.active;
  }
  if (Object.keys(data).length > 0) {
    await prisma.doctor.update({ where: { id: doctorId }, data });
  }
  const doctor = await prisma.doctor.findUnique({ where: { id: doctorId } });
  if (!doctor) {
    return NextResponse.json({ error: "Doctor was not found." }, { status: 404 });
  }
  return NextResponse.json({ doctor });
}
