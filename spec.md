# Clinic Appointment Booking: Specification

> Status: Draft v0.1
> Rule: this file describes WHAT and WHY only. No framework, database, or library choices here (those go in `plan.md`).
> Rule: every business rule has an ID (BR-x). Tasks and tests must reference these IDs.

---

## 1. Problem and Goals

Small clinics manage appointments by phone calls and paper notebooks. This causes double bookings, forgotten appointments (no-shows), and a lot of receptionist time spent calling patients.

**Goals**
- G1: Let patients book an appointment online without calling the clinic.
- G2: Prevent double booking completely.
- G3: Reduce no-shows by sending confirmations and reminders automatically through a messaging provider interface. The MVP uses a mock provider; the real WhatsApp Cloud API is a later phase.
- G4: Give the receptionist one screen to see and manage the day's schedule.

**Success metrics (for evaluating the MVP)**
- Booking time is checked manually: the timer starts when a patient opens the booking page and stops when the confirmation page appears. At least 4 of 5 test users finish in under 2 minutes.
- Zero double-booked slots.
- 100% of eligible reminders are attempted, and failures are flagged (see BR-8 and BR-11).

---

## 2. Non-Goals (deliberately NOT building)

- Online payments
- Video consultations
- Medical records, diagnoses, prescriptions
- Multiple clinics (multi-tenancy). This is a **single clinic** system.
- Mobile native app (responsive web only)
- Patient accounts with passwords (patients are identified by phone number only)
- Insurance handling
- Two-way chat with patients inside the app

---

## 3. Roles

| Role | Description |
|---|---|
| **Patient** | Anonymous visitor who books via a public page. Identified by phone number. No login. |
| **Receptionist** | Staff member. Manages appointments for all doctors. |
| **Doctor** | Manages own working hours and sees own schedule. |
| **Admin** | Manages doctors, staff accounts, and clinic settings. |

---

## 4. Glossary

- **Slot**: a fixed-length time window in a doctor's schedule that can hold at most one appointment.
- **Slot length**: duration of a slot, set once per doctor (default 20 minutes).
- **Working hours**: weekly recurring availability of a doctor (e.g., Sun to Thu, 09:00 to 14:00), represented by one or more ranges per day.
- **Time off**: a date or time range when a doctor is unavailable (overrides working hours).
- **Clinic time zone**: the single time zone of the clinic. All times shown to users are in this zone.
- **Reminder**: a WhatsApp message sent before the appointment.
- **Opt-in**: the patient's explicit consent to receive WhatsApp messages.

---

## 5. User Stories and Acceptance Criteria

### US-1: Patient books an appointment
As a patient, I want to pick a doctor, a date, and a free slot, so that I can reserve a visit without calling.

- **AC-1.1** Given a doctor with working hours on Sunday 09:00 to 12:00 and 20-minute slots, when I open that doctor's availability for that Sunday, then I see 9 slots, and already-booked slots are not shown as available.
- **AC-1.2** Given a free slot, when I submit my full name, a valid phone number, and a language (`ar` or `en`, default `ar`), then an appointment is created with status `Booked` and I see a confirmation page with the details and a cancel link, whether or not I consent to WhatsApp messages.
- **AC-1.3** Given a slot that was just booked by someone else, when I submit the form, then I see an error "This slot is no longer available" and I am returned to the slot list with fresh availability. No appointment is created.
- **AC-1.4** Given I do not tick the optional consent checkbox, when I submit, then I can still book, but no WhatsApp messages are sent to me (see BR-10). The confirmation page still shows the cancel link.
- **AC-1.5** Given an invalid phone number, when I submit, then I see a field-level error and nothing is created.

### US-2: Patient cancels an appointment
As a patient, I want to cancel using a link from my confirmation page or message, so that the slot is freed for others.

- **AC-2.1** Given a `Booked` or `Confirmed` appointment whose start time is at least the configured cancellation window away, when I open my cancel link and confirm, then status becomes `Cancelled`, the slot becomes free, and a cancellation message is sent through the configured provider only if I have consented and have not opted out.
- **AC-2.2** Given an appointment whose start time is less than the configured cancellation window away, when I open my cancel link, then I see "Please call the clinic to cancel" and nothing changes.
- **AC-2.3** Given a valid link token, when I open it before the appointment ends, then I see the appointment's current status and any action allowed for that link. After the appointment ends, or if the token is invalid, I see the generic "link not valid" page without appointment information.

