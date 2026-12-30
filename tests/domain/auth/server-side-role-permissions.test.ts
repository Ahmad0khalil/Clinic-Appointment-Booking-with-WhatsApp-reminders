import { describe, expect, it } from "vitest";

import {
  assertStaffPermission,
  canStaffPerform,
  StaffPermissionDeniedError,
  type StaffAction,
} from "../../../src/domain/auth/staff-permissions";
import type { StaffAuthUser } from "../../../src/domain/auth/staff-auth-service";

function staff(
  role: StaffAuthUser["role"],
  doctorId: string | null = null,
): StaffAuthUser {
  return {
    id: `${role.toLowerCase()}-1`,
    email: `${role.toLowerCase()}@example.test`,
    role,
    doctorId,
    active: true,
  };
}

describe("server-side staff role permissions", () => {
  it("allows receptionist and admin appointment management but denies doctor rescheduling", () => {
    const receptionist = staff("Receptionist");
    const admin = staff("Admin");
    const doctor = staff("Doctor", "doctor-1");

    expect(canStaffPerform(receptionist, "rescheduleAppointment")).toBe(true);
    expect(canStaffPerform(admin, "rescheduleAppointment")).toBe(true);
    expect(canStaffPerform(doctor, "rescheduleAppointment")).toBe(false);
    expect(canStaffPerform(receptionist, "viewAuditLog")).toBe(false);
    expect(canStaffPerform(admin, "viewAuditLog")).toBe(true);
  });

  it("restricts doctors to their own appointment and schedule records", () => {
    const doctor = staff("Doctor", "doctor-1");
    const ownActions: StaffAction[] = [
      "viewAppointments",
      "cancelAppointment",
      "completeAppointment",
      "editWorkingHours",
    ];

    for (const action of ownActions) {
      expect(canStaffPerform(doctor, action, "doctor-1")).toBe(true);
      expect(canStaffPerform(doctor, action, "doctor-2")).toBe(false);
      expect(canStaffPerform(doctor, action)).toBe(false);
    }

    expect(() =>
      assertStaffPermission(doctor, "cancelAppointment", "doctor-2"),
    ).toThrow(StaffPermissionDeniedError);
  });

  it("does not grant permissions to inactive staff", () => {
    const inactiveAdmin = { ...staff("Admin"), active: false };
    expect(canStaffPerform(inactiveAdmin, "manageDoctorsAndStaff")).toBe(false);
  });
});
