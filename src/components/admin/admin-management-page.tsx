"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import type { Locale } from "../../messages/ui";
import { translate } from "../../messages/ui";
import { StaffGate } from "../staff/staff-gate";

interface Doctor {
  id: string;
  displayName: string;
  slotLengthMinutes: number;
  active: boolean;
}

interface StaffAccount {
  id: string;
  email: string;
  role: "Receptionist" | "Doctor" | "Admin";
  doctorId: string | null;
  active: boolean;
}

interface ClinicSettings {
  timeZone: string;
  defaultCountry: string;
  defaultSlotLengthMinutes: number;
  cancellationWindowMinutes: number;
  reminderLeadTimeMinutes: number;
  clinicName: string;
}

interface MessageTemplate {
  id?: string;
  messageType: string;
  language: "ar" | "en";
  template: string;
}

interface ClosedDay {
  id: string;
  date: string;
  label: string | null;
}

interface AuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorId: string | null;
  actorType: string;
  occurredAt: string;
  oldValues: unknown;
  newValues: unknown;
}

interface AdminData {
  doctors: Doctor[];
  staff: StaffAccount[];
  settings: ClinicSettings | null;
  templates: MessageTemplate[];
  closedDays: ClosedDay[];
  audit: AuditEntry[];
}

const messageTypes = [
  "BookingConfirmation",
  "Reminder",
  "Cancellation",
  "Reschedule",
] as const;

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const result = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(result.error ?? "Request failed.");
  }
  return result;
}

