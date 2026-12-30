"use client";

import { useEffect, useState } from "react";

import { formatClinicDateTime } from "../../domain/time/clinic-time";
import type { Locale } from "../../messages/ui";
import { translate } from "../../messages/ui";

interface LinkStatus {
  action: "Cancel" | "Confirm";
  status: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  actionAllowed: boolean;
  message?: string;
}

interface LinkResponse extends Partial<LinkStatus> {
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

export function PatientLinkPage({
  locale,
  token,
}: {
  locale: Locale;
  token: string;
}) {
  const [link, setLink] = useState<LinkStatus | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch(`/api/public/links/${encodeURIComponent(token)}`);
        const result = (await response.json()) as LinkResponse;
        if (!response.ok) {
          if (active) setInvalid(true);
          return;
        }
        if (active) setLink(result as LinkStatus);
      } catch {
        if (active) setError(translate(locale, "genericError"));
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [locale, token]);

  async function performAction() {
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/public/links/${encodeURIComponent(token)}`, {
        method: "POST",
      });
      const result = (await response.json()) as LinkResponse;
      if (response.status === 404) {
        setInvalid(true);
        return;
      }
      if (!response.ok) {
        setLink((previous) =>
          previous
            ? {
                ...previous,
                status: result.status ?? previous.status,
                actionAllowed: result.actionAllowed ?? false,
                message: result.message,
              }
            : null,
        );
        setError(result.message ?? result.error ?? translate(locale, "genericError"));
        return;
      }
      setLink((previous) =>
        previous
          ? {
              ...previous,
              status: result.status ?? previous.status,
              actionAllowed: false,
            }
          : null,
      );
      setError(translate(locale, "appointmentUpdated"));
    } catch {
      setError(translate(locale, "genericError"));
    } finally {
      setPending(false);
    }
  }

  if (invalid) {
    return (
      <main className="page-content">
        <section className="panel" role="status">
          <p>{translate(locale, "genericInvalidLink")}</p>
        </section>
      </main>
    );
  }

  return (
    <main className="page-content">
      <section className="panel">
        {!link ? (
          <p role="status">{error || translate(locale, "loading")}</p>
        ) : (
          <>
            <h2>{translate(locale, "appointmentStatus")}</h2>
            <dl>
              <dt>{translate(locale, "appointmentTime")}</dt>
              <dd>
                {formatClinicDateTime(
                  new Date(link.startsAt),
                  link.timeZone,
                  locale,
                )}
              </dd>
              <dt>{translate(locale, "status")}</dt>
              <dd>{statusLabel(locale, link.status)}</dd>
            </dl>
            {link.message && <p>{link.message}</p>}
            {error && <p role="status">{error}</p>}
            {link.actionAllowed && (
              <button type="button" onClick={() => void performAction()} disabled={pending}>
                {pending
                  ? translate(locale, "submitting")
                  : link.action === "Cancel"
                    ? translate(locale, "confirmCancellation")
                    : translate(locale, "confirmAttendance")}
              </button>
            )}
          </>
        )}
      </section>
    </main>
  );
}
