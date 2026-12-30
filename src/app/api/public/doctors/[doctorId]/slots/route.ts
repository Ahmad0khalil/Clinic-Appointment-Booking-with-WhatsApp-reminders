import { NextRequest, NextResponse } from "next/server";

import {
  ClinicSettingsNotConfiguredError,
  DoctorUnavailableError,
} from "../../../../../../domain/appointments/booking/patient-booking-service";
import { isUuid } from "../../../../../../domain/appointments/booking/booking-validation";
import { patientBookingService } from "../../../../../../domain/appointments/booking/patient-booking-runtime";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ doctorId: string }> },
) {
  const { doctorId } = await params;
  const clinicDate = request.nextUrl.searchParams.get("date");
  if (!isUuid(doctorId)) {
    return NextResponse.json(
      { fieldErrors: { doctorId: "Select a valid doctor." } },
      { status: 400 },
    );
  }
  if (!clinicDate) {
    return NextResponse.json(
      { fieldErrors: { date: "Choose a date." } },
      { status: 400 },
    );
  }

  try {
    const slots = await patientBookingService.getAvailableSlots({
      doctorId,
      clinicDate,
      now: new Date(),
    });
    const { prisma } = await import("../../../../../../db/client");
    const settings = await prisma.clinicSettings.findUnique({
      where: { id: 1 },
      select: { timeZone: true },
    });
    if (!settings) {
      return NextResponse.json(
        { error: "The booking service is not configured." },
        { status: 503 },
      );
    }
    return NextResponse.json({
      doctorId,
      clinicDate,
      timeZone: settings.timeZone,
      slots,
    });
  } catch (error) {
    if (error instanceof DoctorUnavailableError) {
      return NextResponse.json(
        { error: "The selected doctor is not available for booking." },
        { status: 404 },
      );
    }
    if (error instanceof ClinicSettingsNotConfiguredError) {
      return NextResponse.json(
        { error: "The booking service is not configured." },
        { status: 503 },
      );
    }
    if (error instanceof RangeError) {
      return NextResponse.json(
        { fieldErrors: { date: error.message } },
        { status: 400 },
      );
    }
    throw error;
  }
}
