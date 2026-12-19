import { NextResponse } from "next/server";

import { patientActionService } from "../../../../../domain/appointments/patient-actions/patient-action-runtime";

type RouteContext = { params: Promise<{ token: string }> };

function invalidLinkResponse() {
  return NextResponse.json(
    { error: "Link not valid." },
    { status: 404 },
  );
}

export async function GET(_request: Request, { params }: RouteContext) {
  const { token } = await params;
  const linkStatus = await patientActionService.getLinkStatus(token);
  if (!linkStatus) {
    return invalidLinkResponse();
  }

  return NextResponse.json(linkStatus);
}

export async function POST(_request: Request, { params }: RouteContext) {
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
