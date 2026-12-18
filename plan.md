# Clinic Appointment Booking: Implementation Plan

## 1. Technology choices

| Choice | Reason | Traceability |
|---|---|---|
| TypeScript on Node.js | One typed language for the web application and asynchronous worker. | AC-1.2, AC-4.1, BR-8, BR-11 |
| Next.js with React | Server-rendered, responsive public and staff pages with server-side route handlers in one application. | AC-1.1, AC-4.1, AC-6.2, EC-1 |
| PostgreSQL | Relational transactions and database-enforced non-overlap for active appointments; supports UTC timestamps and audit records. | BR-1, BR-14, BR-16, AC-1.3, EC-1 |
| Prisma for ordinary data access, with SQL migrations for database-specific constraints | Typed queries and schema migrations, while retaining PostgreSQL exclusion constraints Prisma does not model directly. | BR-1, BR-14, AC-4.1 |
| PostgreSQL for rate-limit counters | Reuse the database already required by the MVP instead of adding Redis; transaction-scoped advisory locks serialize checks for the same rate-limit key across app instances. | EC-14 |
| `next-intl` for Arabic/English UI localization | Locale-aware routes and translation support; set the page direction to RTL for Arabic and LTR for English. | AC-1.2, AC-4.5, NFR Usability |
| `libphonenumber-js` for phone normalization | Parse and normalize local input to E.164, using the clinic's configured default country. | BR-13, EC-2 |
| Argon2id for staff password hashes | Store password hashes rather than recoverable staff passwords. | AC-6.1 |
| Vitest and Playwright | Fast unit/integration tests and browser-level acceptance tests. | AC-1.1–AC-6.3, EC-1–EC-15 |

## 2. Architecture

- **Web application:** Next.js serves the patient booking flow and authenticated receptionist, doctor, and admin screens. Route handlers call domain services; authorization is checked in those services on every request.
- **Domain services:** Separate appointment/availability, staff/permissions, consent, messaging, and audit-log services. Keep business rules out of page components.
- **PostgreSQL:** Source of truth for appointments, availability, consent, staff, message state, sessions, and audit history. Booking and rescheduling use transactions.
- **Rate-limit service:** Stores rate-limit events in PostgreSQL and checks the configured limits transactionally. A limit breach returns HTTP 429 with a friendly response.
- **Message worker:** A separate Node.js process polls due rows in the durable message log, claims work transactionally, calls the configured provider, and records the result. The worker does not block appointment creation.
- **Provider boundary:** The application depends only on a messaging-provider interface. The MVP implementation is the mock provider; a WhatsApp Cloud API implementation is a later phase.

**Architecture traceability:** BR-1, BR-8–BR-12, BR-14, BR-15, BR-18, AC-1.3, AC-4.1–AC-4.6, AC-6.1, EC-1, EC-4–EC-6, EC-14.

## 3. Data model

Use UUID primary keys and UTC `timestamptz` for instants. Store recurring schedule clock times as local times and interpret them in the configured clinic time zone.

