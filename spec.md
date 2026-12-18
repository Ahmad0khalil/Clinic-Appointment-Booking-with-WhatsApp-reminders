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
- G3: Reduce no-shows by sending WhatsApp confirmations and reminders automatically.
- G4: Give the receptionist one screen to see and manage the day's schedule.

**Success metrics (for evaluating the MVP)**
- A patient can complete a booking in under 2 minutes.
- Zero double-booked slots.
- Reminder is sent for 100% of eligible appointments (see BR-8).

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
- **Slot length**: duration of a slot, set per doctor (default 20 minutes).
- **Working hours**: weekly recurring availability of a doctor (e.g., Sun to Thu, 09:00 to 14:00).
- **Time off**: a date or time range when a doctor is unavailable (overrides working hours).
- **Clinic time zone**: the single time zone of the clinic. All times shown to users are in this zone.
- **Reminder**: a WhatsApp message sent before the appointment.
- **Opt-in**: the patient's explicit consent to receive WhatsApp messages.

---

## 5. User Stories and Acceptance Criteria

### US-1: Patient books an appointment
As a patient, I want to pick a doctor, a date, and a free slot, so that I can reserve a visit without calling.

- **AC-1.1** Given a doctor with working hours on Sunday 09:00 to 12:00 and 20-minute slots, when I open that doctor's availability for that Sunday, then I see 9 slots, and already-booked slots are not shown as available.
- **AC-1.2** Given a free slot, when I submit my full name, a valid phone number, and the consent checkbox, then an appointment is created with status `Booked` and I see a confirmation page with the details.
- **AC-1.3** Given a slot that was just booked by someone else, when I submit the form, then I see an error "This slot is no longer available" and I am returned to the slot list with fresh availability. No appointment is created.
- **AC-1.4** Given I do not tick the consent checkbox, when I submit, then I can still book, but no WhatsApp messages are sent to me (see BR-10).
- **AC-1.5** Given an invalid phone number, when I submit, then I see a field-level error and nothing is created.

### US-2: Patient cancels an appointment
As a patient, I want to cancel using a link from my confirmation message, so that the slot is freed for others.

- **AC-2.1** Given a `Booked` or `Confirmed` appointment more than 3 hours away, when I open my cancel link and confirm, then status becomes `Cancelled`, the slot becomes free, and I receive a cancellation message.
- **AC-2.2** Given an appointment less than 3 hours away, when I open my cancel link, then I see "Please call the clinic to cancel" and nothing changes.
- **AC-2.3** Given an already cancelled appointment, when I open the link, then I see its current status and no action is possible.

### US-3: Patient confirms attendance
As a patient, I want to confirm I'm coming, so that the clinic knows.

- **AC-3.1** Given a `Booked` appointment, when I open the confirm link from the reminder, then status becomes `Confirmed`.

### US-4: Receptionist manages the schedule
As a receptionist, I want to see, create, reschedule, and cancel appointments, so that I can handle walk-ins and phone requests.

- **AC-4.1** Given I am logged in, when I open the daily view, then I see all appointments of the selected day grouped by doctor, ordered by time, with status.
- **AC-4.2** Given a `Booked` appointment, when I reschedule it to a free slot, then the old slot is freed, the new slot is taken, and the patient receives a reschedule message.
- **AC-4.3** Given I try to reschedule to a taken slot, then the action is rejected with a clear error and the original appointment is unchanged.
- **AC-4.4** Given an appointment time has passed, when I mark it `Completed` or `No-show`, then the status updates and is recorded in the audit log.
- **AC-4.5** Given a patient called by phone, when I create an appointment manually, then the same rules as US-1 apply (BR-1, BR-2), except the receptionist may book less than 2 hours ahead (BR-3).

### US-5: Doctor sets availability
As a doctor, I want to define my working hours and time off, so that patients only see slots when I'm available.

- **AC-5.1** Given I set working hours Sun to Thu 09:00 to 14:00 with 20-minute slots, then patients see matching slots for future dates.
- **AC-5.2** Given I add time off for a date that already has appointments, then the system lists the affected appointments and requires an explicit confirmation. On confirmation, the affected appointments are flagged `Needs rescheduling` for the receptionist (see BR-12).
- **AC-5.3** Given I change working hours, then existing appointments are NOT deleted or moved automatically.

### US-6: Admin manages the clinic
As an admin, I want to manage doctors, staff, and settings.

- **AC-6.1** Admin can create, deactivate, and edit doctors and staff accounts.
- **AC-6.2** Admin can change clinic settings: time zone, default slot length, cancellation window, reminder lead time, and message templates.
- **AC-6.3** Deactivating a doctor hides them from the public booking page but keeps their historical appointments.

---

## 6. Business Rules