### US-3: Patient confirms attendance
As a patient, I want to confirm I'm coming, so that the clinic knows.

- **AC-3.1** Given a `Booked` appointment, when I open the confirm link from the reminder, then status becomes `Confirmed`.

### US-4: Receptionist manages the schedule
As a receptionist, I want to see, create, reschedule, and cancel appointments, so that I can handle walk-ins and phone requests.

- **AC-4.1** Given I am logged in, when I open the daily view, then I see all appointments of the selected day grouped by doctor, ordered by time, with status.
- **AC-4.2** Given a `Booked` or `Confirmed` appointment, when I reschedule it to a free slot, then the old slot is freed, the new slot is taken, the appointment status is `Booked`, its old cancel/confirm link tokens are revoked, and new tokens are issued. A reschedule message is sent through the configured provider only if the patient has consented and has not opted out; a new reminder is scheduled for the new appointment start time if eligible under BR-8 and BR-9.
- **AC-4.3** Given I try to reschedule to a taken slot, then the action is rejected with a clear error and the original appointment is unchanged.
- **AC-4.4** Given an appointment time has passed, when I mark it `Completed` or `No-show`, then the status updates and is recorded in the audit log.
- **AC-4.5** Given a patient called by phone, when I create an appointment manually, then the same rules as US-1 apply (BR-1, BR-2), except the receptionist may book less than 2 hours ahead (BR-3). The receptionist must tick "patient agreed by phone" to record consent; the system records the staff member and source (`staff`). The receptionist can set the patient's language (`ar` or `en`), defaulting to `ar`.
- **AC-4.6** Given a staff member, when they record a patient's opt-out from WhatsApp messages, then no further WhatsApp messages are sent to that patient.

### US-5: Doctor sets availability
As a doctor, I want to define my working hours and time off, so that patients only see slots when I'm available.

- **AC-5.1** Given I set working hours Sun to Thu 09:00 to 14:00 with 20-minute slots, then patients see matching slots for future dates.
- **AC-5.2** Given I add time off for a date that already has appointments, then the system lists the affected appointments and requires an explicit confirmation. On confirmation, the affected appointments are flagged `Needs rescheduling` for the receptionist; their slots remain blocked until each appointment is rescheduled or cancelled (BR-6).
- **AC-5.3** Given I change working hours, then existing appointments are NOT deleted or moved automatically.

### US-6: Admin manages the clinic
As an admin, I want to manage doctors, staff, and settings.

- **AC-6.1** Admin can create, deactivate, and edit doctors and staff accounts. Staff authenticate with email and password; sessions expire after 30 minutes of inactivity and no later than 12 hours after session start. Deactivated users cannot log in.
- **AC-6.2** Admin can change clinic settings: time zone, default slot length, cancellation window (default 3 hours), reminder lead time (default 24 hours), message templates, and clinic-wide closed days (holidays).
- **AC-6.3** Deactivating a doctor hides them from the public booking page and keeps their historical appointments. Only future appointments with status `Booked` or `Confirmed` are flagged `Needs rescheduling`; `Cancelled`, `Completed`, and `No-show` appointments are never flagged.

---

## 6. Business Rules

