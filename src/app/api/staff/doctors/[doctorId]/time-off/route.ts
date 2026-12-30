import { NextRequest, NextResponse } from "next/server";

import { STAFF_SESSION_COOKIE } from "../../../../auth/session-cookie";
import { staffAuthService } from "../../../../../../domain/auth/staff-auth-runtime";
import { canStaffPerform } from "../../../../../../domain/auth/staff-permissions";
import { isUuid } from "../../../../../../domain/appointments/booking/booking-validation";
import { timeOffService } from "../../../../../../domain/time-off/time-off-runtime";
import {
  InvalidTimeOffError,
  TimeOffConfirmationRequiredError,
} from "../../../../../../domain/time-off/time-off";

type RouteContext = { params: Promise<{ doctorId: string }> };

export async function GET(request: NextRequest, { params }: RouteContext) {
  const session = await staffAuthService.authenticate(
    request.cookies.get(STAFF_SESSION_COOKIE)?.value,
  );
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }
  const { doctorId } = await params;
  if (!isUuid(doctorId)) {
    return NextResponse.json(
      { error: "A valid doctor ID is required." },
      { status: 400 },
    );
  }
  const staff = { ...session.user, active: true };
  if (
    !canStaffPerform(
      staff,
      "editWorkingHours",
      staff.role === "Doctor" ? doctorId : undefined,
    )
  ) {
    return NextResponse.json(
      { error: "You do not have permission to edit time off." },
      { status: 403 },
    );
  }
  const { prisma } = await import("../../../../../../db/client");
  const timeOff = await prisma.timeOff.findMany({
    where: { doctorId },
    orderBy: { startsAt: "asc" },
    select: { id: true, startsAt: true, endsAt: true },
  });
  return NextResponse.json({ timeOff });
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  const session = await staffAuthService.authenticate(
    request.cookies.get(STAFF_SESSION_COOKIE)?.value,
  );
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }
  const { doctorId } = await params;
  if (!isUuid(doctorId)) {
    return NextResponse.json(
      { error: "A valid doctor ID is required." },
      { status: 400 },
    );
  }
  const staff = { ...session.user, active: true };
  if (
    !canStaffPerform(
      staff,
      "editWorkingHours",
      staff.role === "Doctor" ? doctorId : undefined,
    )
  ) {
    return NextResponse.json(
      { error: "You do not have permission to edit time off." },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (
    typeof body !== "object" ||
    body === null ||
    !("startsAt" in body) ||
    typeof body.startsAt !== "string" ||
    !("endsAt" in body) ||
    typeof body.endsAt !== "string"
  ) {
    return NextResponse.json(
      { error: "A valid time-off start and end are required." },
      { status: 400 },
    );
  }
  const startsAt = new Date(body.startsAt);
  const endsAt = new Date(body.endsAt);
  const confirmed =
    "confirmed" in body && typeof body.confirmed === "boolean"
      ? body.confirmed
      : false;

  try {
    if ("preview" in body && body.preview === true) {
      const affected = await timeOffService.preview({
        doctorId,
        staffUserId: session.user.id,
        startsAt,
        endsAt,
        confirmed,
      });
      return NextResponse.json({ affectedAppointments: affected });
    }
    const affected = await timeOffService.apply({
      doctorId,
      staffUserId: session.user.id,
      startsAt,
      endsAt,
      confirmed,
    });
    return NextResponse.json({
      created: true,
      affectedAppointments: affected,
    });
  } catch (error) {
    if (error instanceof TimeOffConfirmationRequiredError) {
      return NextResponse.json(
        {
          error: "Affected appointments require explicit confirmation.",
          affectedAppointments: error.affectedAppointments,
        },
        { status: 409 },
      );
    }
    if (error instanceof InvalidTimeOffError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}
