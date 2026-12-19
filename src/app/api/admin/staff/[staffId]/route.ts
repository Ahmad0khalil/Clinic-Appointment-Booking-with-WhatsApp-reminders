import { NextRequest, NextResponse } from "next/server";

import { STAFF_SESSION_COOKIE } from "../../../auth/session-cookie";
import { staffAuthService } from "../../../../../domain/auth/staff-auth-runtime";
import { canStaffPerform } from "../../../../../domain/auth/staff-permissions";
import { isUuid } from "../../../../../domain/appointments/booking/booking-validation";
import { StaffRole } from "../../../../../generated/prisma/client";

type RouteContext = { params: Promise<{ staffId: string }> };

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
  const { staffId } = await params;
  if (!isUuid(staffId)) {
    return NextResponse.json({ error: "A valid staff ID is required." }, { status: 400 });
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
  const patch = body as Record<string, unknown>;
  const data: Record<string, unknown> = {};
  if (typeof patch.email === "string" && patch.email.trim()) {
    data.email = patch.email.trim().toLowerCase();
  }
  if (typeof patch.role === "string") {
    if (
      patch.role !== StaffRole.Receptionist &&
      patch.role !== StaffRole.Doctor &&
      patch.role !== StaffRole.Admin
    ) {
      return NextResponse.json({ error: "A valid staff role is required." }, { status: 400 });
    }
    data.role = patch.role;
  }
  if ("doctorId" in patch) {
    data.doctorId =
      typeof patch.doctorId === "string" && patch.doctorId.trim()
        ? patch.doctorId
        : null;
  }
  if (typeof patch.active === "boolean") {
    data.active = patch.active;
  }
  const { prisma } = await import("../../../../../db/client");
  try {
    const staff = await prisma.staffUser.update({
      where: { id: staffId },
      data,
      select: {
        id: true,
        email: true,
        role: true,
        doctorId: true,
        active: true,
      },
    });
    return NextResponse.json({ staff });
  } catch {
    return NextResponse.json({ error: "Staff member was not found." }, { status: 404 });
  }
}
