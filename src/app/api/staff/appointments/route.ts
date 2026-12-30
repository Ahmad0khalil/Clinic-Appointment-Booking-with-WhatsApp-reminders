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
import { getClinicDateRange } from "../../../../domain/time/clinic-time";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fieldErrorsResponse(fieldErrors: Record<string, string>) {
  return NextResponse.json({ fieldErrors }, { status: 400 });
}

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

  const staff = { ...session.user, active: true };
  if (
    !canStaffPerform(
      staff,
      "viewAppointments",
      staff.role === "Doctor" ? staff.doctorId ?? undefined : undefined,
    )
  ) {
    return NextResponse.json(
      { error: "You do not have permission to view appointments." },
      { status: 403 },
    );
  }

  const date = request.nextUrl.searchParams.get("date");
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return fieldErrorsResponse({ date: "Choose a valid date." });
  }
  const { prisma } = await import("../../../../db/client");
  const settings = await prisma.clinicSettings.findUnique({
    where: { id: 1 },
    select: { timeZone: true },
  });
  if (!settings) {
    return NextResponse.json(
      { error: "Clinic settings are not configured." },
      { status: 503 },
    );
  }
  let range: ReturnType<typeof getClinicDateRange>;
  try {
    range = getClinicDateRange(date, settings.timeZone);
  } catch (error) {
    if (error instanceof RangeError) {
      return fieldErrorsResponse({ date: "Choose a valid date." });
    }
    throw error;
  }
  if (Number.isNaN(range.startsAt.getTime())) {
    return fieldErrorsResponse({ date: "Choose a valid date." });
  }

  const doctorWhere =
    staff.role === "Doctor" && staff.doctorId
      ? { doctorId: staff.doctorId }
      : {};
  const appointments = await prisma.appointment.findMany({
    where: {
      ...doctorWhere,
      startsAt: { gte: range.startsAt, lt: range.endsAt },
    },
    include: {
      doctor: { select: { id: true, displayName: true } },
      patient: { select: { id: true, fullName: true } },
    },
    orderBy: [{ doctorId: "asc" }, { startsAt: "asc" }],
  });

  const doctors = new Map<
    string,
    {
      doctorId: string;
      doctorName: string;
      appointments: unknown[];
    }
  >();
  for (const appointment of appointments) {
    const doctor = doctors.get(appointment.doctor.id) ?? {
      doctorId: appointment.doctor.id,
      doctorName: appointment.doctor.displayName,
      appointments: [],
    };
    doctor.appointments.push({
      id: appointment.id,
      patientId: appointment.patient.id,
      patientName: appointment.patient.fullName,
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
      status: appointment.status,
      needsRescheduling: appointment.needsRescheduling,
    });
    doctors.set(appointment.doctor.id, doctor);
  }

  return NextResponse.json({
    date,
    timeZone: settings.timeZone,
    doctors: [...doctors.values()],
  });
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
