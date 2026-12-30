import type { StaffRole } from "../../generated/prisma/client";
import type { StaffAuthUser } from "./staff-auth-service";

export type StaffAction =
  | "viewFreeSlots"
  | "bookAppointment"
  | "viewAppointments"
  | "cancelAppointment"
  | "rescheduleAppointment"
  | "completeAppointment"
  | "editWorkingHours"
  | "manageDoctorsAndStaff"
  | "editClinicSettings"
  | "manageClosedDays"
  | "recordConsent"
  | "viewMessages"
  | "viewAuditLog";

const permissionsByRole: Record<StaffRole, ReadonlySet<StaffAction>> = {
  Receptionist: new Set([
    "viewFreeSlots",
    "bookAppointment",
    "viewAppointments",
    "cancelAppointment",
    "rescheduleAppointment",
    "completeAppointment",
    "recordConsent",
    "viewMessages",
  ]),
  Doctor: new Set([
    "viewFreeSlots",
    "viewAppointments",
    "cancelAppointment",
    "completeAppointment",
    "editWorkingHours",
    "recordConsent",
  ]),
  Admin: new Set([
    "viewFreeSlots",
    "bookAppointment",
    "viewAppointments",
    "cancelAppointment",
    "rescheduleAppointment",
    "completeAppointment",
    "editWorkingHours",
    "manageDoctorsAndStaff",
    "editClinicSettings",
    "manageClosedDays",
    "recordConsent",
    "viewMessages",
    "viewAuditLog",
  ]),
};

const doctorScopedActions = new Set<StaffAction>([
  "viewAppointments",
  "cancelAppointment",
  "completeAppointment",
  "editWorkingHours",
]);

export function canStaffPerform(
  staff: StaffAuthUser,
  action: StaffAction,
  resourceDoctorId?: string,
) {
  if (!staff.active || !permissionsByRole[staff.role].has(action)) {
    return false;
  }

  if (staff.role === "Doctor" && doctorScopedActions.has(action)) {
    return staff.doctorId !== null && staff.doctorId === resourceDoctorId;
  }

  return true;
}

export class StaffPermissionDeniedError extends Error {
  constructor() {
    super("You do not have permission to perform this action.");
    this.name = "StaffPermissionDeniedError";
  }
}

export function assertStaffPermission(
  staff: StaffAuthUser,
  action: StaffAction,
  resourceDoctorId?: string,
) {
  if (!canStaffPerform(staff, action, resourceDoctorId)) {
    throw new StaffPermissionDeniedError();
  }
}
