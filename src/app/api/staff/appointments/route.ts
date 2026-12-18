import { Language } from "../../../../generated/prisma/client";
import { NextRequest, NextResponse } from "next/server";

import { STAFF_SESSION_COOKIE } from "../../auth/session-cookie";
import { staffAuthService } from "../../../../domain/auth/staff-auth-runtime";
import { canStaffPerform } from "../../../../domain/auth/staff-permissions";
import { isUuid } from "../../../../domain/appointments/booking/booking-validation";
import {
  AppointmentBookingWindowError,
  AppointmentSlotUnavailableError,
  ClinicSettingsNotConfiguredError,
  DoctorUnavailableError,
  PatientAppointmentLimitError,
  PatientBookingValidationError,
  PublicAppUrlNotConfiguredError,
} from "../../../../domain/appointments/booking/patient-booking-service";
import { patientBookingService } from "../../../../domain/appointments/booking/patient-booking-runtime";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fieldErrorsResponse(fieldErrors: Record<string, string>) {
  return NextResponse.json({ fieldErrors }, { status: 400 });
}

export async function POST(request: NextRequest) {
  const session = await staffAuthService.authenticate(
    request.cookies.get(STAFF_SESSION_COOKIE)?.value,
  );
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }
  if (!canStaffPerform({ ...session.user, active: true }, "bookAppointment")) {
    return NextResponse.json(
      { error: "You do not have permission to book appointments." },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!isRecord(body)) {
    return fieldErrorsResponse({ form: "Enter valid appointment details." });
  }

  const fieldErrors: Record<string, string> = {};
  const doctorId = typeof body.doctorId === "string" ? body.doctorId : "";
  const fullName = typeof body.fullName === "string" ? body.fullName : "";
  const phoneNumber =
    typeof body.phoneNumber === "string" ? body.phoneNumber : "";
  const startsAtText = typeof body.startsAt === "string" ? body.startsAt : "";
  const startsAt = new Date(startsAtText);
  let language: Language | undefined;

  if (!isUuid(doctorId)) {
    fieldErrors.doctorId = "Select a valid doctor.";
  }
  if (!fullName.trim()) {
    fieldErrors.fullName = "Enter the patient's full name.";
  }
  if (!phoneNumber.trim()) {
    fieldErrors.phoneNumber = "Enter the patient's phone number.";
  }
  if (
    !/^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/.test(startsAtText) ||
    Number.isNaN(startsAt.getTime())
  ) {
    fieldErrors.startsAt = "Select a valid appointment time.";
  }
  if (body.language === undefined || body.language === "ar") {
    language = body.language === undefined ? undefined : Language.Arabic;
  } else if (body.language === "en") {
    language = Language.English;
  } else {
    fieldErrors.language = "Choose Arabic or English.";
  }
  if (
    body.patientAgreedByPhone !== undefined &&
    typeof body.patientAgreedByPhone !== "boolean"
  ) {
    fieldErrors.patientAgreedByPhone =
      "Consent must be selected or left unchecked.";
  }
  if (Object.keys(fieldErrors).length > 0) {
    return fieldErrorsResponse(fieldErrors);
  }

  try {
    const confirmation = await patientBookingService.bookForStaff(
      {
        doctorId,
        fullName,
        phoneNumber,
        startsAt,
        ...(language ? { language } : {}),
        ...(typeof body.patientAgreedByPhone === "boolean"
          ? { patientAgreedByPhone: body.patientAgreedByPhone }
          : {}),
      },
      session.user.id,
    );
    return NextResponse.json(confirmation, { status: 201 });
  } catch (error) {
    if (error instanceof PatientBookingValidationError) {
      return fieldErrorsResponse({ ...error.fieldErrors });
    }
    if (error instanceof AppointmentBookingWindowError) {
      return fieldErrorsResponse({ startsAt: error.fieldMessage });
    }
    if (error instanceof AppointmentSlotUnavailableError) {
      const availableSlots =
        await patientBookingService.getAvailableSlotsForInstant(
          doctorId,
          startsAt,
        );
      return NextResponse.json(
        {
          error: "This slot is no longer available.",
          availableSlots,
        },
        { status: 409 },
      );
    }
    if (error instanceof PatientAppointmentLimitError) {
      return fieldErrorsResponse({ phoneNumber: error.message });
    }
    if (error instanceof DoctorUnavailableError) {
      return NextResponse.json(
        { error: "The selected doctor is not available for booking." },
        { status: 404 },
      );
    }
    if (
      error instanceof ClinicSettingsNotConfiguredError ||
      error instanceof PublicAppUrlNotConfiguredError
    ) {
      return NextResponse.json(
        { error: "The booking service is not configured." },
        { status: 503 },
      );
    }
    throw error;
  }
}
