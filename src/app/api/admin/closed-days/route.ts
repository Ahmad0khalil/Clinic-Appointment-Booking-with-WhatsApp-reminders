import { NextRequest, NextResponse } from "next/server";

import { STAFF_SESSION_COOKIE } from "../../auth/session-cookie";
import { staffAuthService } from "../../../../domain/auth/staff-auth-runtime";
import { canStaffPerform } from "../../../../domain/auth/staff-permissions";

export async function GET(request: NextRequest) {
  const session = await staffAuthService.authenticate(
    request.cookies.get(STAFF_SESSION_COOKIE)?.value,
  );
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canStaffPerform({ ...session.user, active: true }, "manageClosedDays")) {
    return NextResponse.json({ error: "Admin permission required." }, { status: 403 });
  }
  const { prisma } = await import("../../../../db/client");
  const closedDays = await prisma.closedDay.findMany({ orderBy: { date: "asc" } });
  return NextResponse.json({ closedDays });
}

export async function POST(request: NextRequest) {
  const session = await staffAuthService.authenticate(
    request.cookies.get(STAFF_SESSION_COOKIE)?.value,
  );
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canStaffPerform({ ...session.user, active: true }, "manageClosedDays")) {
    return NextResponse.json({ error: "Admin permission required." }, { status: 403 });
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
    !("date" in body) ||
    typeof body.date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(body.date)
  ) {
    return NextResponse.json({ error: "A valid closed-day date is required." }, { status: 400 });
  }
  const date = new Date(`${body.date}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== body.date) {
    return NextResponse.json({ error: "A valid closed-day date is required." }, { status: 400 });
  }
  const { prisma } = await import("../../../../db/client");
  const label =
    "label" in body && typeof body.label === "string"
      ? body.label.trim() || null
      : null;
  const closedDay = await prisma.closedDay.upsert({
    where: { date },
    create: { date, label, createdById: session.user.id },
    update: { label },
  });
  return NextResponse.json({ closedDay }, { status: 201 });
}