| ID | Rule |
|---|---|
| **BR-1** | A doctor can have at most one active appointment (`Booked` or `Confirmed`) per slot. This must hold even when two bookings happen at the same moment. |
| **BR-2** | A slot in the past cannot be booked. |
| **BR-3** | A patient cannot book a slot starting less than 2 hours from now. Receptionists and admins are exempt. |
| **BR-4** | A patient cannot book further than 60 days ahead. |
| **BR-5** | A patient or receptionist can cancel until the appointment start time minus the configured cancellation window (default 3 hours), inclusive. After that, only receptionist/admin can cancel. Doctors can cancel their own appointments at any time. |
| **BR-6** | Slots start at the start of each working-hour range and step by the doctor's slot length; a partial final slot is dropped. Overlapping working-hour ranges are rejected on save. A slot intersecting time off, a clinic-wide closed day, or an active appointment is unavailable. `Needs rescheduling` appointments keep their slots blocked until rescheduled or cancelled. A cancelled appointment frees its slot immediately. |
| **BR-7** | A single phone number cannot hold more than 3 future appointments with status `Booked` or `Confirmed` (spam protection). Rescheduling an appointment does not change this count. |
| **BR-8** | A reminder is attempted at the clinic's configured reminder lead time before the appointment (default 24 hours), only if status is `Booked` or `Confirmed`, the patient has given consent, and the patient has not opted out. If the appointment is created or rescheduled less than the configured lead time ahead, the reminder is skipped. |
| **BR-9** | Message idempotency is keyed by (appointment, message type, appointment start time), and the key is passed to the provider. At-least-once provider handoff is a known limitation: duplicate handoffs may occur. Rescheduling to a new start time may result in a new reminder. |
| **BR-10** | No WhatsApp message is ever sent to a patient without recorded consent or after the patient has opted out. Consent is stored with a timestamp, source (`web` or `staff`), and the identity of the staff member who recorded it when the source is `staff`. Staff can mark a patient as opted out. |
| **BR-11** | If sending a message fails, make 1 initial attempt and up to 3 retries, after 1, 5, and 15 minutes. Permanent errors such as an invalid number skip retries. After all retries fail or a permanent error occurs, mark the message `Failed` and flag the appointment for manual follow-up by the receptionist. |
| **BR-12** | Cancelling or rescheduling an appointment cancels any pending (unsent) reminders for it. |
| **BR-13** | Phone numbers are stored in international format (E.164, e.g. `+9639XXXXXXXX`). Input like `09XXXXXXXX` is normalized using the clinic's default country. |
| **BR-14** | Appointment creation, status changes, reschedules, working-hours and time-off changes, settings changes, and staff changes are written to an append-only audit log (who, what, when, old value, new value). For patient link actions, `who` is `patient-link`. |
| **BR-15** | Status transitions must follow the lifecycle in section 8. Any other transition is rejected. |
| **BR-16** | Times are stored in a single universal reference time and displayed in the clinic time zone. |
| **BR-17** | Message text must not contain diagnosis, reason for visit, or any medical detail. |
| **BR-18** | Patient-facing cancel/confirm links use unguessable tokens. A valid token shows the appointment status until the appointment ends; after that, or for an invalid token, the generic "link not valid" page is shown without appointment information. Rescheduling revokes the appointment's old link tokens and issues new ones. |
| **BR-19** | Clinic-wide closed days (holidays) are managed by an admin and have no bookable slots. |
| **BR-20** | Time, date, and numeric limits are inclusive at the limit unless a rule explicitly says otherwise. |

---

## 7. Permissions Matrix

| Action | Patient | Receptionist | Doctor | Admin |
|---|:-:|:-:|:-:|:-:|
| View free slots | Yes | Yes | Yes | Yes |
| Book appointment | Yes (BR-3, 4, 7) | Yes | No | Yes |
| Cancel own appointment via link | Yes (BR-5) | n/a | n/a | n/a |
| View all appointments | No | Yes | Own only | Yes |
| Cancel any appointment | No | Yes | Own only (at any time) | Yes |
| Reschedule appointment | No | Yes | No | Yes |
| Mark Completed / No-show | No | Yes | Own only | Yes |
| Edit own working hours / time off | No | No | Yes | Yes (any doctor) |
| Manage doctors and staff | No | No | No | Yes |
| Edit clinic settings and templates | No | No | No | Yes |
| Manage clinic-wide closed days | No | No | No | Yes |
| Record consent / mark patient opted out | No | Yes | Yes | Yes |
| View message log, rendered messages, and failures | No | Yes | No | Yes |
| View audit log | No | No | No | Yes |

All permission checks must be enforced on the server, not only hidden in the UI.
Staff authenticate with email and password. Sessions expire after 30 minutes of inactivity and no later than 12 hours after session start; deactivated users cannot log in.

---

## 8. Appointment Status Lifecycle

```
create -> Booked
Booked -> Confirmed (patient confirms)
Booked -> Cancelled
Confirmed -> Booked (reschedule)
Confirmed -> Cancelled
Booked or Confirmed -> Completed or No-show (after appointment start)
```

**Allowed transitions**
- `Booked` -> `Confirmed`, `Cancelled`, `Completed`, `No-show`
- `Confirmed` -> `Booked` (on rescheduling), `Cancelled`, `Completed`, `No-show`
- `Completed`, `Cancelled`, `No-show` are final (no further transitions).

**Additional flags (not statuses):** `Needs rescheduling` (AC-5.2) and `Message delivery failed` (BR-11) are shown to the receptionist. `Needs rescheduling` clears when the appointment is rescheduled or cancelled.

