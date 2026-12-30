"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import {
  clinicDateTimeToInstant,
  formatClinicDateTime,
  getClinicDateKey,
} from "../../domain/time/clinic-time";
import type { Locale } from "../../messages/ui";
import { translate } from "../../messages/ui";
import { StaffGate, useStaffUser } from "./staff-gate";

interface DoctorGroup {
  doctorId: string;
  doctorName: string;
  appointments: Appointment[];
}

interface DoctorChoice {
  id: string;
  displayName: string;
}

interface Appointment {
  id: string;
  patientId: string;
  patientName: string;
  startsAt: string;
  endsAt: string;
  status: string;
  needsRescheduling: boolean;
}

interface ScheduleResponse {
  date: string;
  timeZone: string;
  doctors: DoctorGroup[];
  error?: string;
}

function statusLabel(locale: Locale, status: string) {
  const keys: Record<string, "booked" | "confirmed" | "cancelled" | "completed" | "noShow"> = {
    Booked: "booked",
    Confirmed: "confirmed",
    Cancelled: "cancelled",
    Completed: "completed",
    NoShow: "noShow",
  };
  const key = keys[status];
  return key ? translate(locale, key) : status;
}

function ScheduleContent({ locale }: { locale: Locale }) {
  const user = useStaffUser();
  const [date, setDate] = useState("");
  const [timeZone, setTimeZone] = useState("Asia/Damascus");
  const [doctors, setDoctors] = useState<DoctorGroup[]>([]);
  const [doctorChoices, setDoctorChoices] = useState<DoctorChoice[]>([]);
  const [messages, setMessages] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);

  const loadSchedule = useCallback(async (selectedDate: string) => {
    if (!selectedDate) return;
    const response = await fetch(`/api/staff/appointments?date=${encodeURIComponent(selectedDate)}`);
    const result = (await response.json()) as ScheduleResponse;
    if (!response.ok) throw new Error(result.error ?? translate(locale, "genericError"));
    setTimeZone(result.timeZone);
    setDoctors(result.doctors);
  }, [locale]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const [doctorResponse, messageResponse] = await Promise.all([
          fetch("/api/public/doctors"),
          user.role === "Doctor" ? Promise.resolve(null) : fetch("/api/staff/messages"),
        ]);
        if (!doctorResponse.ok) throw new Error(translate(locale, "genericError"));
        const doctorResult = (await doctorResponse.json()) as {
          doctors?: DoctorChoice[];
          timeZone?: string;
        };
        const zone = doctorResult.timeZone ?? "Asia/Damascus";
        const initialDate = getClinicDateKey(new Date(), zone);
        if (!active) return;
        setDoctorChoices(doctorResult.doctors ?? []);
        setTimeZone(zone);
        setDate(initialDate);
        if (messageResponse) {
          const messageResult = (await messageResponse.json()) as {
            messages?: Array<Record<string, unknown>>;
            error?: string;
          };
          if (messageResponse.ok) setMessages(messageResult.messages ?? []);
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : translate(locale, "genericError"));
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();
    return () => {
      active = false;
    };
  }, [locale, user.role]);

  useEffect(() => {
    if (!date) return;
    let active = true;
    setLoading(true);
    void loadSchedule(date)
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : translate(locale, "genericError"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [date, loadSchedule, locale]);

  async function refresh() {
    setError("");
    setNotice("");
    try {
      await loadSchedule(date);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : translate(locale, "genericError"));
    }
  }

  async function submitManualBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    let startsAt: string;
    try {
      startsAt = clinicDateTimeToInstant(String(form.get("startsAt")), timeZone).toISOString();
    } catch {
      setError(translate(locale, "invalidLocalTime"));
      return;
    }
    try {
      const response = await fetch("/api/staff/appointments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          doctorId: form.get("doctorId"),
          startsAt,
          fullName: form.get("fullName"),
          phoneNumber: form.get("phoneNumber"),
          language: form.get("language"),
          patientAgreedByPhone: form.get("patientAgreedByPhone") === "on",
        }),
      });
      const result = (await response.json()) as { error?: string; fieldErrors?: Record<string, string> };
      if (!response.ok) {
        setError(
          result.error ??
            (Object.values(result.fieldErrors ?? {}).join(" ") ||
              translate(locale, "genericError")),
        );
        return;
      }
      formElement.reset();
      await refresh();
      setNotice(translate(locale, "bookingConfirmed"));
    } catch {
      setError(translate(locale, "genericError"));
    }
  }

  async function appointmentAction(
    appointmentId: string,
    action: "cancel" | "status",
    body?: Record<string, string>,
  ) {
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/staff/appointments/${encodeURIComponent(appointmentId)}/${action}`,
        {
          method: "POST",
          ...(body
            ? {
                headers: { "content-type": "application/json" },
                body: JSON.stringify(body),
              }
            : {}),
        },
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(result.error ?? translate(locale, "genericError"));
        return;
      }
      await refresh();
    } catch {
      setError(translate(locale, "genericError"));
    }
  }

  async function reschedule(appointmentId: string, value: string) {
    setError("");
    let startsAt: string;
    try {
      startsAt = clinicDateTimeToInstant(value, timeZone).toISOString();
    } catch {
      setError(translate(locale, "invalidLocalTime"));
      return;
    }
    try {
      const response = await fetch(
        `/api/staff/appointments/${encodeURIComponent(appointmentId)}/reschedule`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ startsAt }),
        },
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(result.error ?? translate(locale, "genericError"));
        return;
      }
      await refresh();
    } catch {
      setError(translate(locale, "genericError"));
    }
  }

  async function optOut(patientId: string) {
    try {
      const response = await fetch(
        `/api/staff/patients/${encodeURIComponent(patientId)}/opt-out`,
        { method: "POST" },
      );
      if (!response.ok) {
        setError(translate(locale, "genericError"));
        return;
      }
      setNotice(translate(locale, "optOutRecorded"));
    } catch {
      setError(translate(locale, "genericError"));
    }
  }

  if (loading && !date) {
    return <p role="status">{translate(locale, "loading")}</p>;
  }

  return (
    <>
      <section className="panel">
        <label>
          {translate(locale, "selectedDate")}
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>
      </section>

      {user.role !== "Doctor" && (
        <section className="panel">
          <h2>{translate(locale, "manualBooking")}</h2>
          <form className="form-grid" onSubmit={submitManualBooking}>
            <label>
              {translate(locale, "doctor")}
              <select name="doctorId" required defaultValue="">
                <option value="" disabled>{translate(locale, "chooseDoctor")}</option>
                {doctorChoices.map((doctor) => (
                  <option key={doctor.id} value={doctor.id}>{doctor.displayName}</option>
                ))}
              </select>
            </label>
            <label>
              {translate(locale, "startsAt")}
              <input name="startsAt" type="datetime-local" required />
            </label>
            <label>
              {translate(locale, "fullName")}
              <input name="fullName" autoComplete="name" required />
            </label>
            <label>
              {translate(locale, "phoneNumber")}
              <input name="phoneNumber" type="tel" autoComplete="tel" required />
            </label>
            <label>
              {translate(locale, "patientLanguage")}
              <select name="language" defaultValue="ar">
                <option value="ar">{translate(locale, "arabic")}</option>
                <option value="en">{translate(locale, "english")}</option>
              </select>
            </label>
            <label className="checkbox-row">
              <input type="checkbox" name="patientAgreedByPhone" />
              <span>{translate(locale, "patientAgreedByPhone")}</span>
            </label>
            <div className="form-actions">
              <button type="submit">{translate(locale, "createBooking")}</button>
            </div>
          </form>
        </section>
      )}

      <section className="panel">
        <h2>{translate(locale, "staffSchedule")}</h2>
        {loading ? (
          <p role="status">{translate(locale, "loading")}</p>
        ) : doctors.length === 0 ? (
          <p>{translate(locale, "noAppointments")}</p>
        ) : (
          doctors.map((doctor) => (
            <section key={doctor.doctorId} className="card">
              <h3>{doctor.doctorName}</h3>
              <ul className="record-list">
                {doctor.appointments.map((appointment) => (
                  <li key={appointment.id} className="record-row">
                    <strong>{appointment.patientName}</strong>
                    <span>{formatClinicDateTime(new Date(appointment.startsAt), timeZone, locale)}</span>
                    <span>{statusLabel(locale, appointment.status)}</span>
                    {appointment.needsRescheduling && (
                      <strong role="status">{translate(locale, "needsRescheduling")}</strong>
                    )}
                    {appointment.status === "Booked" || appointment.status === "Confirmed" ? (
                      <div className="inline-actions">
                        {user.role !== "Doctor" && (
                          <label>
                            {translate(locale, "reschedule")}
                            <input
                              aria-label={`${translate(locale, "reschedule")} ${appointment.patientName}`}
                              type="datetime-local"
                            />
                          </label>
                        )}
                        {user.role !== "Doctor" && (
                          <button
                            type="button"
                            onClick={(event) => {
                              const input = event.currentTarget.parentElement?.querySelector("input");
                              if (input?.value) void reschedule(appointment.id, input.value);
                            }}
                          >
                            {translate(locale, "reschedule")}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void appointmentAction(appointment.id, "cancel")}
                        >
                          {translate(locale, "cancelAppointment")}
                        </button>
                        {new Date(appointment.startsAt).getTime() <= Date.now() && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                void appointmentAction(appointment.id, "status", { status: "Completed" })
                              }
                            >
                              {translate(locale, "markCompleted")}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void appointmentAction(appointment.id, "status", { status: "No-show" })
                              }
                            >
                              {translate(locale, "markNoShow")}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => void optOut(appointment.patientId)}
                        >
                          {translate(locale, "optOut")}
                        </button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </section>

      {user.role !== "Doctor" && (
        <section className="panel">
          <h2>{translate(locale, "messageLog")}</h2>
          {messages.length === 0 ? (
            <p>{translate(locale, "noMessages")}</p>
          ) : (
            <ul className="record-list">
              {messages.map((message, index) => (
                <li key={String(message.id ?? index)}>
                  <strong>{String(message.messageType ?? "")}</strong>
                  <p>{String(message.renderedText ?? "")}</p>
                  <span>{String(message.status ?? "")} · {translate(locale, "attempts")}: {String(message.attemptCount ?? 0)}</span>
                  {typeof message.lastError === "string" && (
                    <p className="error">{message.lastError}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {(error || notice) && (
        <p className={error ? "error" : "notice"} role={error ? "alert" : "status"}>
          {error || notice}
        </p>
      )}
    </>
  );
}

export function StaffSchedulePage({ locale }: { locale: Locale }) {
  return (
    <StaffGate
      locale={locale}
      title="staffSchedule"
      pagePath="/staff/appointments"
      allowedRoles={["Receptionist", "Doctor", "Admin"]}
    >
      <ScheduleContent locale={locale} />
    </StaffGate>
  );
}
