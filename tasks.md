# Clinic Appointment Booking: Implementation Tasks

Tasks are ordered by dependency. Each is scoped for an independently committable change of roughly fewer than 300 changed lines. Project setup and the database schema come first; all UI work follows the backend and its integration checks.

## T1 — Bootstrapping the application and test tooling

- **Spec requirements:** Foundation for AC-1.1, AC-4.1, EC-1.
- **Files or modules likely to change:** `package.json`, `tsconfig.json`, `next.config.*`, `src/app/layout.tsx`, `vitest.config.*`, `playwright.config.*`, `.env.example`.
- **Depends on:** None.
- **Done when:**
  - `project-bootstrap.test.ts` passes.
  - The TypeScript type-check and production build complete successfully.
  - Vitest and Playwright can run their empty/smoke suites from the documented project scripts.

## T2 — Creating the PostgreSQL schema and migrations

- **Spec requirements:** BR-1, BR-7–BR-20; AC-1.2, AC-4.5, AC-6.1–AC-6.3, EC-1, EC-9, EC-14.
- **Files or modules likely to change:** `prisma/schema.prisma`, `prisma/migrations/*`, `src/db/*`.
- **Depends on:** T1.
- **Done when:**
  - `schema-migration.integration.test.ts` applies the schema to an empty PostgreSQL database and verifies the required relations.
  - `active-appointment-exclusion.integration.test.ts` proves overlapping `Booked`/`Confirmed` appointments for one doctor are rejected, while non-overlapping or final-status appointments are accepted.
  - `message-idempotency-constraint.integration.test.ts` verifies the BR-9 key is unique.
  - `rate-limit-counter-schema.integration.test.ts` verifies fixed-window counter uniqueness by scope, subject, and window start.

## T3 — Defining clinic settings, time, and phone-number primitives

- **Spec requirements:** BR-3, BR-4, BR-13, BR-16, BR-20; AC-1.2, AC-1.5, AC-4.5, AC-6.2, EC-2, EC-8.
- **Files or modules likely to change:** `src/domain/settings/*`, `src/domain/time/*`, `src/domain/phones/*`, `tests/domain/settings/*`, `tests/domain/time/*`, `tests/domain/phones/*`.
- **Depends on:** T2.
- **Done when:**
  - `clinic-settings.test.ts` verifies the `Asia/Damascus` time zone, Syria (`SY`) default country, default slot length, cancellation window, reminder lead time, and configurable booking limits.
  - `phone-normalization.test.ts` verifies Syrian local input normalizes to E.164 and invalid input is rejected.
  - `clinic-time.test.ts` verifies local display/UTC storage and that changing the clinic time zone does not change an existing appointment's UTC instant.
  - `booking-window-boundaries.test.ts` verifies the inclusive BR-20 limits for the patient lead time and booking horizon.

## T4 — Implementing staff authentication and sessions

- **Spec requirements:** AC-4.1, AC-6.1.
- **Files or modules likely to change:** `src/domain/auth/*`, `src/app/api/auth/*`, `tests/domain/auth/*`, `tests/api/auth/*`.
- **Depends on:** T3.
- **Done when:**
  - `staff-login-and-session-expiry.test.ts` verifies email/password authentication, 30-minute idle expiry, 12-hour maximum lifetime, and deactivated-user login rejection.
  - `server-side-role-permissions.test.ts` verifies receptionist/admin/doctor role and doctor-ownership checks are enforced server-side.
  - Staff sessions use secure, HttpOnly cookies and persist only a hash of the session token.
  - Rate limits are not implemented in this task; they are added in T19.

## T4a — Seeding the development database