| Table | Main fields and relations | Traceability |
|---|---|---|
| `clinic_settings` | Singleton row: clinic time zone, default country, default slot length, cancellation window, patient minimum advance, patient maximum days ahead, reminder lead time, clinic name. | BR-3, BR-4, BR-5, BR-8, BR-13, BR-16, AC-6.2 |
| `doctors` | `id`, display name, active flag, slot length, timestamps. | BR-1, BR-6, AC-5.1, AC-6.3, EC-11 |
| `staff_users` | `id`, doctor relation when applicable, email (unique), password hash, role, active flag, timestamps. | AC-4.1, AC-6.1 |
| `staff_sessions` | `id`, staff user relation, hashed session token, creation time, last-activity time, absolute expiry, revocation time. Never store the raw cookie token. | AC-6.1 |
| `rate_limit_events` | Rate-limit scope, hashed subject key (IP, normalized phone, or account), and event timestamp; indexed by scope, subject, and timestamp. Expired events are periodically removed. | EC-14 |
| `working_hours` | `id`, doctor relation, weekday, local start and end times. Multiple ranges can be represented for one weekday. | BR-6, BR-16, AC-5.1–AC-5.3 |
| `time_off` | `id`, doctor relation, start and end instants, creation/update metadata. | BR-6, AC-5.2, EC-7 |
| `closed_days` | `id`, clinic-local date, optional label, admin who created it, timestamps. | BR-19, AC-6.2, EC-15 |
| `patients` | `id`, full name, unique E.164 phone, preferred language, consent timestamp/source/recording staff relation, opt-out timestamp. | BR-7, BR-10, BR-13, AC-1.2, AC-1.4, AC-4.5, AC-4.6 |
| `appointments` | `id`, patient and doctor relations, start/end instants, slot-length snapshot, lifecycle status, `needs_rescheduling` flag, message-failure flag, creator staff relation (nullable for patient booking), timestamps. | BR-1–BR-7, BR-14–BR-16, AC-1.2–AC-1.3, AC-4.2–AC-4.5, AC-5.2, AC-6.3 |
| `appointment_link_tokens` | `id`, appointment relation, action (`cancel` or `confirm`), token hash, creation time. Validate expiry against the appointment end time on every use. | BR-18, AC-2.1–AC-2.3, AC-3.1, EC-9 |
| `message_templates` | Message type, language, editable template text, updating admin relation, timestamps. | BR-17, AC-6.2 |
| `message_log` | `id`, appointment relation, message type, appointment start time used for idempotency, locale, rendered text, state, attempt count, next-attempt time, provider reference, last error, timestamps. Do not copy unmasked phone numbers into logs. | BR-8–BR-12, BR-17, AC-2.1, AC-4.2, EC-3–EC-6 |
| `audit_log` | `id`, actor type/id, action, entity type/id, timestamp, old values, new values. Append-only; for patient link actions use actor `patient-link`. | BR-14, AC-4.4, AC-5.2, AC-6.2, AC-6.3 |

### Database protection for BR-1

Add a PostgreSQL GiST exclusion constraint on `appointments`: for rows whose status is `Booked` or `Confirmed`, a doctor ID cannot match another row whose half-open `tstzrange(start_at, end_at, '[)')` overlaps. Enable PostgreSQL's `btree_gist` extension for equality on the doctor ID. This is the final concurrency guard: even simultaneous bookings or reschedules cannot commit overlapping active appointments for one doctor. Also require `end_at > start_at`.

Add a unique constraint to `message_log` on `(appointment_id, message_type, appointment_start_at)` to enforce the BR-9 idempotency key. A reschedule to a different start time has a different key. Add a unique constraint on normalized patient phone and on staff email.

**Data-model traceability:** BR-1, BR-7–BR-18, BR-20, AC-1.2–AC-1.5, AC-2.1–AC-3.1, AC-4.2–AC-4.6, AC-5.2, AC-6.1–AC-6.3, EC-1–EC-11, EC-15.

## 4. API endpoints

All staff routes require an active staff session and enforce role/ownership checks server-side. Public routes use the rate limits in EC-14. Return validation errors in the relevant fields; return the specified slot-conflict message when the database exclusion constraint rejects a booking.

