import {
  AppointmentStatus,
  MessageType,
  StaffRole,
  type AppointmentStatus as AppointmentStatusType,
  type StaffRole as StaffRoleType,
} from "../../../generated/prisma/client";
import { isEligibleForWhatsApp } from "../../consent/consent-service";
import { formatMessageDate } from "../../messaging/message-catalog";
import type {
  StaffActionRepository,
  StaffActionUser,
  StaffAppointmentRecord,
  StaffActionSettings,
} from "./staff-action-types";

export class StaffActionPermissionError extends Error {
  constructor() {
    super("You do not have permission to perform this action.");
    this.name = "StaffActionPermissionError";
  }
}

export class StaffAppointmentNotFoundError extends Error {
  constructor() {
    super("Appointment was not found.");
    this.name = "StaffAppointmentNotFoundError";
  }
}

export class StaffStatusTransitionError extends Error {
  constructor(message = "This status transition is not allowed.") {
    super(message);
    this.name = "StaffStatusTransitionError";
  }
}

export type StaffActionResult =
  | { kind: "cancelled"; status: AppointmentStatusType }
  | { kind: "changed"; status: AppointmentStatusType };

function assertActiveStaff(staff: StaffActionUser) {
  if (!staff.active) {
    throw new StaffActionPermissionError();
  }
}

function canCancelAppointment(
  staff: StaffActionUser,
  appointment: StaffAppointmentRecord,
  now: Date,
  settings: StaffActionSettings,
) {
  if (staff.role === StaffRole.Admin || staff.role === StaffRole.Receptionist) {
    return true;
  }
  if (
    staff.role === StaffRole.Doctor &&
    staff.doctorId !== null &&
    staff.doctorId === appointment.doctorId
  ) {
    return true;
  }
  return false;
}

function isActive(status: AppointmentStatusType) {
  return (
    status === AppointmentStatus.Booked ||
    status === AppointmentStatus.Confirmed
  );
}

function createBookingLink(publicAppUrl: string | undefined) {
  if (!publicAppUrl) {
    throw new Error("PUBLIC_APP_URL must be configured.");
  }
  const url = new URL(publicAppUrl);
  if (
    (url.protocol !== "https:" && url.protocol !== "http:") ||
    url.username ||
    url.password
  ) {
    throw new Error("PUBLIC_APP_URL must be a valid HTTP(S) URL.");
  }
  return url.toString();
}

export function createStaffActionService(
  repository: StaffActionRepository,
  publicAppUrl: string | undefined,
  clock: () => Date = () => new Date(),
) {
  async function cancel(
    appointmentId: string,
    staff: StaffActionUser,
  ): Promise<StaffActionResult> {
    assertActiveStaff(staff);
    if (!appointmentId.trim()) {
      throw new TypeError("An appointment ID is required.");
    }

    return repository.transaction(async (transaction) => {
      const appointment = await transaction.getAppointment(appointmentId);
      if (!appointment) {
        throw new StaffAppointmentNotFoundError();
      }
      if (!isActive(appointment.status)) {
        throw new StaffStatusTransitionError(
          "Only Booked or Confirmed appointments can be cancelled.",
        );
      }

      const now = clock();
      if (Number.isNaN(now.getTime())) {
        throw new RangeError("Current time must be a valid instant.");
      }
      const settings = await transaction.getSettings();
      if (!canCancelAppointment(staff, appointment, now, settings)) {
        throw new StaffActionPermissionError();
      }

      const updated = await transaction.updateStatus(
        appointment.id,
        appointment.status,
        AppointmentStatus.Cancelled,
        false,
      );
      if (!updated) {
        throw new StaffStatusTransitionError(
          "The appointment changed before cancellation.",
        );
      }

      await transaction.cancelPendingReminders(appointment.id);
      await transaction.recordStatusChanged(staff, {
        appointmentId: appointment.id,
        previousStatus: appointment.status,
        status: AppointmentStatus.Cancelled,
        previousNeedsRescheduling: appointment.needsRescheduling,
        needsRescheduling: false,
      });

      const consent = await transaction.getMessagingConsent(
        appointment.patientId,
      );
      if (consent && isEligibleForWhatsApp(consent)) {
        const date = formatMessageDate(
          appointment.startsAt,
          settings.timeZone,
          appointment.patientLanguage,
        );
        await transaction.enqueueCancellationMessage({
          appointmentId: appointment.id,
          patientId: appointment.patientId,
          messageType: MessageType.Cancellation,
          appointmentStartAt: appointment.startsAt,
          language: appointment.patientLanguage,
          variables: {
            patient_name: appointment.patientName,
            doctor_name: appointment.doctorName,
            date: date.date,
            time: date.time,
            clinic_name: settings.clinicName,
            booking_link: createBookingLink(publicAppUrl),
          },
        });
      }

      return { kind: "cancelled", status: AppointmentStatus.Cancelled };
    });
  }

  async function changeStatus(
    appointmentId: string,
    status: AppointmentStatusType,
    staff: StaffActionUser,
  ): Promise<StaffActionResult> {
    assertActiveStaff(staff);
    if (!appointmentId.trim()) {
      throw new TypeError("An appointment ID is required.");
    }
    if (
      status !== AppointmentStatus.Completed &&
      status !== AppointmentStatus.NoShow
    ) {
      throw new StaffStatusTransitionError(
        "Staff may only set appointments to Completed or No-show.",
      );
    }

    return repository.transaction(async (transaction) => {
      const appointment = await transaction.getAppointment(appointmentId);
      if (!appointment) {
        throw new StaffAppointmentNotFoundError();
      }
      if (
        staff.role === StaffRole.Doctor &&
        (staff.doctorId === null || staff.doctorId !== appointment.doctorId)
      ) {
        throw new StaffActionPermissionError();
      }
      if (
        staff.role !== StaffRole.Receptionist &&
        staff.role !== StaffRole.Admin &&
        staff.role !== StaffRole.Doctor
      ) {
        throw new StaffActionPermissionError();
      }
      if (
        appointment.status !== AppointmentStatus.Booked &&
        appointment.status !== AppointmentStatus.Confirmed
      ) {
        throw new StaffStatusTransitionError();
      }

      const now = clock();
      if (Number.isNaN(now.getTime())) {
        throw new RangeError("Current time must be a valid instant.");
      }
      if (now.getTime() < appointment.startsAt.getTime()) {
        throw new StaffStatusTransitionError(
          "Completed or No-show can only be set after appointment start.",
        );
      }

      const updated = await transaction.updateStatus(
        appointment.id,
        appointment.status,
        status,
        appointment.needsRescheduling,
      );
      if (!updated) {
        throw new StaffStatusTransitionError(
          "The appointment changed before the status update.",
        );
      }
      await transaction.recordStatusChanged(staff, {
        appointmentId: appointment.id,
        previousStatus: appointment.status,
        status,
        previousNeedsRescheduling: appointment.needsRescheduling,
        needsRescheduling: appointment.needsRescheduling,
      });
      return { kind: "changed", status };
    });
  }

  return { cancel, changeStatus };
}