- **Spec requirements:** AC-6.1, AC-5.1 (needs a first admin and sample schedule to use the app).
- **Files or modules likely to change:** `prisma/seed.ts`, `package.json`, `prisma.config.ts`, `.env.example`.
- **Depends on:** T2, T4.
- **Done when:**
  - `npm run db:seed` creates clinic settings, one admin, one receptionist, two doctors with Sunday to Thursday 09:00-14:00 working hours, and one doctor staff account.
  - Running the seed twice creates no duplicates and no errors.
  - Passwords are hashed with the same Argon2id code as the login and read from SEED_* environment variables.
  - The script refuses to run when NODE_ENV is production.

## T5 — Implementing availability and schedule rules

- **Spec requirements:** BR-2, BR-3, BR-4, BR-6, BR-16, BR-19, BR-20; AC-1.1, AC-5.1, AC-5.3, AC-6.2, EC-8, EC-13, EC-15, EC-16.
- **Files or modules likely to change:** `src/domain/availability/*`, `src/domain/working-hours/*`, `src/domain/closed-days/*`, `tests/domain/availability/*`, `tests/domain/working-hours/*`.
- **Depends on:** T2, T3.
- **Done when:**
  - `slot-grid.test.ts` verifies slots start at each range start, advance by the doctor's slot length, drop a partial final slot, and produce the nine 20-minute slots in AC-1.1.
  - `overlapping-working-hours.test.ts` verifies overlapping ranges are rejected when saved and multiple non-overlapping ranges on one day are accepted.
  - `availability-exclusions.test.ts` verifies a candidate slot is unavailable when it intersects time off, a closed day, or an active appointment; a `Needs rescheduling` appointment remains blocked.
  - `existing-appointments-survive-schedule-changes.test.ts` verifies changing working hours or slot length does not delete/move existing appointments and new slot length affects newly generated availability.
  - `closed-day-availability.test.ts` verifies no slots are available on an admin-configured clinic-wide closed day.

## T6 — Implementing patient consent, opt-out, and link tokens

- **Spec requirements:** BR-10, BR-18; AC-1.2, AC-1.4, AC-2.3, AC-3.1, AC-4.5, AC-4.6, EC-9.
- **Files or modules likely to change:** `src/domain/patients/*`, `src/domain/consent/*`, `src/domain/appointment-links/*`, `tests/domain/consent/*`, `tests/domain/appointment-links/*`.
- **Depends on:** T2, T3.
- **Done when:**
  - `consent-recording.test.ts` verifies timestamp, source (`web`/`staff`), and recording staff identity are stored correctly.
  - `opt-out-blocks-messages.test.ts` verifies an opted-out patient cannot receive a provider handoff.
  - `appointment-link-token.test.ts` verifies cancel/confirm tokens are unguessable, resolve only to their appointment/action, and are not usable after appointment end.
  - `invalid-link-privacy.test.ts` verifies invalid/expired links return the generic page without appointment details.

## T7 — Adding append-only audit recording

- **Spec requirements:** BR-14; AC-4.4, AC-5.2, AC-6.2, AC-6.3.
- **Files or modules likely to change:** `src/domain/audit/*`, `src/db/audit-repository.*`, `tests/domain/audit/*`.
- **Depends on:** T2.
- **Done when:**
  - `audit-append-only.test.ts` verifies entries can be appended but not updated or deleted through the application.
  - `audit-actor-and-values.test.ts` verifies actor, action, timestamp, old/new values, and `patient-link` actor labeling.
  - `audit-appointment-creation.test.ts` verifies creation is represented in the audit log.

## T8 — Creating the message log and provider boundary

- **Spec requirements:** BR-9, BR-10, BR-17; AC-1.4, AC-2.1, AC-4.2, AC-4.5, AC-4.6, EC-17.
- **Files or modules likely to change:** `src/domain/messaging/*`, `src/providers/messaging/*`, `src/app/api/staff/messages/*`, `tests/domain/messaging/*`, `tests/providers/messaging/*`.
- **Depends on:** T2, T3, T6, T7.
- **Done when:**
  - `message-enqueue-contract.test.ts` verifies the shared enqueue service records booking, cancellation, and reschedule message types with the BR-9 idempotency key.
  - `mock-provider-output.test.ts` verifies the mock provider writes rendered content, including links, to the message log and console and exposes it to the staff message screen; successful handoff means `Sent`.
  - `message-content-privacy.test.ts` verifies rendered messages contain no diagnosis, visit reason, or medical detail.
  - Provider calls are replaceable with a fake in tests; no real messages are sent.

