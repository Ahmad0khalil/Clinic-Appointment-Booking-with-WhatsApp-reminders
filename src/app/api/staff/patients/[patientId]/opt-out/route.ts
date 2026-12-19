import { NextRequest, NextResponse } from "next/server";

import { STAFF_SESSION_COOKIE } from "../../../../auth/session-cookie";
import { staffAuthService } from "../../../../../../domain/auth/staff-auth-runtime";
import { canStaffPerform } from "../../../../../../domain/auth/staff-permissions";
import { patientConsentService } from "../../../../../../domain/consent/consent-runtime";
import { isUuid } from "../../../../../../domain/appointments/booking/booking-validation";

type RouteContext = { params: Promise<{ patientId: string }> };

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
  if (
    !canStaffPerform(
      { ...session.user, active: true },
      "recordConsent",
    )
  ) {
    return NextResponse.json(
      { error: "You do not have permission to update patient consent." },
      { status: 403 },
    );
  }

  const { patientId } = await params;
  if (!isUuid(patientId)) {
    return NextResponse.json(
      { error: "A valid patient ID is required." },
      { status: 400 },
    );
  }
  await patientConsentService.optOutPatient(patientId);
  return NextResponse.json({ optedOut: true });
}
