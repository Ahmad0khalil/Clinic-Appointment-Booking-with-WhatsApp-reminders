import { NextRequest, NextResponse } from "next/server";

import { STAFF_SESSION_COOKIE } from "../../../auth/session-cookie";
import { staffAuthService } from "../../../../../domain/auth/staff-auth-runtime";
import { canStaffPerform } from "../../../../../domain/auth/staff-permissions";
import { Language, MessageType } from "../../../../../generated/prisma/client";

export async function GET(request: NextRequest) {
  const session = await staffAuthService.authenticate(
    request.cookies.get(STAFF_SESSION_COOKIE)?.value,
  );
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }
  if (!canStaffPerform({ ...session.user, active: true }, "editClinicSettings")) {
    return NextResponse.json({ error: "Admin permission required." }, { status: 403 });
  }
  const { prisma } = await import("../../../../../db/client");
  const templates = await prisma.messageTemplate.findMany({
    orderBy: [{ messageType: "asc" }, { language: "asc" }],
  });
  return NextResponse.json({ templates });
}

export async function PUT(request: NextRequest) {
  const session = await staffAuthService.authenticate(
    request.cookies.get(STAFF_SESSION_COOKIE)?.value,
  );
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canStaffPerform({ ...session.user, active: true }, "editClinicSettings")) {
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
    !("messageType" in body) ||
    typeof body.messageType !== "string" ||
    !("language" in body) ||
    typeof body.language !== "string" ||
    !("template" in body) ||
    typeof body.template !== "string"
  ) {
    return NextResponse.json({ error: "A valid message template is required." }, { status: 400 });
  }
  if (
    body.messageType !== MessageType.BookingConfirmation &&
    body.messageType !== MessageType.Reminder &&
    body.messageType !== MessageType.Cancellation &&
    body.messageType !== MessageType.Reschedule
  ) {
    return NextResponse.json({ error: "A valid message type is required." }, { status: 400 });
  }
  if (body.language !== "ar" && body.language !== "en") {
    return NextResponse.json({ error: "A valid template language is required." }, { status: 400 });
  }
  const language =
    body.language === "ar" ? Language.Arabic : Language.English;
  const { prisma } = await import("../../../../../db/client");
  const template = await prisma.messageTemplate.upsert({
    where: {
      messageType_language: {
        messageType: body.messageType,
        language,
      },
    },
    create: {
      messageType: body.messageType,
      language,
      template: body.template,
      updatedById: session.user.id,
    },
    update: {
      template: body.template,
      updatedById: session.user.id,
    },
  });
  return NextResponse.json({ template });
}