## T9 — Implementing patient booking

- **Spec requirements:** BR-1–BR-4, BR-7, BR-10, BR-13, BR-14; AC-1.1–AC-1.5, EC-1–EC-3, EC-10.
- **Files or modules likely to change:** `src/domain/appointments/booking/*`, `src/app/api/public/appointments/route.ts`, `tests/domain/appointments/booking/*`, `tests/api/public/appointments/*`.
- **Depends on:** T3, T5, T6, T7, T8.
- **Done when:**
  - `patient-booking.test.ts` creates a `Booked` appointment with valid data and returns confirmation details plus a cancel link.
  - `booking-without-consent.test.ts` allows booking without consent, creates no WhatsApp message, and still returns the confirmation-page cancel link.
  - `booking-validation.test.ts` rejects invalid phone input with a field error and creates nothing.
  - `concurrent-booking.integration.test.ts` races two submissions for one slot; exactly one succeeds and the other receives AC-1.3's conflict behavior.
  - `patient-booking-limits.test.ts` verifies past-slot rejection, patient lead-time, 60-day horizon, and maximum of three future active appointments.
  - `patient-booking-message-enqueue.test.ts` verifies an eligible booking enqueues its confirmation message.

## T10 — Implementing manual staff bookings

- **Spec requirements:** BR-1–BR-3, BR-7, BR-10, BR-13, BR-14; AC-4.5, EC-10.
- **Files or modules likely to change:** `src/domain/appointments/booking/*`, `src/app/api/staff/appointments/route.ts`, `tests/domain/appointments/booking/*`, `tests/api/staff/appointments/*`.
- **Depends on:** T4, T5, T6, T7, T8, T9.
- **Done when:**
  - `manual-booking-consent.test.ts` verifies a staff booking records phone agreement, staff identity, and `staff` source.
  - `staff-booking-exemptions.test.ts` verifies receptionist/admin booking follows the staff booking exemptions.
  - `manual-booking-message-enqueue.test.ts` verifies an eligible manually created appointment enqueues its confirmation message.

## T11 — Implementing patient cancellation and confirmation

- **Spec requirements:** BR-5, BR-12, BR-15, BR-18, BR-20; AC-2.1–AC-2.3, AC-3.1, EC-9.
- **Files or modules likely to change:** `src/domain/appointments/patient-actions/*`, `src/app/api/public/links/*`, `tests/domain/appointments/patient-actions/*`, `tests/api/public/links/*`.
- **Depends on:** T6, T7, T8, T9.
- **Done when:**
  - `patient-cancellation-window.test.ts` verifies patient cancellation through the configured window and rejection after it, including the inclusive limit.
  - `patient-cancel-slot-release.test.ts` verifies cancellation makes the slot available and cancels pending reminders.
  - `patient-cancellation-message-enqueue.test.ts` verifies a cancellation message is enqueued only with consent and without opt-out.
  - `patient-confirmation.test.ts` verifies a valid link transitions `Booked` to `Confirmed` and rejects disallowed transitions.
  - `link-status-and-expiry.test.ts` verifies a valid token shows current status until appointment end; invalid/expired links reveal no appointment information.

## T12 — Implementing staff cancellation and status changes