`Completed` and `No-show` can only be set after the appointment start time.

---

## 9. Message Catalog

Messages go through a provider interface only with consent and if the patient has not opted out (BR-10), and contain no medical information (BR-17). Placeholders are in `{braces}`. The booking form has a language field (`ar` or `en`), defaulting to Arabic; staff can set it manually.

| ID | Trigger | Arabic | English |
|---|---|---|---|
| **MSG-1 Booking confirmation** | Appointment created (BR-10 satisfied) | مرحباً {patient_name}، تم حجز موعدك مع د. {doctor_name} يوم {date} الساعة {time} في {clinic_name}. للإلغاء: {cancel_link} | Hello {patient_name}, your appointment with Dr. {doctor_name} is booked for {date} at {time} at {clinic_name}. To cancel: {cancel_link} |
| **MSG-2 Reminder** | Configured reminder lead time before (BR-8) | تذكير: موعدك مع د. {doctor_name} غداً {date} الساعة {time}. لتأكيد الحضور: {confirm_link}. للإلغاء: {cancel_link} | Reminder: your appointment with Dr. {doctor_name} is tomorrow, {date} at {time}. To confirm: {confirm_link}. To cancel: {cancel_link} |
| **MSG-3 Cancellation** | Status becomes `Cancelled` | تم إلغاء موعدك مع د. {doctor_name} يوم {date} الساعة {time}. للحجز من جديد: {booking_link} | Your appointment with Dr. {doctor_name} on {date} at {time} has been cancelled. To book again: {booking_link} |
| **MSG-4 Reschedule** | Receptionist reschedules | تم تغيير موعدك إلى {new_date} الساعة {new_time} مع د. {doctor_name}. للإلغاء: {cancel_link} | Your appointment has been moved to {new_date} at {new_time} with Dr. {doctor_name}. To cancel: {cancel_link} |

Notes:
- "Sent" means handed to the configured provider. With the MVP mock provider, the rendered message (including cancel/confirm links) is written to the message log, shown on the staff message screen, and written to the console. The real WhatsApp Cloud API is a later phase.
- Message text is editable by admin only within the allowed placeholders.

---

## 10. Edge Cases and Error Behavior

| # | Situation | Expected behavior |
|---|---|---|
| EC-1 | Two patients submit the same slot at the same moment | Exactly one succeeds. The other gets the "slot no longer available" error (AC-1.3). |
| EC-2 | Patient enters phone number in a local format | Normalized per BR-13. If it cannot be normalized, show a field error. |
| EC-3 | Patient enters a landline or invalid number | Booking succeeds. An invalid-number permanent error skips retries; the message is marked `Failed` and the appointment is flagged per BR-11. |
| EC-4 | Messaging provider is down | Retry according to BR-11. Booking is never blocked by a messaging failure. |
| EC-5 | Reminder job runs twice or is delayed | No duplicate logical reminders for the same BR-9 key. A delayed reminder is still attempted if the appointment has not started, it remains eligible under BR-8, and it has not already been attempted successfully. |
| EC-6 | Appointment is rescheduled after the reminder was sent | The old pending reminder is cancelled. A new reminder is scheduled for the new start time when eligible under BR-8 and BR-9. If the appointment was `Confirmed`, rescheduling changes its status to `Booked`. |
| EC-7 | Doctor adds time off over booked appointments | AC-5.2: explicit confirmation, appointments flagged, no silent deletion. |
| EC-8 | Daylight saving change or time zone setting change | Existing appointments keep their exact moment in time (BR-16). |
| EC-9 | Patient opens an invalid link, or a valid link after the appointment ends | Generic "link not valid" page. No information about any appointment is revealed. A valid link before the appointment ends shows the current status (BR-18). |
| EC-10 | Same phone books more than 3 future appointments | Only future `Booked` and `Confirmed` appointments count. A reschedule does not change the count; exceeding 3 is rejected with a clear message (BR-7). |
| EC-11 | Doctor is deactivated with future appointments | Only future appointments with status `Booked` or `Confirmed` are flagged `Needs rescheduling`; `Cancelled`, `Completed`, and `No-show` appointments are never flagged. Flagged slots stay blocked until the appointment is rescheduled or cancelled, when the flag clears (BR-6). |
| EC-12 | Patient replies to the WhatsApp message with text | Out of scope for MVP. Reply is ignored. |
| EC-13 | Slot length is changed while future appointments exist | Existing appointments are kept as they are. New length applies only to newly generated slots. |
| EC-14 | A request exceeds a booking, cancel/confirm link, or staff login rate limit | Use fixed windows: the booking form allows 10 requests per hour per IP and 3 attempts per hour per phone number; cancel/confirm links allow 30 requests per hour per IP; staff login allows 5 failed attempts per 15 minutes per account. If a phone number cannot be normalized, the request counts against the IP limit only. Exceeding any limit returns HTTP 429 with a friendly message. |
| EC-15 | A clinic-wide closed day is configured | No slots are available for booking on that day (BR-19). |
| EC-16 | Overlapping working-hour ranges are submitted | The ranges are rejected on save (BR-6). |
| EC-17 | A message is handed to the MVP mock provider | The rendered message, including cancel/confirm links, is written to the message log and shown on the staff message screen. |
| EC-18 | An appointment is rescheduled after patient links have been issued | Old cancel/confirm tokens are revoked and new tokens are issued for the rescheduled appointment (BR-18). |
| EC-19 | The provider accepts a message but its acknowledgement is lost | A retry may hand the message to the provider again with the same idempotency key. Duplicate handoff is possible under the at-least-once delivery limitation (BR-9). |

