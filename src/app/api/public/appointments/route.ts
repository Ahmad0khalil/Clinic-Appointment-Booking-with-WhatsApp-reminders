import { Language } from "../../../../generated/prisma/client";
import { NextRequest, NextResponse } from "next/server";

import {
  AppointmentBookingWindowError,
  AppointmentSlotUnavailableError,
  ClinicSettingsNotConfiguredError,
  DoctorUnavailableError,
  PatientAppointmentLimitError,
  PatientBookingValidationError,
  PublicAppUrlNotConfiguredError,
} from "../../../../domain/appointments/booking/patient-booking-service";
import { isUuid } from "../../../../domain/appointments/booking/booking-validation";
import { patientBookingService } from "../../../../domain/appointments/booking/patient-booking-runtime";
import { rateLimitService } from "../../../../domain/rate-limits/rate-limit-runtime";
import { getRequestIp } from "../../../../domain/rate-limits/request-ip";
import { normalizePhoneNumber, InvalidPhoneNumberError } from "../../../../domain/phones/normalize-phone-number";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fieldErrorsResponse(fieldErrors: Record<string, string>) {
  return NextResponse.json({ fieldErrors }, { status: 400 });
}

export async function POST(request: NextRequest) {
  const ip = getRequestIp(request);
  const ipAllowed = await rateLimitService.consume(
    "booking-ip",
    ip,
    new Date(),
    10,
    60 * 60_000,
  );
  if (!ipAllowed) {
    return NextResponse.json(
      { error: "Too many requests. Please try again later." },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  console.log("body:", body);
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

  try {
    const phoneE164 = normalizePhoneNumber(phoneNumber);
    const phoneAllowed = await rateLimitService.consume(
      "booking-phone",
      phoneE164,
      new Date(),
      3,
      60 * 60_000,
    );
    if (!phoneAllowed) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429 },
      );
    }
  } catch (error) {
    if (!(error instanceof InvalidPhoneNumberError)) {
      throw error;
    }
  }

  if (!isUuid(doctorId)) {
    fieldErrors.doctorId = "Select a doctor.";
  }
  if (!fullName.trim()) {
    fieldErrors.fullName = "Enter your full name.";
  }
  if (!phoneNumber.trim()) {
    fieldErrors.phoneNumber = "Enter a phone number.";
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
    body.whatsappConsent !== undefined &&
    typeof body.whatsappConsent !== "boolean"
  ) {
    fieldErrors.whatsappConsent = "Consent must be selected or left unchecked.";
  }
  if (Object.keys(fieldErrors).length > 0) {
    return fieldErrorsResponse(fieldErrors);
  }

  try {
    const confirmation = await patientBookingService.book({
      doctorId,
      fullName,
      phoneNumber,
      startsAt,
      ...(language ? { language } : {}),
      ...(typeof body.whatsappConsent === "boolean"
        ? { whatsappConsent: body.whatsappConsent }
        : {}),
    });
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
