import type { Page, Route } from "@playwright/test";

export const testDoctor = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  displayName: "Dr Example",
};

export async function json(route: Route, body: unknown, status = 200) {
  await route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

export async function mockPublicDoctors(page: Page) {
  await page.route("**/api/public/doctors", (route) =>
    json(route, { doctors: [testDoctor], timeZone: "Asia/Damascus" }),
  );
}

export async function mockBookingSlots(page: Page, slots: unknown[]) {
  await page.route("**/api/public/doctors/*/slots?*", (route) =>
    json(route, {
      doctorId: testDoctor.id,
      clinicDate: new URL(route.request().url()).searchParams.get("date"),
      timeZone: "Asia/Damascus",
      slots,
    }),
  );
}

export async function mockStaffSession(
  page: Page,
  role: "Receptionist" | "Doctor" | "Admin" = "Receptionist",
) {
  await page.route("**/api/auth/session", (route) =>
    json(route, {
      user: {
        id: "staff-user",
        email: `${role.toLowerCase()}@clinic.test`,
        role,
        doctorId: role === "Doctor" ? testDoctor.id : null,
      },
    }),
  );
}

export function clinicDateTime(daysFromNow = 2) {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T10:00`;
}

export async function mockAdminApi(page: Page) {
  const state = {
    doctors: [{
      id: testDoctor.id,
      displayName: testDoctor.displayName,
      slotLengthMinutes: 20,
      active: true,
    }],
    staff: [{
      id: "staff-1",
      email: "reception@clinic.test",
      role: "Receptionist",
      doctorId: null as string | null,
      active: true,
    }],
    settings: {
      timeZone: "Asia/Damascus",
      defaultCountry: "SY",
      defaultSlotLengthMinutes: 20,
      cancellationWindowMinutes: 180,
      reminderLeadTimeMinutes: 1440,
      clinicName: "Example Clinic",
    },
    templates: [{
      id: "template-1",
      messageType: "Reminder",
      language: "Arabic",
      template: "Reminder {date} {time}",
    }],
    closedDays: [] as Array<{ id: string; date: string; label: string | null }>,
    audit: [{
      id: "audit-1",
      actorType: "staff",
      actorId: "admin-1",
      action: "settings_changed",
      entityType: "clinic_settings",
      entityId: "1",
      occurredAt: "2026-12-19T10:00:00.000Z",
      oldValues: { clinicName: "Old Clinic" },
      newValues: { clinicName: "Example Clinic" },
    }],
  };
  await page.route("**/api/admin/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/api/admin/", "");
    const method = request.method();
    if (path === "doctors" && method === "GET") return json(route, { doctors: state.doctors });
    if (path === "doctors" && method === "POST") {
      const body = request.postDataJSON() as { displayName: string; slotLengthMinutes: number };
      const doctor = {
        id: `doctor-${state.doctors.length + 1}`,
        displayName: body.displayName,
        slotLengthMinutes: body.slotLengthMinutes,
        active: true,
      };
      state.doctors.push(doctor);
      return json(route, { doctor }, 201);
    }
    if (path.startsWith("doctors/") && method === "PATCH") {
      const id = path.split("/")[1];
      const doctor = state.doctors.find((item) => item.id === id);
      if (!doctor) return json(route, { error: "Doctor was not found." }, 404);
      Object.assign(doctor, request.postDataJSON());
      return json(route, { doctor });
    }
    if (path === "staff" && method === "GET") return json(route, { staff: state.staff });
    if (path === "staff" && method === "POST") {
      const body = request.postDataJSON() as {
        email: string;
        role: string;
        doctorId: string | null;
      };
      const staff = {
        id: `staff-${state.staff.length + 1}`,
        email: body.email,
        role: body.role,
        doctorId: body.doctorId,
        active: true,
      };
      state.staff.push(staff);
      return json(route, { staff }, 201);
    }
    if (path.startsWith("staff/") && method === "PATCH") {
      const id = path.split("/")[1];
      const staff = state.staff.find((item) => item.id === id);
      if (!staff) return json(route, { error: "Staff member was not found." }, 404);
      Object.assign(staff, request.postDataJSON());
      return json(route, { staff });
    }
    if (path === "settings" && method === "GET") return json(route, { settings: state.settings });
    if (path === "settings" && method === "PUT") {
      Object.assign(state.settings, request.postDataJSON());
      return json(route, { settings: state.settings });
    }
    if (path === "settings/templates" && method === "GET") {
      return json(route, { templates: state.templates });
    }
    if (path === "settings/templates" && method === "PUT") {
      const body = request.postDataJSON() as {
        messageType: string;
        language: "ar" | "en";
        template: string;
      };
      const language = body.language === "en" ? "English" : "Arabic";
      const item = state.templates.find(
        (template) =>
          template.messageType === body.messageType &&
          template.language === language,
      );
      if (item) item.template = body.template;
      else {
        state.templates.push({
          id: `template-${state.templates.length + 1}`,
          messageType: body.messageType,
          language,
          template: body.template,
        });
      }
      return json(route, { template: item ?? state.templates.at(-1) });
    }
    if (path === "closed-days" && method === "GET") {
      return json(route, { closedDays: state.closedDays });
    }
    if (path === "closed-days" && method === "POST") {
      const body = request.postDataJSON() as { date: string; label: string | null };
      const closedDay = {
        id: `closed-day-${state.closedDays.length + 1}`,
        date: `${body.date}T00:00:00.000Z`,
        label: body.label || null,
      };
      state.closedDays.push(closedDay);
      return json(route, { closedDay }, 201);
    }
    if (path.startsWith("closed-days/") && method === "DELETE") {
      const id = path.split("/")[1];
      const index = state.closedDays.findIndex((item) => item.id === id);
      if (index >= 0) state.closedDays.splice(index, 1);
      return json(route, { deleted: true });
    }
    if (path === "audit" && method === "GET") return json(route, { entries: state.audit });
    return json(route, { error: `Unhandled admin API: ${method} ${path}` }, 500);
  });
  return state;
}