---

## 11. Non-Functional Requirements

- **Privacy:** health-related context. Phone numbers must not appear in application logs (mask them). No medical details in messages. Secrets never committed to the repo.
- **Security:** all permission checks on the server. Use fixed-window rate limits: 10 booking-form requests per hour per IP and 3 booking attempts per hour per phone number; 30 cancel/confirm link requests per hour per IP; and 5 failed staff login attempts per 15 minutes per account. If a phone number cannot be normalized, count the request against the IP limit only. Exceeding a limit returns HTTP 429 with a friendly message. Patient links use random tokens (BR-18).
- **Reliability:** booking must work even if messaging is unavailable.
- **Performance:** the slot list loads in under 1 second at p95 with 10 doctors and 5,000 appointments.
- **Usability:** public booking page is mobile-first and fully supports right-to-left (Arabic) and left-to-right (English).
- **Testability:** the messaging channel must be replaceable by a fake in tests, so that tests never send real messages.
- **Auditability:** Audit logging follows BR-14.

---

## 12. Future work / still open

- **OQ-6:** Does the receptionist need to see a patient history (previous appointments for the same phone)?
- **OQ-7:** How long are audit logs and message logs kept?

---

## 13. Assumptions

- One clinic in the `Asia/Damascus` time zone with Syria (`SY`) as the default country.
- Fewer than 10 doctors and a few hundred appointments per week.
- Patients have WhatsApp on the phone number they enter.
- Staff use desktop browsers; patients mostly use mobile browsers.

---

## 14. Traceability (fill in during tasks.md)

Every BR, AC, and EC must be referenced by at least one task and at least one test. After writing `tasks.md`, run a consistency check: list any rule without a task and any task without a rule.

---

## 15. Future work

- DST edge cases
- Caching
- Performance machine profile
- Secret rotation
- Data deletion policy
- Log retention
- Template validation details
- Numeral formats
- Webhook handling

---

## 16. Decisions

