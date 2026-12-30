"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

import { formatClinicDateTime } from "../../domain/time/clinic-time";
import type { Locale } from "../../messages/ui";
import { translate } from "../../messages/ui";

interface Doctor {
  id: string;
  displayName: string;
}

interface Slot {
  startsAt: string;
  endsAt: string;
}

interface BookingConfirmation {
  appointment: {
    patientName: string;
    doctorName: string;
    status: string;
    startsAt: string;
    endsAt: string;
    timeZone: string;
  };
  cancelLink: string;
}

interface ApiResponse {
  error?: string;
  fieldErrors?: Record<string, string>;
  doctors?: Doctor[];
  slots?: Slot[];
  availableSlots?: Slot[];
  timeZone?: string;
}

const defaultTimeZone = "Asia/Damascus";

function messageForStatus(locale: Locale, status: string) {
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

export function BookingFlow({ locale }: { locale: Locale }) {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [doctorId, setDoctorId] = useState("");
  const [date, setDate] = useState("");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selectedStart, setSelectedStart] = useState("");
  const [timeZone, setTimeZone] = useState(defaultTimeZone);
  const [loadingDoctors, setLoadingDoctors] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirmation, setConfirmation] = useState<BookingConfirmation | null>(null);

  useEffect(() => {
    let active = true;
    async function loadDoctors() {
      try {
        const response = await fetch("/api/public/doctors");
        const result = (await response.json()) as ApiResponse;
        if (!response.ok) {
          throw new Error(result.error ?? translate(locale, "genericError"));
        }
        if (!active) return;
        setDoctors(result.doctors ?? []);
        if (result.timeZone) setTimeZone(result.timeZone);
      } catch (reason) {
        if (active) {
          setError(reason instanceof Error ? reason.message : translate(locale, "genericError"));
        }
      } finally {
        if (active) setLoadingDoctors(false);
      }
    }
    void loadDoctors();
    return () => {
      active = false;
    };
  }, [locale]);

  useEffect(() => {
    if (!doctorId || !date) {
      setSlots([]);
      setSelectedStart("");
      return;
    }

    let active = true;
    async function loadSlots() {
      setLoadingSlots(true);
      setError("");
      setSelectedStart("");
      try {
        const query = new URLSearchParams({ date });
        const response = await fetch(
          `/api/public/doctors/${encodeURIComponent(doctorId)}/slots?${query}`,
        );
        const result = (await response.json()) as ApiResponse;
        if (!response.ok) {
          throw new Error(result.error ?? translate(locale, "genericError"));
        }
        if (active) setSlots(result.slots ?? []);
      } catch (reason) {
        if (active) {
          setSlots([]);
          setError(reason instanceof Error ? reason.message : translate(locale, "genericError"));
        }
      } finally {
        if (active) setLoadingSlots(false);
      }
    }
    void loadSlots();
    return () => {
      active = false;
    };
  }, [date, doctorId, locale]);

  async function submitBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setFieldErrors({});
    if (!selectedStart) {
      setFieldErrors({ startsAt: translate(locale, "appointmentTime") });
      return;
    }

    const form = new FormData(event.currentTarget);
    setSubmitting(true);
    try {
      const response = await fetch("/api/public/appointments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          doctorId,
          startsAt: selectedStart,
          fullName: form.get("fullName"),
          phoneNumber: form.get("phoneNumber"),
          language: form.get("language"),
          whatsappConsent: form.get("whatsappConsent") === "on",
        }),
      });
      const result = (await response.json()) as ApiResponse & BookingConfirmation;
      if (response.status === 409 && result.availableSlots) {
        setSlots(result.availableSlots);
        setSelectedStart("");
        setError(result.error ?? translate(locale, "formError"));
        return;
      }
      if (!response.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        setError(result.error ?? translate(locale, "formError"));
        return;
      }
      setConfirmation(result);
    } catch {
      setError(translate(locale, "genericError"));
    } finally {
      setSubmitting(false);
    }
  }

  if (confirmation) {
    const token = new URL(confirmation.cancelLink).pathname.split("/").filter(Boolean).at(-1);
    return (
      <main className="page-content">
        <section className="panel" aria-labelledby="booking-success">
          <h2 id="booking-success">{translate(locale, "bookingConfirmed")}</h2>
          <h3>{translate(locale, "appointmentDetails")}</h3>
          <dl>
            <dt>{translate(locale, "patient")}</dt>
            <dd>{confirmation.appointment.patientName}</dd>
            <dt>{translate(locale, "doctor")}</dt>
            <dd>{confirmation.appointment.doctorName}</dd>
            <dt>{translate(locale, "appointmentTime")}</dt>
            <dd>
              {formatClinicDateTime(
                new Date(confirmation.appointment.startsAt),
                confirmation.appointment.timeZone,
                locale,
              )}
            </dd>
            <dt>{translate(locale, "status")}</dt>
            <dd>{messageForStatus(locale, confirmation.appointment.status)}</dd>
          </dl>
          {token && (
            <Link className="button" href={`/${locale}/links/${encodeURIComponent(token)}`}>
              {translate(locale, "cancelLink")}
            </Link>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className="page-content">
      <section className="panel">
        <form onSubmit={submitBooking} noValidate>
          <div className="form-grid">
            <label>
              {translate(locale, "doctor")}
              <select
                name="doctorId"
                value={doctorId}
                onChange={(event) => setDoctorId(event.target.value)}
                required
              >
                <option value="">{translate(locale, "chooseDoctor")}</option>
                {doctors.map((doctor) => (
                  <option key={doctor.id} value={doctor.id}>
                    {doctor.displayName}
                  </option>
                ))}
              </select>
              {fieldErrors.doctorId && <span className="error">{fieldErrors.doctorId}</span>}
            </label>
            <label>
              {translate(locale, "date")}
              <input
                aria-label={translate(locale, "date")}
                name="date"
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                required
              />
              {fieldErrors.date && <span className="error">{fieldErrors.date}</span>}
            </label>
          </div>

          <fieldset>
            <legend>{translate(locale, "availableSlots")}</legend>
            {!doctorId || !date ? (
              <p className="muted">{translate(locale, "chooseDateAndDoctor")}</p>
            ) : loadingSlots ? (
              <p role="status">{translate(locale, "loading")}</p>
            ) : slots.length === 0 ? (
              <p>{translate(locale, "noAvailableSlots")}</p>
            ) : (
              <div className="slot-list">
                {slots.map((slot) => (
                  <button
                    key={slot.startsAt}
                    type="button"
                    aria-pressed={selectedStart === slot.startsAt}
                    onClick={() => setSelectedStart(slot.startsAt)}
                  >
                    {new Intl.DateTimeFormat(locale, {
                      timeZone,
                      hour: "numeric",
                      minute: "2-digit",
                    }).format(new Date(slot.startsAt))}
                  </button>
                ))}
              </div>
            )}
            {fieldErrors.startsAt && <p className="error">{fieldErrors.startsAt}</p>}
          </fieldset>

          <div className="form-grid">
            <label>
              {translate(locale, "fullName")}
              <input name="fullName" autoComplete="name" required />
              {fieldErrors.fullName && <span className="error">{fieldErrors.fullName}</span>}
            </label>
            <label>
              {translate(locale, "phoneNumber")}
              <input name="phoneNumber" type="tel" autoComplete="tel" required />
              {fieldErrors.phoneNumber && <span className="error">{fieldErrors.phoneNumber}</span>}
            </label>
            <label>
              {translate(locale, "patientLanguage")}
              <select name="language" defaultValue="ar">
                <option value="ar">{translate(locale, "arabic")}</option>
                <option value="en">{translate(locale, "english")}</option>
              </select>
              {fieldErrors.language && <span className="error">{fieldErrors.language}</span>}
            </label>
          </div>

          <label className="checkbox-row">
            <input name="whatsappConsent" type="checkbox" />
            <span>{translate(locale, "whatsappConsent")}</span>
          </label>
          {fieldErrors.whatsappConsent && (
            <p className="error">{fieldErrors.whatsappConsent}</p>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="form-actions">
            <button type="submit" disabled={submitting || loadingDoctors}>
              {submitting ? translate(locale, "submitting") : translate(locale, "bookAppointment")}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
