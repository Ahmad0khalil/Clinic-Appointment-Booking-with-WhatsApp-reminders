import { NextRequest, NextResponse } from "next/server";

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
      "cancelAppointment",
      staff.role === "Doctor" ? staff.doctorId ?? undefined : undefined,
    )
  ) {
    return NextResponse.json(
      { error: "You do not have permission to cancel appointments." },
      { status: 403 },
    );
  }

  const { appointmentId } = await params;
  try {
    const result = await staffActionService.cancel(appointmentId, staff);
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
        { error: "You do not have permission to cancel this appointment." },
        { status: 403 },
      );
    }
    if (error instanceof StaffStatusTransitionError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    throw error;
  }
}