- **Spec requirements:** BR-5, BR-12, BR-14, BR-15; AC-4.4.
- **Files or modules likely to change:** `src/domain/appointments/staff-actions/*`, `tests/domain/appointments/staff-actions/*`.
- **Depends on:** T4, T7, T8, T9, T11.
- **Done when:**
  - `staff-cancel-permissions.test.ts` verifies receptionist/admin cancellation and doctors cancelling their own appointments at any time.
  - `staff-cancel-slot-release.test.ts` verifies cancellation releases the slot, clears `Needs rescheduling`, and cancels pending reminders.
  - `staff-cancellation-message-enqueue.test.ts` verifies cancellation message enqueue obeys consent and opt-out.
  - `staff-status-transition.test.ts` verifies completion/no-show are allowed only after appointment start and all status changes are audited.

## T13 — Implementing staff rescheduling

- **Spec requirements:** BR-1, BR-6, BR-7, BR-9, BR-12, BR-14, BR-15, BR-18; AC-4.2–AC-4.3, EC-6, EC-10, EC-18.
- **Files or modules likely to change:** `src/domain/appointments/staff-actions/*`, `src/domain/appointment-links/*`, `tests/domain/appointments/staff-actions/*`, `tests/domain/appointment-links/*`.
- **Depends on:** T4, T5, T6, T7, T8, T9, T12.
- **Done when:**
  - `staff-reschedule.test.ts` verifies a free-slot reschedule, `Confirmed` to `Booked`, old slot release, new slot claim, and unchanged phone appointment count.
  - `reschedule-conflict-rollback.integration.test.ts` verifies a taken slot is rejected without changing the original appointment.
  - `reschedule-link-rotation.test.ts` verifies old cancel/confirm tokens are revoked and new tokens issued.
  - `reschedule-message-enqueue.test.ts` verifies the reschedule message is enqueued only with consent and without opt-out.
  - `reschedule-audit-and-flag-clear.test.ts` verifies rescheduling is audited and clears `Needs rescheduling`.

## T14 — Implementing time-off changes and affected-appointment flags

- **Spec requirements:** BR-6, BR-14; AC-5.2, EC-7.
- **Files or modules likely to change:** `src/domain/time-off/*`, `src/domain/appointments/*`, `tests/domain/time-off/*`.
- **Depends on:** T4, T5, T7, T12, T13.
- **Done when:**
  - `time-off-affected-appointments.test.ts` verifies affected appointments are listed, explicit confirmation is required, and affected appointments are flagged.
  - `time-off-slot-blocking.test.ts` verifies flagged appointments keep slots blocked until rescheduled or cancelled.
  - `time-off-audit.test.ts` verifies time-off changes and affected appointment flag changes are audited.

## T15 — Implementing doctor deactivation behavior

- **Spec requirements:** BR-6, BR-14; AC-6.3, EC-11.
- **Files or modules likely to change:** `src/domain/doctors/deactivation.*`, `src/domain/audit/*`, `tests/domain/doctors/*`.
- **Depends on:** T4, T5, T7, T12, T13.
- **Done when:**
  - `doctor-deactivation-flags.test.ts` verifies only future `Booked`/`Confirmed` appointments are flagged; final statuses are never flagged.
  - `deactivated-doctor-availability.test.ts` verifies a deactivated doctor is hidden from public booking while historical appointments remain unchanged.
  - `doctor-deactivation-audit.test.ts` verifies the staff change is appended to the audit log.

## T16 — Implementing reminder eligibility and scheduling

- **Spec requirements:** BR-8, BR-9, BR-12; AC-4.2, EC-5–EC-6.
- **Files or modules likely to change:** `src/domain/messaging/reminders/*`, `src/domain/appointments/*`, `tests/domain/messaging/reminders/*`.
- **Depends on:** T5, T8, T9, T11, T13.
- **Done when:**
  - `reminder-eligibility-and-scheduling.test.ts` verifies configured lead time, eligible statuses, consent/opt-out, and skip behavior for appointments created/rescheduled inside the lead time.
  - `delayed-reminder-eligibility.test.ts` verifies a delayed reminder is scheduled for dispatch only when the appointment has not started and remains eligible.
  - `reschedule-replaces-pending-reminder.test.ts` verifies rescheduling cancels the old pending reminder and schedules a new eligible reminder with the new start-time key.