| ID | Rule |
|---|---|
| **BR-1** | A doctor can have at most one active appointment (`Booked` or `Confirmed`) per slot. This must hold even when two bookings happen at the same moment. |
| **BR-2** | A slot in the past cannot be booked. |
| **BR-3** | A patient cannot book a slot starting less than 2 hours from now. Receptionists and admins are exempt. |
| **BR-4** | A patient cannot book further than 60 days ahead. |
| **BR-5** | A patient or receptionist can cancel until 3 hours before the appointment. After that, only receptionist/admin can cancel. |
| **BR-6** | Slots are generated from working hours minus time off minus active appointments. A cancelled appointment frees its slot immediately. |
| **BR-7** | A single phone number cannot hold more than 3 active future appointments (spam protection). |
| **BR-8** | A reminder is sent 24 hours before the appointment, only if status is `Booked` or `Confirmed` and the patient has given consent. If the appointment is created less than 24 hours ahead, the reminder is skipped. |
| **BR-9** | Each message type is sent at most once per appointment (reminders must be idempotent). Rescheduling resets the reminder. |
| **BR-10** | No WhatsApp message is ever sent to a patient without recorded consent. Consent is stored with a timestamp. |
| **BR-11** | If sending a message fails, retry up to 3 times with increasing delay. After the third failure, mark the message `Failed` and flag the appointment for manual follow-up by the receptionist. |
| **BR-12** | Cancelling or rescheduling an appointment cancels any pending (unsent) reminders for it. |
| **BR-13** | Phone numbers are stored in international format (E.164, e.g. `+9665XXXXXXXX`). Input like `05XXXXXXXX` is normalized using the clinic's default country. |
| **BR-14** | Every status change and every reschedule is written to an audit log (who, what, when, old value, new value). |
| **BR-15** | Status transitions must follow the lifecycle in section 8. Any other transition is rejected. |
| **BR-16** | Times are stored in a single universal reference time and displayed in the clinic time zone. |
| **BR-17** | Message text must not contain diagnosis, reason for visit, or any medical detail. |
| **BR-18** | Patient-facing cancel/confirm links use unguessable tokens and expire when the appointment ends. |

---

## 7. Permissions Matrix

| Action | Patient | Receptionist | Doctor | Admin |
|---|:-:|:-:|:-:|:-:|
| View free slots | Yes | Yes | Yes | Yes |
| Book appointment | Yes (BR-3, 4, 7) | Yes | No | Yes |
| Cancel own appointment via link | Yes (BR-5) | n/a | n/a | n/a |
| View all appointments | No | Yes | Own only | Yes |
| Cancel any appointment | No | Yes | Own only | Yes |
| Reschedule appointment | No | Yes | No | Yes |
| Mark Completed / No-show | No | Yes | Own only | Yes |
| Edit own working hours / time off | No | No | Yes | Yes (any doctor) |
| Manage doctors and staff | No | No | No | Yes |
| Edit clinic settings and templates | No | No | No | Yes |
| View message log and failures | No | Yes | No | Yes |
| View audit log | No | No | No | Yes |

All permission checks must be enforced on the server, not only hidden in the UI.

---

## 8. Appointment Status Lifecycle

```
                  +-----------+
   (create) ----> |  Booked   | ----------------+
                  +-----------+                 |
                    |       |                   |
         patient    |       | cancel            |
         confirms   v       v                   |
              +-----------+ +-----------+       |
              | Confirmed | | Cancelled |       |
              +-----------+ +-----------+       |
                |      |          ^              |
                |      +----------+              |
                |   cancel                       |
                v                                v
        +-----------+                     +-----------+
        | Completed |                     |  No-show  |
        +-----------+                     +-----------+
```

**Allowed transitions**
- `Booked` -> `Confirmed`, `Cancelled`, `Completed`, `No-show`
- `Confirmed` -> `Cancelled`, `Completed`, `No-show`
- `Completed`, `Cancelled`, `No-show` are final (no further transitions).

**Additional flag (not a status):** `Needs rescheduling` (BR-12 / AC-5.2) and `Message delivery failed` (BR-11) are flags shown to the receptionist.

`Completed` and `No-show` can only be set after the appointment start time.

---

## 9. Message Catalog

All messages are sent via WhatsApp, only with consent (BR-10), and contain no medical information (BR-17). Placeholders are in `{braces}`. Default language is Arabic; the patient may choose English at booking.

