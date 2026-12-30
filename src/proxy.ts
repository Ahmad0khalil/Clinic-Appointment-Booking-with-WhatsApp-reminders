import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const firstSegment = request.nextUrl.pathname.split("/")[1];
  const locale = firstSegment === "ar" || firstSegment === "en" ? firstSegment : "en";
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-app-locale", locale);
  return NextResponse.next({ request: { headers: requestHeaders } });
}
