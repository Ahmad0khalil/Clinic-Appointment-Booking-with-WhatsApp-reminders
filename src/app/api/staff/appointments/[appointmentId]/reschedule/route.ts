import { NextRequest, NextResponse } from "next/server";

import { STAFF_SESSION_COOKIE } from "../../../../auth/session-cookie";
import { staffAuthService } from "../../../../../../domain/auth/staff-auth-runtime";
import { canStaffPerform } from "../../../../../../domain/auth/staff-permissions";
import { staffActionService } from "../../../../../../domain/appointments/staff-actions/staff-action-runtime";
import {
  StaffActionPermissionError,
  StaffAppointmentNotFoundError,
  StaffRescheduleConflictError,
  StaffStatusTransitionError,
} from "../../../../../../domain/appointments/staff-actions/staff-action-service";

type RouteContext = { params: Promise<{ appointmentId: string }> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

  const staff = { ...session.user, active: true };
  if (!canStaffPerform(staff, "rescheduleAppointment")) {
    return NextResponse.json(
      { error: "You do not have permission to reschedule appointments." },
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
    !isRecord(body) ||
    typeof body.startsAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/.test(body.startsAt)
  ) {
    return NextResponse.json(
      { error: "A valid appointment time is required." },
      { status: 400 },
    );
  }
  const startsAt = new Date(body.startsAt);
  if (Number.isNaN(startsAt.getTime())) {
    return NextResponse.json(
      { error: "A valid appointment time is required." },
      { status: 400 },
    );
  }

  const { appointmentId } = await params;
  try {
    const result = await staffActionService.reschedule(
      appointmentId,
      startsAt,
      staff,
    );
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof StaffAppointmentNotFoundError) {
      return NextResponse.json(
        { error: "Appointment was not found." },
        { status: 404 },
      );
    }
    if (error instanceof StaffActionPermissionError) {
      return NextResponse.json(
        { error: "You do not have permission to reschedule this appointment." },
        { status: 403 },
      );
    }
    if (error instanceof StaffRescheduleConflictError) {
      return NextResponse.json(
        { error: "This slot is no longer available." },
        { status: 409 },
      );
    }
    if (error instanceof StaffStatusTransitionError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    throw error;
  }
}