## T17 — Implementing message dispatch

- **Spec requirements:** BR-9, BR-10, BR-17; AC-1.4, AC-2.1, AC-4.2, AC-4.5–AC-4.6, EC-4–EC-5, EC-12.
- **Files or modules likely to change:** `src/workers/message-worker.*`, `src/domain/messaging/*`, `tests/workers/message-worker/*`.
- **Depends on:** T8–T13, T16.
- **Done when:**
  - `message-dispatch-worker.test.ts` verifies due message rows are claimed once locally and handed to the configured provider.
  - `message-consent-and-opt-out.test.ts` verifies dispatch rechecks consent and opt-out before handoff.
  - `delayed-and-duplicate-message-jobs.test.ts` verifies delayed jobs are handled and repeated jobs do not create another logical message.
  - `booking-provider-outage.test.ts` verifies booking succeeds while the provider is unavailable.
  - `inbound-replies-unhandled.test.ts` verifies inbound patient replies are not processed in the MVP.

## T18 — Implementing message retries and failure handling

- **Spec requirements:** BR-11; EC-3–EC-4.
- **Files or modules likely to change:** `src/workers/message-worker.*`, `src/domain/messaging/*`, `tests/workers/message-worker/*`.
- **Depends on:** T17.
- **Done when:**
  - `message-retry-policy.test.ts` verifies one initial attempt and up to three retries after 1, 5, and 15 minutes.
  - `permanent-message-failure.test.ts` verifies invalid-number errors skip retries, mark the message `Failed`, and flag the appointment for follow-up.
  - `exhausted-message-retries.test.ts` verifies exhausted retries mark the message `Failed` and flag the appointment.

## T19 — Implementing PostgreSQL fixed-window rate limits

- **Spec requirements:** EC-14.
- **Files or modules likely to change:** `src/domain/rate-limits/*`, `src/db/rate-limit-repository.*`, `src/app/api/auth/*`, `src/app/api/public/appointments/*`, `src/app/api/public/links/*`, `tests/domain/rate-limits/*`.
- **Depends on:** T2, T4, T9, T11, T12.
- **Done when:**
  - `fixed-window-rate-limits.test.ts` verifies the booking IP, normalized-phone, cancel/confirm IP, and staff-account thresholds and HTTP 429 friendly response.
  - `unnormalized-phone-rate-limit.test.ts` verifies unnormalizable phone requests count against IP only.
  - `postgres-rate-limit-counter.integration.test.ts` verifies atomic fixed-window increments and limits across concurrent requests.

## T20 — Implementing staff schedule and appointment APIs

- **Spec requirements:** BR-5–BR-6, BR-14–BR-15; AC-4.1–AC-4.6, AC-5.1–AC-5.3, AC-6.3, EC-6–EC-7, EC-11.
- **Files or modules likely to change:** `src/app/api/staff/appointments/*`, `src/app/api/staff/doctors/*`, `src/app/api/staff/patients/*`, `src/domain/staff/*`, `tests/api/staff/*`.
- **Depends on:** T4, T10, T12–T15, T18.
- **Done when:**
  - `daily-appointments-api.test.ts` verifies date selection, grouping by doctor, ordering by time, and permission-scoped results.
  - `staff-appointment-actions-api.test.ts` verifies create, cancel, reschedule, completion/no-show, and opt-out endpoints enforce the domain rules.
  - `doctor-working-hours-and-time-off-api.test.ts` verifies schedule edits preserve existing appointments and time-off preview/apply requires confirmation.
  - `staff-message-log-api.test.ts` verifies authorized staff can view message statuses, failures, and rendered messages.

## T21 — Implementing admin management APIs

