import { NextResponse } from "next/server";

export async function GET() {
  const { prisma } = await import("../../../../db/client");
  const [doctors, settings] = await Promise.all([
    prisma.doctor.findMany({
      where: { active: true },
      select: { id: true, displayName: true },
      orderBy: { displayName: "asc" },
    }),
    prisma.clinicSettings.findUnique({
      where: { id: 1 },
      select: { timeZone: true },
    }),
  ]);
  if (!settings) {
    return NextResponse.json(
      { error: "The booking service is not configured." },
      { status: 503 },
    );
  }
  return NextResponse.json({ doctors, timeZone: settings.timeZone });
}
