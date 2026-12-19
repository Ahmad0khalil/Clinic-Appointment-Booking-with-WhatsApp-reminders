import { NextRequest, NextResponse } from "next/server";

import { STAFF_SESSION_COOKIE } from "../../auth/session-cookie";
import { staffAuthService } from "../../../../domain/auth/staff-auth-runtime";
import { canStaffPerform } from "../../../../domain/auth/staff-permissions";
import { isUuid } from "../../../../domain/appointments/booking/booking-validation";
import { doctorDeactivationService } from "../../../../domain/doctors/deactivation-runtime";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function adminSession(request: NextRequest) {
  const session = await staffAuthService.authenticate(
    request.cookies.get(STAFF_SESSION_COOKIE)?.value,
  );
  return session;
}

export async function GET(request: NextRequest) {
  const session = await adminSession(request);
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canStaffPerform({ ...session.user, active: true }, "manageDoctorsAndStaff")) {
    return NextResponse.json({ error: "Admin permission required." }, { status: 403 });
  }
  const { prisma } = await import("../../../../db/client");
  const doctors = await prisma.doctor.findMany({
    orderBy: { displayName: "asc" },
  });
  return NextResponse.json({ doctors });
}

export async function POST(request: NextRequest) {
  const session = await adminSession(request);
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const staff = { ...session.user, active: true };
  if (!canStaffPerform(staff, "manageDoctorsAndStaff")) {
    return NextResponse.json({ error: "Admin permission required." }, { status: 403 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (
    !isRecord(body) ||
    typeof body.displayName !== "string" ||
    !body.displayName.trim()
  ) {
    return NextResponse.json(
      { error: "A doctor display name is required." },
      { status: 400 },
    );
  }
  const slotLengthMinutes =
    typeof body.slotLengthMinutes === "number"
      ? body.slotLengthMinutes
      : 20;
  if (
    !Number.isInteger(slotLengthMinutes) ||
    slotLengthMinutes <= 0 ||
    slotLengthMinutes > 1440
  ) {
    return NextResponse.json(
      { error: "Slot length must be a positive number of minutes." },
      { status: 400 },
    );
  }
  const { prisma } = await import("../../../../db/client");
  const doctor = await prisma.doctor.create({
    data: {
      displayName: body.displayName.trim(),
      slotLengthMinutes,
      active: typeof body.active === "boolean" ? body.active : true,
    },
  });
  return NextResponse.json({ doctor }, { status: 201 });
}
