import { NextRequest, NextResponse } from "next/server";

import { STAFF_SESSION_COOKIE } from "../../auth/session-cookie";
import { staffAuthService } from "../../../../domain/auth/staff-auth-runtime";
import { canStaffPerform } from "../../../../domain/auth/staff-permissions";
import { hashStaffPassword } from "../../../../domain/auth/password";
import { StaffRole } from "../../../../generated/prisma/client";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET(request: NextRequest) {
  const session = await staffAuthService.authenticate(
    request.cookies.get(STAFF_SESSION_COOKIE)?.value,
  );
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canStaffPerform({ ...session.user, active: true }, "manageDoctorsAndStaff")) {
    return NextResponse.json({ error: "Admin permission required." }, { status: 403 });
  }
  const { prisma } = await import("../../../../db/client");
  const staff = await prisma.staffUser.findMany({
    select: {
      id: true,
      email: true,
      role: true,
      doctorId: true,
      active: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { email: "asc" },
  });
  return NextResponse.json({ staff });
}

export async function POST(request: NextRequest) {
  const session = await staffAuthService.authenticate(
    request.cookies.get(STAFF_SESSION_COOKIE)?.value,
  );
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canStaffPerform({ ...session.user, active: true }, "manageDoctorsAndStaff")) {
    return NextResponse.json({ error: "Admin permission required." }, { status: 403 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!isRecord(body) ||
      typeof body.email !== "string" ||
      typeof body.password !== "string" ||
      typeof body.role !== "string") {
    return NextResponse.json(
      { error: "Email, password, and role are required." },
      { status: 400 },
    );
  }
  if (
    body.role !== StaffRole.Receptionist &&
    body.role !== StaffRole.Doctor &&
    body.role !== StaffRole.Admin
  ) {
    return NextResponse.json({ error: "A valid staff role is required." }, { status: 400 });
  }
  if (body.password.length < 8) {
    return NextResponse.json(
      { error: "Password must be at least 8 characters." },
      { status: 400 },
    );
  }
  const { prisma } = await import("../../../../db/client");
  const user = await prisma.staffUser.create({
    data: {
      email: body.email.trim().toLowerCase(),
      passwordHash: await hashStaffPassword(body.password),
      role: body.role,
      doctorId:
        typeof body.doctorId === "string" && body.doctorId.trim()
          ? body.doctorId
          : null,
      active: typeof body.active === "boolean" ? body.active : true,
    },
    select: {
      id: true,
      email: true,
      role: true,
      doctorId: true,
      active: true,
    },
  });
  return NextResponse.json({ staff: user }, { status: 201 });
}
