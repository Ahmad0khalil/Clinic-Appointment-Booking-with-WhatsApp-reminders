"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import {
  clinicDateTimeToInstant,
  formatClinicDateTime,
} from "../../domain/time/clinic-time";
import type { Locale } from "../../messages/ui";
import { translate } from "../../messages/ui";
import { StaffGate, useStaffUser } from "../staff/staff-gate";

interface DoctorChoice {
  id: string;
  displayName: string;
}

interface WorkingHourRange {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

interface AffectedAppointment {
  id: string;
  startsAt: string;
  endsAt: string;
  status: string;
}

interface TimeOffEntry {
  id: string;
  startsAt: string;
  endsAt: string;
}

const weekDays = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

function minuteToClock(minute: number) {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

function clockToMinute(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function AvailabilityContent({ locale }: { locale: Locale }) {
  const user = useStaffUser();
  const [doctorChoices, setDoctorChoices] = useState<DoctorChoice[]>([]);
  const [doctorId, setDoctorId] = useState(user.doctorId ?? "");
  const [timeZone, setTimeZone] = useState("Asia/Damascus");
  const [ranges, setRanges] = useState<WorkingHourRange[]>([]);
  const [timeOff, setTimeOff] = useState<TimeOffEntry[]>([]);
  const [affected, setAffected] = useState<AffectedAppointment[]>([]);
  const [previewComplete, setPreviewComplete] = useState(false);
  const [timeOffForm, setTimeOffForm] = useState({ startsAt: "", endsAt: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  const loadDoctorData = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true);
    setError("");
    try {
      const [hoursResponse, timeOffResponse] = await Promise.all([
        fetch(`/api/staff/doctors/${encodeURIComponent(id)}/working-hours`),
        fetch(`/api/staff/doctors/${encodeURIComponent(id)}/time-off`),
      ]);
      const [hours, timeOffResult] = await Promise.all([
        hoursResponse.json() as Promise<{
          ranges?: WorkingHourRange[];
          timeZone?: string;
          error?: string;
        }>,
        timeOffResponse.json() as Promise<{
          timeOff?: TimeOffEntry[];
          error?: string;
        }>,
      ]);
      if (!hoursResponse.ok) throw new Error(hours.error ?? translate(locale, "genericError"));
      if (!timeOffResponse.ok) {
        throw new Error(timeOffResult.error ?? translate(locale, "genericError"));
      }
      setRanges(hours.ranges ?? []);
      setTimeZone(hours.timeZone ?? "Asia/Damascus");
      setTimeOff(timeOffResult.timeOff ?? []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : translate(locale, "genericError"));
    } finally {
      setLoading(false);
    }
  }, [locale]);

  useEffect(() => {
    let active = true;
    async function loadDoctors() {
      try {
        const response =
          user.role === "Admin"
            ? await fetch("/api/admin/doctors")
            : await fetch("/api/public/doctors");
        const result = (await response.json()) as {
          doctors?: DoctorChoice[];
          error?: string;
        };
        if (!response.ok) throw new Error(result.error ?? translate(locale, "genericError"));
        if (!active) return;
        const available = result.doctors ?? [];
        setDoctorChoices(available);
        if (user.role === "Admin" && !doctorId && available[0]) {
          setDoctorId(available[0].id);
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : translate(locale, "genericError"));
      }
    }
    void loadDoctors();
    return () => {
      active = false;
    };
  }, [doctorId, locale, user.role]);

  useEffect(() => {
    if (doctorId) void loadDoctorData(doctorId);
  }, [doctorId, loadDoctorData]);

  function updateRange(index: number, patch: Partial<WorkingHourRange>) {
    setRanges((current) =>
      current.map((range, rangeIndex) =>
        rangeIndex === index ? { ...range, ...patch } : range,
      ),
    );
  }

  async function saveWorkingHours(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/staff/doctors/${encodeURIComponent(doctorId)}/working-hours`,
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ranges }),
        },
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? translate(locale, "genericError"));
      setNotice(translate(locale, "settingsSaved"));
      await loadDoctorData(doctorId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : translate(locale, "genericError"));
    }
  }

  function localRangeToIso() {
    try {
      return {
        startsAt: clinicDateTimeToInstant(timeOffForm.startsAt, timeZone).toISOString(),
        endsAt: clinicDateTimeToInstant(timeOffForm.endsAt, timeZone).toISOString(),
      };
    } catch {
      throw new Error(translate(locale, "invalidLocalTime"));
    }
  }

  async function previewTimeOff() {
    setError("");
    setNotice("");
    try {
      const range = localRangeToIso();
      const response = await fetch(
        `/api/staff/doctors/${encodeURIComponent(doctorId)}/time-off`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...range, preview: true }),
        },
      );
      const result = (await response.json()) as {
        affectedAppointments?: AffectedAppointment[];
        error?: string;
      };
      if (!response.ok) throw new Error(result.error ?? translate(locale, "genericError"));
      setAffected(result.affectedAppointments ?? []);
      setPreviewComplete(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : translate(locale, "genericError"));
    }
  }

  async function applyTimeOff() {
    setError("");
    setNotice("");
    try {
      const range = localRangeToIso();
      const response = await fetch(
        `/api/staff/doctors/${encodeURIComponent(doctorId)}/time-off`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...range, confirmed: true }),
        },
      );
      const result = (await response.json()) as {
        affectedAppointments?: AffectedAppointment[];
        error?: string;
      };
      if (!response.ok) throw new Error(result.error ?? translate(locale, "genericError"));
      setAffected(result.affectedAppointments ?? []);
      setNotice(translate(locale, "timeOffSaved"));
      setTimeOffForm({ startsAt: "", endsAt: "" });
      setPreviewComplete(false);
      await loadDoctorData(doctorId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : translate(locale, "genericError"));
    }
  }

  return (
    <>
      {user.role === "Admin" && (
        <section className="panel">
          <label>
            {translate(locale, "doctor")}
            <select
              value={doctorId}
              onChange={(event) => setDoctorId(event.target.value)}
            >
              {doctorChoices.map((doctor) => (
                <option key={doctor.id} value={doctor.id}>{doctor.displayName}</option>
              ))}
            </select>
          </label>
        </section>
      )}

      <section className="panel">
        <h2>{translate(locale, "workingHours")}</h2>
        {loading ? (
          <p role="status">{translate(locale, "loading")}</p>
        ) : (
          <form onSubmit={saveWorkingHours}>
            {ranges.map((range, index) => (
              <div className="inline-form record-row" key={`${range.weekday}-${index}`}>
                <label>
                  {translate(locale, "weekday")}
                  <select
                    value={range.weekday}
                    onChange={(event) => updateRange(index, { weekday: Number(event.target.value) })}
                  >
                    {weekDays.map((day, value) => (
                      <option key={day} value={value}>{translate(locale, day)}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {translate(locale, "startTime")}
                  <input
                    type="time"
                    value={minuteToClock(range.startMinute)}
                    onChange={(event) => updateRange(index, { startMinute: clockToMinute(event.target.value) })}
                    required
                  />
                </label>
                <label>
                  {translate(locale, "endTime")}
                  <input
                    type="time"
                    value={minuteToClock(range.endMinute)}
                    onChange={(event) => updateRange(index, { endMinute: clockToMinute(event.target.value) })}
                    required
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setRanges((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                >
                  {translate(locale, "remove")}
                </button>
              </div>
            ))}
            <div className="form-actions">
              <button
                type="button"
                onClick={() =>
                  setRanges((current) => [...current, { weekday: 0, startMinute: 540, endMinute: 840 }])
                }
              >
                {translate(locale, "addRange")}
              </button>
              <button type="submit" disabled={!doctorId}>
                {translate(locale, "saveWorkingHours")}
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="panel">
        <h2>{translate(locale, "timeOff")}</h2>
        <form className="form-grid" onSubmit={(event) => event.preventDefault()}>
          <label>
            {translate(locale, "startsAt")}
            <input
              type="datetime-local"
              value={timeOffForm.startsAt}
              onChange={(event) => {
                setPreviewComplete(false);
                setAffected([]);
                setTimeOffForm((current) => ({ ...current, startsAt: event.target.value }));
              }}
              required
            />
          </label>
          <label>
            {translate(locale, "endsAt")}
            <input
              type="datetime-local"
              value={timeOffForm.endsAt}
              onChange={(event) => {
                setPreviewComplete(false);
                setAffected([]);
                setTimeOffForm((current) => ({ ...current, endsAt: event.target.value }));
              }}
              required
            />
          </label>
          <div className="form-actions">
            <button type="button" onClick={() => void previewTimeOff()} disabled={!doctorId}>
              {translate(locale, "previewImpact")}
            </button>
            <button
              type="button"
              onClick={() => void applyTimeOff()}
              disabled={!doctorId || !previewComplete}
            >
              {translate(locale, "confirmTimeOff")}
            </button>
          </div>
        </form>
        {affected.length > 0 && (
          <div>
            <h3>{translate(locale, "affectedAppointments")}</h3>
            <ul className="record-list">
              {affected.map((appointment) => (
                <li key={appointment.id}>
                  {formatClinicDateTime(new Date(appointment.startsAt), timeZone, locale)} · {appointment.status}
                </li>
              ))}
            </ul>
          </div>
        )}
        {affected.length === 0 && timeOffForm.startsAt && timeOffForm.endsAt && (
          <p className="muted">{translate(locale, "noAffectedAppointments")}</p>
        )}
        {timeOff.length > 0 && (
          <ul className="record-list">
            {timeOff.map((range) => (
              <li key={range.id}>
                {formatClinicDateTime(new Date(range.startsAt), timeZone, locale)} – {formatClinicDateTime(new Date(range.endsAt), timeZone, locale)}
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

export function DoctorAvailabilityPage({ locale }: { locale: Locale }) {
  return (
    <StaffGate
      locale={locale}
      title="doctorAvailability"
      pagePath="/doctor/availability"
      allowedRoles={["Doctor", "Admin"]}
    >
      <AvailabilityContent locale={locale} />
    </StaffGate>
  );
}
