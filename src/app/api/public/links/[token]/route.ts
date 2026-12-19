import { NextResponse } from "next/server";

import { patientActionService } from "../../../../../domain/appointments/patient-actions/patient-action-runtime";
import { rateLimitService } from "../../../../../domain/rate-limits/rate-limit-runtime";
import { getRequestIp } from "../../../../../domain/rate-limits/request-ip";

type RouteContext = { params: Promise<{ token: string }> };

function invalidLinkResponse() {
  return NextResponse.json(
    { error: "Link not valid." },
    { status: 404 },
  );
}

export async function GET(request: Request, { params }: RouteContext) {
  const ipAllowed = await rateLimitService.consume(
    "link-ip",
    getRequestIp(request),
    new Date(),
    30,
    60 * 60_000,
  );
  if (!ipAllowed) {
    return NextResponse.json(
      { error: "Too many requests. Please try again later." },
      { status: 429 },
    );
  }
  const { token } = await params;
  const linkStatus = await patientActionService.getLinkStatus(token);
  if (!linkStatus) {
    return invalidLinkResponse();
  }

  return NextResponse.json(linkStatus);
}

export async function POST(request: Request, { params }: RouteContext) {
  const ipAllowed = await rateLimitService.consume(
    "link-ip",
    getRequestIp(request),
    new Date(),
    30,
    60 * 60_000,
  );
  if (!ipAllowed) {
    return NextResponse.json(
      { error: "Too many requests. Please try again later." },
      { status: 429 },
    );
  }
  const { token } = await params;
  const result = await patientActionService.performLinkAction(token);
  if (result.kind === "invalid") {
    return invalidLinkResponse();
  }
  if (result.kind === "late-cancellation") {
    return NextResponse.json(
      {
        status: result.status,
        actionAllowed: false,
        message: "Please call the clinic to cancel.",
      },
      { status: 409 },
    );
  }
  if (result.kind === "unavailable") {
    return NextResponse.json(
      { status: result.status, actionAllowed: false },
      { status: 409 },
    );
  }

  return NextResponse.json({
    status: result.status,
    actionAllowed: false,
  });
}