- **Spec requirements:** BR-14, BR-19; AC-6.1–AC-6.3, EC-15.
- **Files or modules likely to change:** `src/app/api/admin/doctors/*`, `src/app/api/admin/staff/*`, `src/app/api/admin/settings/*`, `src/app/api/admin/closed-days/*`, `src/app/api/admin/audit/*`, `tests/api/admin/*`.
- **Depends on:** T4, T7, T8, T14, T15, T19.
- **Done when:**
  - `admin-doctor-and-staff-management.test.ts` verifies create/edit/deactivate and public doctor visibility rules.
  - `admin-clinic-settings-and-closed-days.test.ts` verifies settings/templates and clinic-wide closed-day management.
  - `admin-audit-log-api.test.ts` verifies admins can view audit entries and other roles cannot.

## T22 — Verifying booking and patient-link integration

- **Spec requirements:** BR-1–BR-5, BR-7, BR-10, BR-13, BR-15, BR-18, BR-20; AC-1.1–AC-3.1, EC-1–EC-3, EC-9–EC-10.
- **Files or modules likely to change:** `tests/integration/booking/*`, `tests/integration/patient-links/*`.
- **Depends on:** T9–T13, T19.
- **Done when:**
  - `appointment-booking.integration.test.ts` passes, including concurrent booking, booking limits, validation, and consent/no-consent behavior.
  - `patient-links.integration.test.ts` passes for cancellation, confirmation, inclusive cancellation limits, expiry, and privacy.
  - `manual-booking.integration.test.ts` verifies phone-agreement consent, staff attribution, and staff booking exemptions.

## T23 — Verifying availability, staff, and admin integration

- **Spec requirements:** BR-6, BR-14, BR-16, BR-19; AC-4.1–AC-6.3, EC-7–EC-8, EC-11, EC-13, EC-15–EC-16.
- **Files or modules likely to change:** `tests/integration/availability/*`, `tests/integration/staff/*`, `tests/integration/admin/*`.
- **Depends on:** T5, T14, T15, T20, T21, T22.
- **Done when:**
  - `availability-and-time-off.integration.test.ts` passes for grid generation, exclusions, closed days, time-off confirmation, and existing appointment preservation.
  - `staff-management.integration.test.ts` passes for permissions, status changes, rescheduling, deactivation, and audit entries.
  - `admin-management.integration.test.ts` passes for staff/doctors, settings, templates, closed days, and audit viewing.

## T24 — Verifying messaging integration

- **Spec requirements:** BR-8–BR-12, BR-17; AC-1.4, AC-2.1, AC-4.2, AC-4.5–AC-4.6, EC-3–EC-6, EC-12, EC-17–EC-19.
- **Files or modules likely to change:** `tests/integration/messaging/*`, `tests/workers/message-worker/*`.
- **Depends on:** T8–T18, T20, T22.
- **Done when:**
  - `messages-and-retries.integration.test.ts` passes for mock-provider output, eligible reminders, consent/opt-out, idempotency, retries, permanent failures, and failure flags.
  - `provider-at-least-once.integration.test.ts` verifies retry after lost acknowledgement reuses the same key and duplicate handoff is possible.
  - `message-enqueue-flows.integration.test.ts` verifies booking, cancellation, and rescheduling enqueue the appropriate messages.

## T25 — Verifying rate limits and slot-list performance

- **Spec requirements:** BR-6; AC-1.1, EC-14–EC-15.
- **Files or modules likely to change:** `tests/performance/*`, `tests/integration/rate-limits/*`.
- **Depends on:** T5, T9, T11, T19–T24.
- **Done when:**
  - `rate-limits.integration.test.ts` verifies fixed-window thresholds and HTTP 429 behavior through the public and authentication endpoints.
  - `slot-list-performance.spec.ts` verifies p95 under one second for 10 doctors and 5,000 appointments.

## T26 — Building the patient booking interface

