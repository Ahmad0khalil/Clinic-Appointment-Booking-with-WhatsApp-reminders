export const STAFF_SESSION_COOKIE = "__Host-clinic_staff_session";

export const STAFF_SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 12 * 60 * 60,
};
