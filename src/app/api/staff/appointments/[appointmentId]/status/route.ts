import { NextRequest, NextResponse } from "next/server";

import { AppointmentStatus } from "../../../../../../generated/prisma/client";
import { STAFF_SESSION_COOKIE } from "../../../../auth/session-cookie";
import { staffAuthService } from "../../../../../../domain/auth/staff-auth-runtime";
import { canStaffPerform } from "../../../../../../domain/auth/staff-permissions";
import { staffActionService } from "../../../../../../domain/appointments/staff-actions/staff-action-runtime";
import {
  StaffActionPermissionError,
  StaffAppointmentNotFoundError,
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
  if (
    !canStaffPerform(
      staff,
      "completeAppointment",
      staff.role === "Doctor" ? staff.doctorId ?? undefined : undefined,
    )
  ) {
    return NextResponse.json(
      { error: "You do not have permission to change appointment status." },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!isRecord(body) || typeof body.status !== "string") {
    return NextResponse.json(
      { error: "A valid status is required." },
      { status: 400 },
    );
  }
  if (
    body.status !== "Completed" &&
    body.status !== "No-show" &&
    body.status !== "NoShow"
  ) {
    return NextResponse.json(
      { error: "Status must be Completed or No-show." },
      { status: 400 },
    );
  }

  const status =
    body.status === "Completed"
      ? AppointmentStatus.Completed
      : AppointmentStatus.NoShow;
  const { appointmentId } = await params;
  try {
    const result = await staffActionService.changeStatus(
      appointmentId,
      status,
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
        { error: "You do not have permission to change this appointment." },
        { status: 403 },
      );
    }
    if (error instanceof StaffStatusTransitionError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    throw error;
  }
}