- **Spec requirements:** BR-2–BR-4, BR-7, BR-10, BR-13, BR-16, BR-20; AC-1.1–AC-1.5, EC-1–EC-3, EC-10, EC-15.
- **Files or modules likely to change:** `src/app/[locale]/booking/*`, `src/components/booking/*`, `src/messages/*`, `tests/e2e/patient-booking.spec.ts`.
- **Depends on:** T9, T19, T22–T25.
- **Done when:**
  - `patient-booking.spec.ts` verifies doctor/date/slot selection, language, optional consent, validation errors, confirmation page details, and always-visible cancel link.
  - `patient-availability.spec.ts` verifies booked/unavailable slots are not offered and a concurrent conflict refreshes availability with the specified error.
  - `patient-booking-locales.spec.ts` verifies Arabic RTL and English LTR booking flows.
  - `booking-usability.manual-check` records the timer from page open to confirmation for five users; at least four finish in under two minutes.

## T27 — Building patient cancel and confirm link pages

- **Spec requirements:** BR-5, BR-10, BR-15, BR-18, BR-20; AC-2.1–AC-2.3, AC-3.1, EC-9, EC-18.
- **Files or modules likely to change:** `src/app/[locale]/links/*`, `src/components/appointment-links/*`, `tests/e2e/patient-links.spec.ts`.
- **Depends on:** T11, T13, T22, T24, T26.
- **Done when:**
  - `patient-cancel-link.spec.ts` verifies allowed cancellation, late-cancel instruction, current status, and consent-dependent provider message.
  - `patient-confirm-link.spec.ts` verifies confirmation from a valid reminder link.
  - `patient-link-privacy.spec.ts` verifies invalid/expired links show only the generic page.
  - `patient-link-reschedule-rotation.spec.ts` verifies old tokens stop working after reschedule and new tokens work.

## T28 — Building the receptionist schedule interface

- **Spec requirements:** BR-5–BR-7, BR-10, BR-14–BR-15; AC-4.1–AC-4.6, EC-6, EC-11, EC-17.
- **Files or modules likely to change:** `src/app/[locale]/staff/appointments/*`, `src/components/staff/*`, `tests/e2e/staff-schedule.spec.ts`.
- **Depends on:** T10, T12–T14, T20, T22–T25.
- **Done when:**
  - `staff-schedule.spec.ts` verifies daily grouping/order/status, manual phone booking and consent, reschedule/cancel, completed/no-show, and opt-out.
  - `staff-message-log.spec.ts` verifies the mock-rendered message, including links, is visible to receptionists.
  - Role visibility is correct while server-side checks remain authoritative.

## T29 — Building the doctor availability interface

- **Spec requirements:** BR-6, BR-14–BR-16, BR-19–BR-20; AC-5.1–AC-5.3, EC-7–EC-8, EC-13, EC-16.
- **Files or modules likely to change:** `src/app/[locale]/doctor/availability/*`, `src/components/availability/*`, `tests/e2e/doctor-availability.spec.ts`.
- **Depends on:** T5, T14, T15, T20, T23, T25.
- **Done when:**
  - `doctor-availability.spec.ts` verifies working-hour edits, overlapping-range rejection, time-off impact preview/confirmation, affected flags, and existing appointments remain intact.
  - Arabic and English availability pages render with the correct text direction.

## T30 — Building admin management interfaces

- **Spec requirements:** BR-8, BR-14, BR-19; AC-6.1–AC-6.3, EC-15.
- **Files or modules likely to change:** `src/app/[locale]/admin/*`, `src/components/admin/*`, `tests/e2e/admin-management.spec.ts`.
- **Depends on:** T21, T23, T25.
- **Done when:**
  - `admin-management.spec.ts` verifies doctor/staff create, edit, deactivate, and clinic settings/template updates.
  - `admin-closed-days.spec.ts` verifies clinic-wide closed days prevent public slots.
  - `admin-audit-log.spec.ts` verifies authorized audit-log viewing.
  - Arabic and English admin navigation renders with the correct text direction.