| ID | Trigger | Arabic | English |
|---|---|---|---|
| **MSG-1 Booking confirmation** | Appointment created (BR-10 satisfied) | مرحباً {patient_name}، تم حجز موعدك مع د. {doctor_name} يوم {date} الساعة {time} في {clinic_name}. للإلغاء: {cancel_link} | Hello {patient_name}, your appointment with Dr. {doctor_name} is booked for {date} at {time} at {clinic_name}. To cancel: {cancel_link} |
| **MSG-2 Reminder** | 24h before (BR-8) | تذكير: موعدك مع د. {doctor_name} غداً {date} الساعة {time}. لتأكيد الحضور: {confirm_link}. للإلغاء: {cancel_link} | Reminder: your appointment with Dr. {doctor_name} is tomorrow, {date} at {time}. To confirm: {confirm_link}. To cancel: {cancel_link} |
| **MSG-3 Cancellation** | Status becomes `Cancelled` | تم إلغاء موعدك مع د. {doctor_name} يوم {date} الساعة {time}. للحجز من جديد: {booking_link} | Your appointment with Dr. {doctor_name} on {date} at {time} has been cancelled. To book again: {booking_link} |
| **MSG-4 Reschedule** | Receptionist reschedules | تم تغيير موعدك إلى {new_date} الساعة {new_time} مع د. {doctor_name}. للإلغاء: {cancel_link} | Your appointment has been moved to {new_date} at {new_time} with Dr. {doctor_name}. To cancel: {cancel_link} |

Notes:
- The official WhatsApp Business Platform requires pre-approved templates for messages the clinic starts. Template wording above must be kept compatible with that (see Open Question OQ-1).
- Message text is editable by admin only within the allowed placeholders.

---

## 10. Edge Cases and Error Behavior

| # | Situation | Expected behavior |
|---|---|---|
| EC-1 | Two patients submit the same slot at the same moment | Exactly one succeeds. The other gets the "slot no longer available" error (AC-1.3). |
| EC-2 | Patient enters phone number in a local format | Normalized per BR-13. If it cannot be normalized, show a field error. |
| EC-3 | Patient enters a landline or non-WhatsApp number | Booking succeeds. Message fails after retries, flagged per BR-11. |
| EC-4 | Messaging provider is down | Retries per BR-11. Booking is never blocked by a messaging failure. |
| EC-5 | Reminder job runs twice or is delayed | No duplicate messages (BR-9). Delayed job still sends if the appointment has not started yet. |
| EC-6 | Appointment is rescheduled after the reminder was sent | Reminder resets and is sent again for the new time (BR-9), if still 24h or more ahead. |
| EC-7 | Doctor adds time off over booked appointments | AC-5.2: explicit confirmation, appointments flagged, no silent deletion. |
| EC-8 | Daylight saving change or time zone setting change | Existing appointments keep their exact moment in time (BR-16). |
| EC-9 | Patient opens an expired or invalid link | Generic "link not valid" page. No information about any appointment is revealed. |
| EC-10 | Same phone books more than 3 future appointments | Rejected with a clear message (BR-7). |
| EC-11 | Doctor is deactivated with future appointments | Future appointments are flagged `Needs rescheduling`. |
| EC-12 | Patient replies to the WhatsApp message with text | Out of scope for MVP. Reply is ignored. |
| EC-13 | Slot length is changed while future appointments exist | Existing appointments are kept as they are. New length applies only to newly generated slots. |
| EC-14 | Bot or script spams the booking form | Request rate is limited per IP and per phone number. |

---

## 11. Non-Functional Requirements

- **Privacy:** health-related context. Phone numbers must not appear in application logs (mask them). No medical details in messages. Secrets never committed to the repo.
- **Security:** all permission checks on the server. Public endpoints are rate limited. Patient links use random tokens (BR-18).
- **Reliability:** booking must work even if messaging is unavailable.
- **Performance:** slot list for a doctor and date loads in under 1 second.
- **Usability:** public booking page is mobile-first and fully supports right-to-left (Arabic) and left-to-right (English).
- **Testability:** the messaging channel must be replaceable by a fake in tests, so that tests never send real messages.
- **Auditability:** BR-14 applies to all staff actions.

---

## 12. Open Questions (resolve in the clarify step BEFORE writing plan.md)

- **OQ-1:** Will the MVP use the official WhatsApp Business Platform, or a mock provider only? (Affects template approval and consent wording.)
- **OQ-2:** Is a doctor allowed to have different slot lengths for different days or visit types?
- **OQ-3:** Should the patient be able to reschedule by themselves, or only cancel and rebook?
- **OQ-4:** What is the clinic's default country code and time zone?
- **OQ-5:** Should the clinic have a lunch break or other breaks inside a working day? (Currently handled only through multiple working-hour ranges per day, if allowed.)
- **OQ-6:** Does the receptionist need to see a patient history (previous appointments for the same phone)?
- **OQ-7:** How long are audit logs and message logs kept?
- **OQ-8:** Is the UI Arabic-only, or bilingual from day one?

---

## 13. Assumptions

- One clinic, one time zone, one default country.
- Fewer than 10 doctors and a few hundred appointments per week.
- Patients have WhatsApp on the phone number they enter.
- Staff use desktop browsers; patients mostly use mobile browsers.

---

## 14. Traceability (fill in during tasks.md)

Every BR, AC, and EC must be referenced by at least one task and at least one test. After writing `tasks.md`, run a consistency check: list any rule without a task and any task without a rule.