| Endpoint | Purpose | Traceability |
|---|---|---|
| `GET /api/public/doctors` | List active doctors available for public booking. | AC-6.3 |
| `GET /api/public/doctors/{doctorId}/slots?date={date}` | Return available slots for a clinic-local date. | BR-2–BR-4, BR-6, AC-1.1, AC-5.1, EC-15 |
| `POST /api/public/appointments` | Validate patient input, consent and language; atomically create the appointment and eligible message records; return confirmation details and cancel link. | BR-1–BR-4, BR-7–BR-10, BR-13, AC-1.2–AC-1.5, EC-1–EC-3 |
| `GET /api/public/links/{token}` | Validate token and expiry; show current appointment status or the generic invalid-link page. | BR-18, AC-2.3, EC-9 |
| `POST /api/public/links/{token}/cancel` | Apply patient cancellation rules and enqueue a cancellation message only when allowed by consent. | BR-5, BR-10, BR-12, BR-15, AC-2.1–AC-2.3 |
| `POST /api/public/links/{token}/confirm` | Confirm a `Booked` appointment through its valid confirm link. | BR-15, BR-18, AC-3.1 |
| `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/session` | Start/end a staff session and expose its authenticated role. | AC-6.1 |
| `GET /api/staff/appointments?date={date}` | Return the selected day's appointments in doctor/time order, scoped to the caller's permissions. | AC-4.1 |
| `POST /api/staff/appointments` | Create a manual appointment, including phone-agreement consent source and language. | BR-1–BR-3, BR-7, BR-10, BR-13, AC-4.5 |
| `POST /api/staff/appointments/{id}/reschedule` | Atomically claim a free slot, update start/end and status, clear `Needs rescheduling`, cancel pending reminders, and schedule an eligible reminder. | BR-1, BR-6, BR-9, BR-12, BR-14, BR-15, AC-4.2–AC-4.3, EC-6 |
| `POST /api/staff/appointments/{id}/cancel` | Cancel an appointment and release its slot. | BR-5, BR-6, BR-12, BR-14–BR-15 |
| `PATCH /api/staff/appointments/{id}/status` | Mark `Completed` or `No-show` when permitted by the lifecycle and time rule. | BR-14–BR-15, AC-4.4 |
| `PUT /api/staff/doctors/{id}/working-hours` | Create/update a doctor's recurring availability. | BR-6, BR-14, AC-5.1, AC-5.3 |
| `POST /api/staff/doctors/{id}/time-off/preview` | List appointments affected by a proposed time-off range without applying it. | BR-14, AC-5.2 |
| `POST /api/staff/doctors/{id}/time-off` | Apply the range after explicit confirmation and flag affected active appointments. | BR-6, BR-14, AC-5.2, EC-7 |
| `DELETE /api/staff/doctors/{id}/time-off/{timeOffId}` | Remove a time-off range. | BR-6, BR-14 |
| `PATCH /api/staff/patients/{id}/opt-out` | Record opt-out and prevent subsequent message dispatch. | BR-10, AC-4.6 |
| `GET /api/staff/messages` | View message statuses and failures. | BR-11, Permissions Matrix, EC-3–EC-5 |
| `GET /api/admin/audit` | View append-only audit entries. | BR-14, Permissions Matrix |
| `GET/POST /api/admin/doctors`, `PATCH /api/admin/doctors/{id}`; `GET/POST /api/admin/staff`, `PATCH /api/admin/staff/{id}` | Manage doctors and staff accounts, including deactivation. | BR-14, AC-6.1, AC-6.3 |
| `GET/PATCH /api/admin/settings`, `GET/PATCH /api/admin/message-templates` | Read/update clinic settings and message templates. | BR-8, BR-14, AC-6.2 |
| `GET/POST /api/admin/closed-days`, `DELETE /api/admin/closed-days/{id}` | Manage clinic-wide closed days. | BR-19, BR-14, AC-6.2, EC-15 |

**API traceability:** BR-1–BR-20, AC-1.1–AC-6.3, EC-1–EC-15.

## 5. Slot generation and booking