- **2026-12-18 — Decision 1:** Reminder idempotency key is (appointment, message type, appointment start time). Rescheduling to a new start time may result in a new reminder.
- **2026-12-18 — Decision 2:** Cancellation is allowed through the configured cancellation window (default 3 hours), inclusive.
- **2026-12-18 — Decision 3:** Doctors may cancel their own appointments at any time.
- **2026-12-18 — Decision 4:** The booking confirmation page always shows the cancel link; consent controls WhatsApp messages only.
- **2026-12-18 — Decision 5:** Reminder lead time is a clinic setting, defaulting to 24 hours.
- **2026-12-18 — Decision 6:** A valid link token shows appointment status until the appointment ends; afterward, the generic "link not valid" page is shown.
- **2026-12-18 — Decision 7:** The reminder success metric is that 100% of eligible reminders are attempted and failures are flagged.
- **2026-12-18 — Decision 8:** Message delivery uses one initial attempt and up to 3 retries after 1, 5, and 15 minutes. Permanent errors such as invalid numbers skip retries.
- **2026-12-18 — Decision 9:** Rescheduling a `Confirmed` appointment resets it to `Booked` and schedules a new reminder for the new start time if eligible.
- **2026-12-18 — Decision 10:** BR-7 counts only future `Booked` and `Confirmed` appointments; rescheduling does not change the count.
- **2026-12-18 — Decision 11:** For staff bookings, the receptionist ticks "patient agreed by phone"; consent records who recorded it and its source (`web` or `staff`).
- **2026-12-18 — Decision 12:** Staff can mark a patient as opted out; no WhatsApp messages are sent after opt-out.
- **2026-12-18 — Decision 13:** Staff authenticate with email and password, sessions expire, and deactivated users cannot log in.
- **2026-12-18 — Decision 14:** `Needs rescheduling` clears when an appointment is rescheduled or cancelled; its slot stays blocked until then.
- **2026-12-18 — Decision 15:** The append-only audit log covers appointment creation, status changes, reschedules, working-hours and time-off changes, settings changes, and staff changes. For patient link actions, `who` is `patient-link`.
- **2026-12-18 — Decision 16:** The booking form has a language field (`ar`/`en`); staff can set it manually and the default is `ar`.
- **2026-12-18 — Decision 17:** Clinic-wide closed days (holidays) are managed by an admin.
- **2026-12-18 — Decision 18:** All boundaries, including 60 days and 2 hours, are inclusive at the limit.
- **2026-12-18 — OQ-1 resolution:** Messages go through a provider interface. "Sent" means handed to the configured provider. The MVP mock provider writes rendered messages to the message log and console and shows them on the staff message screen; the real WhatsApp Cloud API is a later phase.
- **2026-12-18 — OQ-3 resolution:** Patients can cancel only; they cannot reschedule.
- **2026-12-18 — OQ-8 resolution:** The UI is bilingual (Arabic and English) from day one.
- **2026-12-18 — Decision 19:** Messages use a provider interface; the MVP mock provider writes rendered messages to the message log and console, and shows them on the staff message screen. The real WhatsApp Cloud API is a later phase. "Sent" means handed to the configured provider.
- **2026-12-18 — Decision 20:** Rate limits are 10 booking-form requests per hour per IP and 3 attempts per hour per phone number, 30 cancel/confirm link requests per hour per IP, and 5 failed staff login attempts per 15 minutes per account. Exceeding a limit returns HTTP 429 with a friendly message.
- **2026-12-18 — Decision 21:** Deactivating a doctor flags only future `Booked` or `Confirmed` appointments `Needs rescheduling`; `Cancelled`, `Completed`, and `No-show` appointments are never flagged.
- **2026-12-18 — Decision 22:** The slot list loads in under 1 second at p95 with 10 doctors and 5,000 appointments; the machine profile is deferred to Future work.
- **2026-12-18 — Decision 23:** Staff sessions expire after 30 minutes of inactivity, with a maximum duration of 12 hours.
- **2026-12-18 — Decision 24:** The manual booking usability check times from opening the booking page until the confirmation page appears; at least 4 of 5 test users must finish in under 2 minutes.
- **2026-12-18 — Decision 25:** The cancellation window is a clinic setting, defaulting to 3 hours; BR-5 and AC-2.1/AC-2.2 refer to that setting.
- **2026-12-18 — Decision 26:** Slots start at each working-range start and step by the doctor's slot length; partial final slots are dropped, overlapping working-hour ranges are rejected on save, and slots intersecting time off, a closed day, or an active appointment are unavailable.
- **2026-12-18 — Decision 27 (OQ-4 resolution):** The clinic time zone is `Asia/Damascus`; the default country is Syria (`SY`). DST handling remains deferred.
- **2026-12-18 — Decision 28 (OQ-2 resolution):** Each doctor has one slot length.
- **2026-12-18 — Decision 29 (OQ-5 resolution):** Breaks are represented by multiple working-hour ranges in one day.
- **2026-12-18 — Decision 30:** With the mock provider, rendered messages including cancel/confirm links are written to the message log and shown on the staff message screen.
- **2026-12-18 — Decision 31:** Rescheduling revokes the appointment's old link tokens and issues new ones.
- **2026-12-18 — Decision 32:** Provider delivery is at-least-once, and the BR-9 idempotency key is passed to the provider. Duplicate handoff is a known limitation.
- **2026-12-18 — Decision 33:** Rate limits use fixed windows. Phone numbers that cannot be normalized count against the IP limit only.
- **2026-12-18 — Decision 34:** The performance machine profile is deferred to Future work.
