"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import { PageHeader } from "../layout/page-header";
import type { Locale, TranslationKey } from "../../messages/ui";
import { translate } from "../../messages/ui";

export interface StaffUser {
  id: string;
  email: string;
  role: "Receptionist" | "Doctor" | "Admin";
  doctorId: string | null;
}

const StaffContext = createContext<StaffUser | null>(null);

export function useStaffUser() {
  const user = useContext(StaffContext);
  if (!user) {
    throw new Error("Staff pages must be rendered inside StaffGate.");
  }
  return user;
}

export function StaffGate({
  locale,
  title,
  pagePath,
  allowedRoles,
  children,
}: {
  locale: Locale;
  title: TranslationKey;
  pagePath: string;
  allowedRoles: readonly StaffUser["role"][];
  children: ReactNode;
}) {
  const [user, setUser] = useState<StaffUser | null>(null);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadSession() {
      try {
        const response = await fetch("/api/auth/session");
        const result = (await response.json()) as { user?: StaffUser };
        if (active && response.ok && result.user) setUser(result.user);
        else if (active && !response.ok && response.status !== 401) {
          setError(translate(locale, "genericError"));
        }
      } catch {
        if (active) setError(translate(locale, "genericError"));
      } finally {
        if (active) setReady(true);
      }
    }
    void loadSession();
    return () => {
      active = false;
    };
  }, [locale]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const result = (await response.json()) as { user?: StaffUser; error?: string };
      if (!response.ok || !result.user) {
        setError(result.error ?? translate(locale, "genericError"));
        return;
      }
      setUser(result.user);
      setPassword("");
    } catch {
      setError(translate(locale, "genericError"));
    } finally {
      setSubmitting(false);
    }
  }

  async function signOut() {
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        setError(translate(locale, "genericError"));
        return;
      }
      setUser(null);
    } catch {
      setError(translate(locale, "genericError"));
    }
  }

  if (!ready) {
    return (
      <>
        <PageHeader locale={locale} title={title} pagePath={pagePath} />
        <main className="page-content"><p role="status">{translate(locale, "loading")}</p></main>
      </>
    );
  }

  if (!user) {
    return (
      <>
        <PageHeader locale={locale} title={title} pagePath={pagePath} />
        <main className="page-content">
          <section className="panel">
            <h2>{translate(locale, "loginTitle")}</h2>
            <form className="form-grid" onSubmit={signIn}>
              <label>
                {translate(locale, "email")}
                <input
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </label>
              <label>
                {translate(locale, "password")}
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </label>
              {error && <p className="error" role="alert">{error}</p>}
              <div className="form-actions">
                <button type="submit" disabled={submitting}>
                  {submitting ? translate(locale, "signingIn") : translate(locale, "signIn")}
                </button>
              </div>
            </form>
          </section>
        </main>
      </>
    );
  }

  if (!allowedRoles.includes(user.role)) {
    return (
      <>
        <PageHeader locale={locale} title={title} pagePath={pagePath} />
        <main className="page-content">
          <p className="error" role="alert">{translate(locale, "noPermission")}</p>
        </main>
      </>
    );
  }

  return (
    <StaffContext.Provider value={user}>
      <PageHeader locale={locale} title={title} pagePath={pagePath} />
      <main className="page-content">
        <div className="toolbar">
          <span>{user.email}</span>
          <span className="muted">{user.role}</span>
          <button type="button" onClick={() => void signOut()}>
            {translate(locale, "signOut")}
          </button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {children}
      </main>
    </StaffContext.Provider>
  );
}