1. For a requested clinic-local date, load the active doctor's weekly working-hour ranges and current slot length. Interpret recurring clock times in the clinic time zone and convert them to UTC instants for comparison and storage.
2. Generate candidate intervals of the doctor's slot length within the working ranges. Exclude candidates intersecting doctor time off, a clinic-wide closed day, or an active (`Booked`/`Confirmed`) appointment. A `Needs rescheduling` appointment remains blocked. Only return slots allowed by the patient booking horizon and minimum-advance rules.
3. Recompute availability inside the booking transaction; never trust a previously displayed slot as a reservation.
4. Insert the appointment. PostgreSQL's exclusion constraint is authoritative under concurrent requests. On a conflict, roll back and return AC-1.3's fresh-availability response.
5. On cancellation, change status in the same transaction so the interval immediately becomes available. On reschedule, claim the new interval and update the old one atomically; reject a conflict without changing the original appointment.

**Slot-generation traceability:** BR-1–BR-7, BR-16, BR-19–BR-20, AC-1.1–AC-1.3, AC-4.2–AC-4.3, AC-5.1–AC-5.3, EC-1, EC-7, EC-13, EC-15.

## 6. Reminder worker and messaging provider

- Create durable `message_log` work in the same database transaction as the appointment change. The message log is both the delivery record and the worker's durable queue.
- Create reminders only for appointments eligible under BR-8. Schedule at `appointment_start - configured_lead_time`; skip if a new or rescheduled appointment is inside that lead time. A reschedule cancels its pending old reminder. The new start time produces a new BR-9 key. A rescheduled `Confirmed` appointment becomes `Booked`.
- Workers claim due rows in a short transaction (using row locks/`SKIP LOCKED`), then call the provider outside the transaction. Re-check appointment status and current consent/opt-out before dispatch so a cancelled appointment or opt-out is not sent later.
- Enforce the unique BR-9 key in PostgreSQL. Repeated job execution finds the existing row rather than creating a duplicate logical message.
- Record one initial attempt and up to three retries. On transient errors, schedule the next attempt after 1, 5, then 15 minutes. Permanent invalid-number errors skip retries. After retries are exhausted or a permanent error occurs, mark `Failed` and set the appointment's message-failure flag.
- Mark a message `Sent` only when the configured provider reports that it accepted the handoff. This matches the spec's definition of “Sent.”
- **Provider interface:** accept a message type, destination patient, locale, rendered content, appointment/start-time idempotency key, and return accepted/permanent-failure/retryable-failure plus an optional provider reference.
- **MVP mock provider:** write the outgoing message to `message_log` and console, then report successful handoff. Tests inject a fake provider that can simulate retries, permanent failures, and provider outages. The real WhatsApp Cloud API adapter is deferred.

**Reminder/provider traceability:** BR-8–BR-12, BR-17, BR-20, AC-1.4, AC-2.1, AC-4.2, AC-4.5–AC-4.6, EC-3–EC-6.

## 7. Authentication and authorization

- Staff sign in with email and password; verify Argon2id hashes and never store plaintext passwords.
- Issue a cryptographically random session token in a Secure, HttpOnly, SameSite cookie; store only its hash in `staff_sessions`.
- On each authenticated request, require an active account and unexpired session. Expire the session after 30 minutes idle or at 12 hours from creation, whichever occurs first; update last activity on valid requests.
- Enforce role permissions in server-side services, including doctor ownership checks. Deactivated users cannot start a session.
- Use PostgreSQL transactions to enforce the specified limits: booking requests by IP and normalized phone, cancel/confirm requests by IP, and failed login attempts by account. Take a transaction-scoped advisory lock for the hashed subject key, count events in the applicable window, and insert an event only when the request is admitted. Return HTTP 429 with a friendly message when a limit is exceeded.
- Patient links contain high-entropy random tokens; persist only token hashes and compare in constant time. Resolve the token before returning any appointment information and enforce expiry at appointment end.

**Authentication traceability:** BR-5, BR-10, BR-18, AC-2.1–AC-3.1, AC-4.1–AC-4.6, AC-6.1, EC-9, EC-14.

## 8. Test strategy

