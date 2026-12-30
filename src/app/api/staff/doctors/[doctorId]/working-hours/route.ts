import { NextRequest, NextResponse } from "next/server";

import { STAFF_SESSION_COOKIE } from "../../../../auth/session-cookie";
import { staffAuthService } from "../../../../../../domain/auth/staff-auth-runtime";
import { canStaffPerform } from "../../../../../../domain/auth/staff-permissions";
import { isUuid } from "../../../../../../domain/appointments/booking/booking-validation";
import {
  InvalidWorkingHoursError,
  saveDoctorWorkingHours,
  type WorkingHourRange,
} from "../../../../../../domain/working-hours/working-hours";
import { workingHoursRepository } from "../../../../../../db/working-hours-repository";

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
      { error: "You do not have permission to edit working hours." },
      { status: 403 },
    );
  }
  const { prisma } = await import("../../../../../../db/client");
  const rows = await prisma.workingHour.findMany({
    where: { doctorId },
    orderBy: [{ weekday: "asc" }, { startTime: "asc" }],
  });
  const settings = await prisma.clinicSettings.findUnique({
    where: { id: 1 },
    select: { timeZone: true },
  });
  const ranges = rows.map((row) => ({
    weekday: row.weekday,
    startMinute: row.startTime.getUTCHours() * 60 + row.startTime.getUTCMinutes(),
    endMinute: row.endTime.getUTCHours() * 60 + row.endTime.getUTCMinutes(),
  }));
  return NextResponse.json({
    doctorId,
    ranges,
    timeZone: settings?.timeZone ?? "Asia/Damascus",
  });
}

export async function PUT(request: NextRequest, { params }: RouteContext) {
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
      { error: "You do not have permission to edit working hours." },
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
    !("ranges" in body) ||
    !Array.isArray(body.ranges)
  ) {
    return NextResponse.json(
      { error: "Working-hour ranges are required." },
      { status: 400 },
    );
  }
  const ranges: WorkingHourRange[] = [];
  for (const item of body.ranges) {
    if (
      typeof item !== "object" ||
      item === null ||
      typeof item.weekday !== "number" ||
      typeof item.startMinute !== "number" ||
      typeof item.endMinute !== "number"
    ) {
      return NextResponse.json(
        { error: "Working-hour ranges are invalid." },
        { status: 400 },
      );
    }
    ranges.push({
      weekday: item.weekday,
      startMinute: item.startMinute,
      endMinute: item.endMinute,
    });
  }

  try {
    await saveDoctorWorkingHours(workingHoursRepository, doctorId, ranges);
    return NextResponse.json({ updated: true, ranges });
  } catch (error) {
    if (error instanceof InvalidWorkingHoursError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}
