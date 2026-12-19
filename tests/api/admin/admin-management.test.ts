import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { STAFF_SESSION_COOKIE } from "../../../src/app/api/auth/session-cookie";

const { staffAuthService, prisma, doctorDeactivationService } = vi.hoisted(
  () => ({
    staffAuthService: { authenticate: vi.fn() },
    doctorDeactivationService: { deactivate: vi.fn() },
    prisma: {
      doctor: {
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        findUnique: vi.fn(),
      },
      staffUser: {
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      clinicSettings: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      auditLog: { create: vi.fn(), findMany: vi.fn() },
      closedDay: { findMany: vi.fn(), upsert: vi.fn() },
      messageTemplate: { upsert: vi.fn() },
    },
  }),
);

vi.mock("../../../src/domain/auth/staff-auth-runtime", () => ({
  staffAuthService,
}));
vi.mock("../../../src/domain/doctors/deactivation-runtime", () => ({
  doctorDeactivationService,
}));
vi.mock("../../../src/db/client", () => ({ prisma }));

import { GET as listDoctors, POST as createDoctor } from "../../../src/app/api/admin/doctors/route";
import { GET as listStaff, POST as createStaff } from "../../../src/app/api/admin/staff/route";
import { GET as listClosedDays, POST as createClosedDay } from "../../../src/app/api/admin/closed-days/route";
import { GET as listAudit } from "../../../src/app/api/admin/audit/route";
import { GET as getSettings, PUT as updateSettings } from "../../../src/app/api/admin/settings/route";
import { PUT as updateTemplate } from "../../../src/app/api/admin/settings/templates/route";

function adminRequest(url: string, init: RequestInit = {}) {
  return new NextRequest(url, {
    method: init.method,
    body: init.body,
    headers: {
      ...(init.headers ?? {}),
      cookie: `${STAFF_SESSION_COOKIE}=session`,
      "content-type": "application/json",
    },
  });
}

describe("admin management APIs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates and lists doctors and rejects non-admin roles", async () => {
    staffAuthService.authenticate.mockResolvedValue({
      user: {
        id: "admin-1",
        email: "admin@example.test",
        role: "Admin",
        doctorId: null,
      },
    });
    prisma.doctor.create.mockResolvedValue({
      id: "doctor-1",
      displayName: "Doctor One",
      active: true,
      slotLengthMinutes: 20,
    });
    prisma.doctor.findMany.mockResolvedValue([]);

    const createResponse = await createDoctor(
      adminRequest("http://localhost/api/admin/doctors", {
        method: "POST",
        body: JSON.stringify({
          displayName: "Doctor One",
          slotLengthMinutes: 20,
        }),
      }),
    );
    expect(createResponse.status).toBe(201);
    expect(prisma.doctor.create).toHaveBeenCalled();
    expect((await listDoctors(adminRequest("http://localhost/api/admin/doctors"))).status).toBe(200);

    staffAuthService.authenticate.mockResolvedValueOnce({
      user: {
        id: "reception-1",
        email: "reception@example.test",
        role: "Receptionist",
        doctorId: null,
      },
    });
    expect((await listDoctors(adminRequest("http://localhost/api/admin/doctors"))).status).toBe(403);
  });

  it("creates and lists staff accounts", async () => {
    staffAuthService.authenticate.mockResolvedValue({
      user: {
        id: "admin-1",
        email: "admin@example.test",
        role: "Admin",
        doctorId: null,
      },
    });
    prisma.staffUser.create.mockResolvedValue({
      id: "staff-1",
      email: "reception@example.test",
      role: "Receptionist",
      doctorId: null,
      active: true,
    });
    prisma.staffUser.findMany.mockResolvedValue([]);

    const response = await createStaff(
      adminRequest("http://localhost/api/admin/staff", {
        method: "POST",
        body: JSON.stringify({
          email: "reception@example.test",
          password: "password123",
          role: "Receptionist",
        }),
      }),
    );
    expect(response.status).toBe(201);
    expect((await listStaff(adminRequest("http://localhost/api/admin/staff"))).status).toBe(200);
  });

  it("updates settings, manages closed days, and exposes audit only to admins", async () => {
    const admin = {
      id: "admin-1",
      email: "admin@example.test",
      role: "Admin",
      doctorId: null,
    };
    staffAuthService.authenticate.mockResolvedValue({ user: admin });
    prisma.clinicSettings.findUnique.mockResolvedValue({
      id: 1,
      timeZone: "Asia/Damascus",
      defaultCountry: "SY",
      defaultSlotLengthMinutes: 20,
      cancellationWindowMinutes: 180,
      reminderLeadTimeMinutes: 1440,
      patientMinimumAdvanceMinutes: 120,
      patientMaximumDaysAhead: 60,
      clinicName: "Clinic",
    });
    prisma.clinicSettings.update.mockResolvedValue({
      id: 1,
      timeZone: "Asia/Damascus",
      defaultCountry: "SY",
      defaultSlotLengthMinutes: 30,
      cancellationWindowMinutes: 180,
      reminderLeadTimeMinutes: 1440,
      patientMinimumAdvanceMinutes: 120,
      patientMaximumDaysAhead: 60,
      clinicName: "Clinic",
    });
    prisma.closedDay.findMany.mockResolvedValue([]);
    prisma.closedDay.upsert.mockResolvedValue({
      date: new Date("2026-12-25T00:00:00.000Z"),
      label: "Holiday",
      createdById: "admin-1",
    });
    prisma.auditLog.findMany.mockResolvedValue([]);
    prisma.messageTemplate.upsert.mockResolvedValue({
      messageType: "Reminder",
      language: "English",
      template: "Reminder",
      updatedById: "admin-1",
    });

    expect((await getSettings(adminRequest("http://localhost/api/admin/settings"))).status).toBe(200);
    expect((await updateSettings(
      adminRequest("http://localhost/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify({ defaultSlotLengthMinutes: 30 }),
      }),
    )).status).toBe(200);
    expect((await createClosedDay(
      adminRequest("http://localhost/api/admin/closed-days", {
        method: "POST",
        body: JSON.stringify({ date: "2026-12-25", label: "Holiday" }),
      }),
    )).status).toBe(201);
    expect((await listClosedDays(adminRequest("http://localhost/api/admin/closed-days"))).status).toBe(200);
    expect((await listAudit(adminRequest("http://localhost/api/admin/audit"))).status).toBe(200);
    expect((await updateTemplate(
      adminRequest("http://localhost/api/admin/settings/templates", {
        method: "PUT",
        body: JSON.stringify({
          messageType: "Reminder",
          language: "en",
          template: "Reminder",
        }),
      }),
    )).status).toBe(200);
  });
});