- **Unit tests:** slot interval generation and exclusions; booking-window rules; state transitions; consent and opt-out checks; locale selection; token validity. Use fixed clocks and time-zone fixtures. **Traceability:** BR-2–BR-8, BR-13, BR-15–BR-20, AC-1.1–AC-1.5, AC-2.1–AC-3.1, AC-5.1–AC-5.3.
- **PostgreSQL integration tests:** verify the active-appointment exclusion constraint, including concurrent same-slot inserts where exactly one succeeds; verify reschedule rollback leaves the original appointment unchanged. **Traceability:** BR-1, BR-6, AC-1.3, AC-4.2–AC-4.3, EC-1.
- **API/authorization tests:** cover role/ownership restrictions, session idle and absolute expiry, deactivated accounts, exact rate-limit counts and HTTP 429 responses, and generic invalid-link behavior. **Traceability:** BR-5, BR-18, AC-2.1–AC-2.3, AC-4.1–AC-4.6, AC-6.1, EC-9, EC-14.
- **Messaging-worker tests with a fake provider:** cover consent/no-consent, opt-out, delayed/doubled jobs, BR-9 key uniqueness, reschedule reminder replacement, transient retries at 1/5/15 minutes, permanent errors, final failure flags, and booking independence from provider outages. **Traceability:** BR-8–BR-12, AC-1.4, AC-2.1, AC-4.2, AC-4.5–AC-4.6, EC-3–EC-6.
- **End-to-end browser tests:** patient booking and confirmation page, receptionist daily view/manual booking/reschedule, doctor availability/time off, admin settings/closed days, and Arabic/English RTL/LTR rendering. **Traceability:** AC-1.1–AC-6.3, EC-7, EC-13, EC-15.
- **Performance check:** with 10 doctors and 5,000 appointments, measure slot-list latency and assert p95 under one second on the agreed development machine. **Traceability:** AC-1.1, BR-6, EC-15.
- **Manual usability check:** time five users from opening the booking page until the confirmation page appears; at least four must finish in under two minutes. **Traceability:** AC-1.2, AC-1.4.

## Spec gaps found

- **Cancellation-window setting:** AC-6.2 makes the cancellation window configurable, while BR-5 and AC-2.1/AC-2.2 specify a fixed three-hour window. The precedence is unresolved; do not assume the setting overrides the rule.
- **Slot grid definition:** the spec does not define the grid anchor, handling of a partial final slot, overlapping working-hour ranges, or exact subtraction behavior for time-off intervals. These affect the generation algorithm.
- **Timezone inputs and DST:** OQ-4 leaves the clinic time zone and default country open; DST behavior is explicitly deferred. UTC storage is specified, but local schedule conversion cannot be finalized until those details are resolved.
- **Open availability policy:** OQ-2 and OQ-5 leave per-day/visit-type slot lengths and break handling open.
- **Mock reminder interaction:** AC-3.1 expects a patient to use the confirm link from a reminder, but the MVP mock provider only writes to the message log and console. The spec does not say how a patient obtains that link in the MVP.
- **Link behavior after rescheduling:** the spec does not say whether previously issued cancel/confirm tokens remain valid after an appointment's start/end time changes.
- **Provider handoff ambiguity:** BR-9 requires at-most-once logical messages, but the spec does not define how to handle a provider accepting a message when the acknowledgement is lost. A database idempotency key prevents duplicate local jobs but alone cannot prove exactly-once external delivery.
- **Rate-limit windows:** the numeric limits are specified, but whether each window is fixed or rolling is not. The phone-number limit also does not specify how to count attempts when input cannot be normalized.
- **Performance environment:** the workload and p95 target are stated, but “normal development machine” has no hardware profile, limiting reproducibility.
- **Other explicitly open/future items:** patient history (OQ-6), audit/message retention (OQ-7), and the listed future-work items for data deletion, secret rotation, template validation, numeral formats, webhook handling, caching, and related DST cases remain unresolved.