function jsonRequest(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

function languageFromApi(value: string): "ar" | "en" {
  return value === "English" || value === "en" ? "en" : "ar";
}

function AdminContent({ locale }: { locale: Locale }) {
  const [data, setData] = useState<AdminData>({
    doctors: [],
    staff: [],
    settings: null,
    templates: [],
    closedDays: [],
    audit: [],
  });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setError("");
    try {
      const [doctorResult, staffResult, settingsResult, templateResult, closedResult, auditResult] =
        await Promise.all([
          requestJson<{ doctors: Doctor[] }>("/api/admin/doctors"),
          requestJson<{ staff: StaffAccount[] }>("/api/admin/staff"),
          requestJson<{ settings: ClinicSettings | null }>("/api/admin/settings"),
          requestJson<{ templates: Array<Omit<MessageTemplate, "language"> & { language: string }> }>(
            "/api/admin/settings/templates",
          ),
          requestJson<{ closedDays: ClosedDay[] }>("/api/admin/closed-days"),
          requestJson<{ entries: AuditEntry[] }>("/api/admin/audit"),
        ]);
      setData({
        doctors: doctorResult.doctors,
        staff: staffResult.staff,
        settings: settingsResult.settings,
        templates: templateResult.templates.map((template) => ({
          ...template,
          language: languageFromApi(template.language),
        })),
        closedDays: closedResult.closedDays,
        audit: auditResult.entries,
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : translate(locale, "genericError"));
    } finally {
      setLoading(false);
    }
  }, [locale]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function submit(
    event: FormEvent<HTMLFormElement>,
    url: string,
    method: string,
    body: unknown,
    successText: string,
  ) {
    event.preventDefault();
    setError("");
    setNotice("");
    try {
      await requestJson(url, jsonRequest(method, body));
      setNotice(successText);
      await loadData();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : translate(locale, "genericError"));
    }
  }

  async function deleteClosedDay(id: string) {
    setError("");
    setNotice("");
    try {
      await requestJson(`/api/admin/closed-days/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      setNotice(translate(locale, "settingsSaved"));
      await loadData();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : translate(locale, "genericError"));
    }
  }

  if (loading) {
    return <p role="status">{translate(locale, "loading")}</p>;
  }

  return (
    <>
      <nav className="toolbar" aria-label={translate(locale, "adminManagement")}>
        <a href="#doctors">{translate(locale, "doctors")}</a>
        <a href="#staff-users">{translate(locale, "staffUsers")}</a>
        <a href="#settings">{translate(locale, "clinicSettings")}</a>
        <a href="#templates">{translate(locale, "templates")}</a>
        <a href="#closed-days">{translate(locale, "closedDays")}</a>
        <a href="#audit-log">{translate(locale, "auditLog")}</a>
      </nav>

      <section id="doctors" className="panel">
        <h2>{translate(locale, "doctors")}</h2>
        <form
          className="inline-form"
          onSubmit={(event) => {
            const form = new FormData(event.currentTarget);
            void submit(
              event,
              "/api/admin/doctors",
              "POST",
              {
                displayName: form.get("displayName"),
                slotLengthMinutes: Number(form.get("slotLengthMinutes")),
              },
              translate(locale, "settingsSaved"),
            );
          }}
        >
          <label>
            {translate(locale, "doctorName")}
            <input name="displayName" required />
          </label>
          <label>
            {translate(locale, "slotLength")}
            <input name="slotLengthMinutes" type="number" min="1" max="1440" defaultValue="20" required />
          </label>
          <button type="submit">{translate(locale, "addDoctor")}</button>
        </form>
        <ul className="record-list">
          {data.doctors.map((doctor) => (
            <li key={doctor.id}>
              <form
                className="inline-form"
                onSubmit={(event) => {
                  const form = new FormData(event.currentTarget);
                  void submit(
                    event,
                    `/api/admin/doctors/${encodeURIComponent(doctor.id)}`,
                    "PATCH",
                    {
                      displayName: form.get("displayName"),
                      slotLengthMinutes: Number(form.get("slotLengthMinutes")),
                      active: form.get("active") === "on",
                    },
                    translate(locale, "settingsSaved"),
                  );
                }}
              >
                <label>
                  {translate(locale, "doctorName")}
                  <input name="displayName" defaultValue={doctor.displayName} required />
                </label>
                <label>
                  {translate(locale, "slotLength")}
                  <input
                    name="slotLengthMinutes"
                    type="number"
                    min="1"
                    max="1440"
                    defaultValue={doctor.slotLengthMinutes}
                    required
                  />
                </label>
                <label className="checkbox-row">
                  <input name="active" type="checkbox" defaultChecked={doctor.active} />
                  <span>{translate(locale, "active")}</span>
                </label>
                <button type="submit">{translate(locale, "edit")}</button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      <section id="staff-users" className="panel">
        <h2>{translate(locale, "staffUsers")}</h2>
        <form
          className="form-grid"
          onSubmit={(event) => {
            const form = new FormData(event.currentTarget);
            void submit(
              event,
              "/api/admin/staff",
              "POST",
              {
                email: form.get("email"),
                password: form.get("password"),
                role: form.get("role"),
                doctorId: form.get("doctorId") || null,
              },
              translate(locale, "settingsSaved"),
            );
          }}
        >
          <label>
            {translate(locale, "email")}
            <input name="email" type="email" required />
          </label>
          <label>
            {translate(locale, "password")}
            <input name="password" type="password" minLength={8} required />
          </label>
          <label>
            {translate(locale, "role")}
            <select name="role" defaultValue="Receptionist">
              <option value="Receptionist">{translate(locale, "receptionist")}</option>
              <option value="Doctor">{translate(locale, "doctor")}</option>
              <option value="Admin">{translate(locale, "admin")}</option>
            </select>
          </label>
          <label>
            {translate(locale, "linkedDoctor")}
            <select name="doctorId" defaultValue="">
              <option value="">{translate(locale, "noLinkedDoctor")}</option>
              {data.doctors.map((doctor) => (
                <option key={doctor.id} value={doctor.id}>{doctor.displayName}</option>
              ))}
            </select>
          </label>
          <button type="submit">{translate(locale, "addStaff")}</button>
        </form>
        <ul className="record-list">
          {data.staff.map((staff) => (
            <li key={staff.id}>
              <form
                className="inline-form"
                onSubmit={(event) => {
                  const form = new FormData(event.currentTarget);
                  void submit(
                    event,
                    `/api/admin/staff/${encodeURIComponent(staff.id)}`,
                    "PATCH",
                    {
                      email: form.get("email"),
                      role: form.get("role"),
                      doctorId: form.get("doctorId") || null,
                      active: form.get("active") === "on",
                    },
                    translate(locale, "settingsSaved"),
                  );
                }}
              >
                <label>
                  {translate(locale, "email")}
                  <input name="email" type="email" defaultValue={staff.email} required />
                </label>
                <label>
                  {translate(locale, "role")}
                  <select name="role" defaultValue={staff.role}>
                    <option value="Receptionist">{translate(locale, "receptionist")}</option>
                    <option value="Doctor">{translate(locale, "doctor")}</option>
                    <option value="Admin">{translate(locale, "admin")}</option>
                  </select>
                </label>
                <label>
                  {translate(locale, "linkedDoctor")}
                  <select name="doctorId" defaultValue={staff.doctorId ?? ""}>
                    <option value="">{translate(locale, "noLinkedDoctor")}</option>
                    {data.doctors.map((doctor) => (
                      <option key={doctor.id} value={doctor.id}>{doctor.displayName}</option>
                    ))}
                  </select>
                </label>
                <label className="checkbox-row">
                  <input name="active" type="checkbox" defaultChecked={staff.active} />
                  <span>{translate(locale, "active")}</span>
                </label>
                <button type="submit">{translate(locale, "edit")}</button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      <section id="settings" className="panel">
        <h2>{translate(locale, "clinicSettings")}</h2>
        {data.settings && (
          <form
            className="form-grid"
            onSubmit={(event) => {
              const form = new FormData(event.currentTarget);
              void submit(
                event,
                "/api/admin/settings",
                "PUT",
                {
                  clinicName: form.get("clinicName"),
                  timeZone: form.get("timeZone"),
                  defaultCountry: form.get("defaultCountry"),
                  defaultSlotLengthMinutes: Number(form.get("defaultSlotLengthMinutes")),
                  cancellationWindowMinutes: Number(form.get("cancellationWindowMinutes")),
                  reminderLeadTimeMinutes: Number(form.get("reminderLeadTimeMinutes")),
                },
                translate(locale, "settingsSaved"),
              );
            }}
          >
            <label>
              {translate(locale, "clinicName")}
              <input name="clinicName" defaultValue={data.settings.clinicName} required />
            </label>
            <label>
              {translate(locale, "timeZone")}
              <input name="timeZone" defaultValue={data.settings.timeZone} required />
            </label>
            <label>
              {translate(locale, "defaultCountry")}
              <input name="defaultCountry" defaultValue={data.settings.defaultCountry} required />
            </label>
            <label>
              {translate(locale, "slotLength")}
              <input
                name="defaultSlotLengthMinutes"
                type="number"
                min="1"
                defaultValue={data.settings.defaultSlotLengthMinutes}
                required
              />
            </label>
            <label>
              {translate(locale, "cancellationWindow")}
              <input
                name="cancellationWindowMinutes"
                type="number"
                min="0"
                defaultValue={data.settings.cancellationWindowMinutes}
                required
              />
            </label>
            <label>
              {translate(locale, "reminderLeadTime")}
              <input
                name="reminderLeadTimeMinutes"
                type="number"
                min="0"
                defaultValue={data.settings.reminderLeadTimeMinutes}
                required
              />
            </label>
            <button type="submit">{translate(locale, "save")}</button>
          </form>
        )}
      </section>

      <section id="templates" className="panel">
        <h2>{translate(locale, "templates")}</h2>
        <div className="record-list">
          {data.templates.map((template, index) => (
            <form
              className="record-row"
              key={template.id ?? `${template.messageType}-${template.language}-${index}`}
              onSubmit={(event) => {
                const form = new FormData(event.currentTarget);
                void submit(
                  event,
                  "/api/admin/settings/templates",
                  "PUT",
                  {
                    messageType: form.get("messageType"),
                    language: form.get("language"),
                    template: form.get("template"),
                  },
                  translate(locale, "settingsSaved"),
                );
              }}
            >
              <div className="form-grid">
                <label>
                  {translate(locale, "messageType")}
                  <select name="messageType" defaultValue={template.messageType}>
                    {messageTypes.map((type) => <option key={type} value={type}>{type}</option>)}
                  </select>
                </label>
                <label>
                  {translate(locale, "language")}
                  <select name="language" defaultValue={template.language}>
                    <option value="ar">{translate(locale, "arabic")}</option>
                    <option value="en">{translate(locale, "english")}</option>
                  </select>
                </label>
              </div>
              <label>
                {translate(locale, "template")}
                <textarea name="template" defaultValue={template.template} required />
              </label>
              <button type="submit">{translate(locale, "saveTemplate")}</button>
            </form>
          ))}
        </div>
        <button
          type="button"
          onClick={() =>
            setData((current) => ({
              ...current,
              templates: [
                ...current.templates,
                { messageType: "BookingConfirmation", language: "ar", template: "" },
              ],
            }))
          }
        >
          {translate(locale, "addTemplate")}
        </button>
      </section>

      <section id="closed-days" className="panel">
        <h2>{translate(locale, "closedDays")}</h2>
        <form
          className="inline-form"
          onSubmit={(event) => {
            const form = new FormData(event.currentTarget);
            void submit(
              event,
              "/api/admin/closed-days",
              "POST",
              { date: form.get("date"), label: form.get("label") },
              translate(locale, "settingsSaved"),
            );
          }}
        >
          <label>
            {translate(locale, "date")}
            <input name="date" type="date" required />
          </label>
          <label>
            {translate(locale, "closedDayLabel")}
            <input name="label" />
          </label>
          <button type="submit">{translate(locale, "addClosedDay")}</button>
        </form>
        <ul className="record-list">
          {data.closedDays.map((closedDay) => (
            <li className="inline-actions" key={closedDay.id}>
              <span>{closedDay.date.slice(0, 10)} {closedDay.label ?? ""}</span>
              <button type="button" onClick={() => void deleteClosedDay(closedDay.id)}>
                {translate(locale, "remove")}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section id="audit-log" className="panel">
        <h2>{translate(locale, "auditLog")}</h2>
        {data.audit.length === 0 ? (
          <p>{translate(locale, "noAuditEntries")}</p>
        ) : (
          <ul className="record-list">
            {data.audit.map((entry) => (
              <li key={entry.id}>
                <strong>{entry.action}</strong>
                <p>{entry.entityType}{entry.entityId ? ` · ${entry.entityId}` : ""} · {entry.actorType}</p>
                <time dateTime={entry.occurredAt}>
                  {new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(entry.occurredAt))}
                </time>
                {entry.oldValues !== null && <pre>{translate(locale, "previousValue")}: {JSON.stringify(entry.oldValues)}</pre>}
                {entry.newValues !== null && <pre>{translate(locale, "newValue")}: {JSON.stringify(entry.newValues)}</pre>}
              </li>
            ))}
          </ul>
        )}
      </section>
      {(error || notice) && (
        <p className={error ? "error" : "notice"} role={error ? "alert" : "status"}>
          {error || notice}
        </p>
      )}
    </>
  );
}

export function AdminManagementPage({ locale }: { locale: Locale }) {
  return (
    <StaffGate
      locale={locale}
      title="adminManagement"
      pagePath="/admin"
      allowedRoles={["Admin"]}
    >
      <AdminContent locale={locale} />
    </StaffGate>
  );
}
