import { NextRequest, NextResponse } from "next/server";

import { STAFF_SESSION_COOKIE } from "../../auth/session-cookie";
import { staffAuthService } from "../../../../domain/auth/staff-auth-runtime";
import { canStaffPerform } from "../../../../domain/auth/staff-permissions";
import { createAuditService } from "../../../../domain/audit/audit-service";

export async function GET(request: NextRequest) {
  const session = await staffAuthService.authenticate(
    request.cookies.get(STAFF_SESSION_COOKIE)?.value,
  );
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!canStaffPerform({ ...session.user, active: true }, "editClinicSettings")) {
    return NextResponse.json({ error: "Admin permission required." }, { status: 403 });
  }
  const { prisma } = await import("../../../../db/client");
  const settings = await prisma.clinicSettings.findUnique({ where: { id: 1 } });
  return NextResponse.json({ settings });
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
  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Invalid settings." }, { status: 400 });
  }
  const patch = body as Record<string, unknown>;
  const allowedIntegerFields = [
    "defaultSlotLengthMinutes",
    "cancellationWindowMinutes",
    "reminderLeadTimeMinutes",
  ] as const;
  const data: Record<string, unknown> = {};
  for (const field of allowedIntegerFields) {
    if (field in patch) {
      if (
        typeof patch[field] !== "number" ||
        !Number.isInteger(patch[field]) ||
        patch[field] < 0
      ) {
        return NextResponse.json(
          { error: `${field} must be a non-negative integer.` },
          { status: 400 },
        );
      }
      data[field] = patch[field];
    }
  }
  if (typeof patch.timeZone === "string") data.timeZone = patch.timeZone;
  if (typeof patch.defaultCountry === "string") data.defaultCountry = patch.defaultCountry;
  if (typeof patch.clinicName === "string" && patch.clinicName.trim()) {
    data.clinicName = patch.clinicName.trim();
  }
  const { prisma } = await import("../../../../db/client");
  const before = await prisma.clinicSettings.findUnique({ where: { id: 1 } });
  if (!before) {
    return NextResponse.json({ error: "Clinic settings are not configured." }, { status: 503 });
  }
  const settings = await prisma.clinicSettings.update({
    where: { id: 1 },
    data,
  });
  const audit = createAuditService(
    {
      async append(entry) {
        await prisma.auditLog.create({ data: entry });
      },
    },
  );
  await audit.record({
    actor: { type: "staff", id: session.user.id },
    action: "settings_changed",
    entityType: "clinic_settings",
    entityId: "1",
    oldValues: {
      timeZone: before.timeZone,
      defaultCountry: before.defaultCountry,
      defaultSlotLengthMinutes: before.defaultSlotLengthMinutes,
      cancellationWindowMinutes: before.cancellationWindowMinutes,
      reminderLeadTimeMinutes: before.reminderLeadTimeMinutes,
      patientMinimumAdvanceMinutes: before.patientMinimumAdvanceMinutes,
      patientMaximumDaysAhead: before.patientMaximumDaysAhead,
      clinicName: before.clinicName,
    },
    newValues: {
      timeZone: settings.timeZone,
      defaultCountry: settings.defaultCountry,
      defaultSlotLengthMinutes: settings.defaultSlotLengthMinutes,
      cancellationWindowMinutes: settings.cancellationWindowMinutes,
      reminderLeadTimeMinutes: settings.reminderLeadTimeMinutes,
      patientMinimumAdvanceMinutes: settings.patientMinimumAdvanceMinutes,
      patientMaximumDaysAhead: settings.patientMaximumDaysAhead,
      clinicName: settings.clinicName,
    },
  });
  return NextResponse.json({ settings });
}
