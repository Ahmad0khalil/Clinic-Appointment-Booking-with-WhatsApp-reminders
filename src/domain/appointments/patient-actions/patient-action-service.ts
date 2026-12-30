import {
  AppointmentStatus,
  Language,
  LinkAction,
  MessageType,
  type AppointmentStatus as AppointmentStatusType,
  type LinkAction as LinkActionType,
} from "../../../generated/prisma/client";
import {
  hashAppointmentLinkToken,
  type AppointmentLinkService,
} from "../../appointment-links/appointment-link-service";
import {
  PatientNotFoundError,
  isEligibleForWhatsApp,
} from "../../consent/consent-service";
import { formatMessageDate } from "../../messaging/message-catalog";
import type {
  PatientActionRepository,
  PatientActionSettings,
} from "./patient-action-types";

export interface PatientLinkStatus {
  action: LinkActionType;
  status: AppointmentStatusType;
  startsAt: Date;
  endsAt: Date;
  timeZone: string;
  actionAllowed: boolean;
  message?: string;
}

export type PatientActionResult =
  | { kind: "invalid" }
  | { kind: "late-cancellation"; status: AppointmentStatusType }
  | { kind: "unavailable"; status: AppointmentStatusType }
  | { kind: "changed"; status: AppointmentStatusType };

function isActiveAppointment(status: AppointmentStatusType) {
  return (
    status === AppointmentStatus.Booked ||
    status === AppointmentStatus.Confirmed
  );
}

function cancellationIsAllowed(
  startsAt: Date,
  now: Date,
  settings: PatientActionSettings,
) {
  return (
    now.getTime() <=
    startsAt.getTime() - settings.cancellationWindowMinutes * 60_000
  );
}

function isValidClockDate(now: Date) {
  if (Number.isNaN(now.getTime())) {
    throw new RangeError("Current time must be a valid instant.");
  }
}

function getLinkStatus(
  action: LinkActionType,
  status: AppointmentStatusType,
  startsAt: Date,
  endsAt: Date,
  now: Date,
  settings: PatientActionSettings,
): PatientLinkStatus {
  const actionAllowed =
    action === LinkAction.Cancel
      ? isActiveAppointment(status) &&
        cancellationIsAllowed(startsAt, now, settings)
      : action === LinkAction.Confirm && status === AppointmentStatus.Booked;

  return {
    action,
    status,
    startsAt,
    endsAt,
    timeZone: settings.timeZone,
    actionAllowed,
    ...(action === LinkAction.Cancel &&
    isActiveAppointment(status) &&
    !cancellationIsAllowed(startsAt, now, settings)
      ? { message: "Please call the clinic to cancel." }
      : {}),
  };
}

function createBookingLink(
  publicAppUrl: string | undefined,
  language: Language,
) {
  if (!publicAppUrl) {
    throw new Error("PUBLIC_APP_URL must be configured to enqueue messages.");
  }

  let url: URL;
  try {
    url = new URL(publicAppUrl);
  } catch {
    throw new Error("PUBLIC_APP_URL must be a valid HTTP(S) URL.");
  }
  if (
    (url.protocol !== "https:" && url.protocol !== "http:") ||
    url.username ||
    url.password
  ) {
    throw new Error("PUBLIC_APP_URL must be a valid HTTP(S) URL.");
  }
  return new URL(
    `/${language === Language.English ? "en" : "ar"}/booking`,
    url,
  ).toString();
}

export function createPatientActionService(
  repository: PatientActionRepository,
  appointmentLinkService: AppointmentLinkService,
  publicAppUrl: string | undefined,
  clock: () => Date = () => new Date(),
) {
  return {
    async getLinkStatus(
      token: string | undefined,
    ): Promise<PatientLinkStatus | null> {
      return repository.transaction(async (transaction) => {
        const link = await appointmentLinkService.resolveToken(
          token,
          transaction.linkRepository,
        );
        if (!link) {
          return null;
        }

        const settings = await transaction.getSettings();
        const now = clock();
        isValidClockDate(now);
        return getLinkStatus(
          link.action,
          link.status,
          link.startsAt,
          link.endsAt,
          now,
          settings,
        );
      });
    },

    async performLinkAction(
      token: string | undefined,
    ): Promise<PatientActionResult> {
      const initialLink = await appointmentLinkService.resolveToken(token);
      if (!token || !initialLink) {
        return { kind: "invalid" };
      }

      return repository.transaction(async (transaction) => {
        const link = await appointmentLinkService.resolveToken(
          token,
          transaction.linkRepository,
        );
        if (
          !link ||
          link.appointmentId !== initialLink.appointmentId ||
          link.action !== initialLink.action
        ) {
          return { kind: "invalid" };
        }

        const appointment = await transaction.getAppointment(
          link.appointmentId,
        );
        if (!appointment) {
          return { kind: "invalid" };
        }

        const now = clock();
        isValidClockDate(now);
        if (now.getTime() > appointment.endsAt.getTime()) {
          return { kind: "invalid" };
        }

        if (link.action === LinkAction.Cancel) {
          if (!isActiveAppointment(appointment.status)) {
            return { kind: "unavailable", status: appointment.status };
          }

          const settings = await transaction.getSettings();
          if (!cancellationIsAllowed(appointment.startsAt, now, settings)) {
            return {
              kind: "late-cancellation",
              status: appointment.status,
            };
          }
          const locked = await transaction.lockAppointment(
            appointment.id,
            appointment.status,
          );
          if (!locked) {
            const currentLink = await appointmentLinkService.resolveToken(
              token,
              transaction.linkRepository,
            );
            return currentLink
              ? { kind: "unavailable", status: currentLink.status }
              : { kind: "invalid" };
          }
          const currentLink = await appointmentLinkService.resolveToken(
            token,
            transaction.linkRepository,
          );
          if (!currentLink) {
            return { kind: "invalid" };
          }
          const currentAppointment = await transaction.getAppointment(
            currentLink.appointmentId,
          );
          if (!currentAppointment) {
            return { kind: "invalid" };
          }
          const lockedAt = clock();
          isValidClockDate(lockedAt);
          if (lockedAt.getTime() > currentAppointment.endsAt.getTime()) {
            return { kind: "invalid" };
          }
          if (
            !isActiveAppointment(currentAppointment.status) ||
            !cancellationIsAllowed(
              currentAppointment.startsAt,
              lockedAt,
              settings,
            )
          ) {
            return !isActiveAppointment(currentAppointment.status)
              ? {
                  kind: "unavailable",
                  status: currentAppointment.status,
                }
              : {
                  kind: "late-cancellation",
                  status: currentAppointment.status,
                };
          }

          const updated = await transaction.updateStatus(
            currentAppointment.id,
            currentAppointment.status,
            AppointmentStatus.Cancelled,
            false,
            hashAppointmentLinkToken(token),
            currentLink.action,
          );
          if (!updated) {
            return {
              kind: "unavailable",
              status: currentAppointment.status,
            };
          }

          await transaction.cancelPendingReminders(currentAppointment.id);
          await transaction.recordStatusChanged({
            appointmentId: currentAppointment.id,
            previousStatus: currentAppointment.status,
            status: AppointmentStatus.Cancelled,
            previousNeedsRescheduling:
              currentAppointment.needsRescheduling,
            needsRescheduling: false,
          });
          const consent = await transaction.getMessagingConsent(
            currentAppointment.patientId,
          );
          if (!consent) {
            throw new PatientNotFoundError();
          }
          if (isEligibleForWhatsApp(consent)) {
            const messageDate = formatMessageDate(
              currentAppointment.startsAt,
              settings.timeZone,
              currentAppointment.patientLanguage,
            );
            await transaction.enqueueCancellationMessage({
              appointmentId: currentAppointment.id,
              patientId: currentAppointment.patientId,
              messageType: MessageType.Cancellation,
              appointmentStartAt: currentAppointment.startsAt,
              language: currentAppointment.patientLanguage,
              variables: {
                patient_name: currentAppointment.patientName,
                doctor_name: currentAppointment.doctorName,
                date: messageDate.date,
                time: messageDate.time,
                clinic_name: settings.clinicName,
                booking_link: createBookingLink(
                  publicAppUrl,
                  currentAppointment.patientLanguage,
                ),
              },
            });
          }
          return { kind: "changed", status: AppointmentStatus.Cancelled };
        }

        if (appointment.status !== AppointmentStatus.Booked) {
          return { kind: "unavailable", status: appointment.status };
        }

        const locked = await transaction.lockAppointment(
          appointment.id,
          AppointmentStatus.Booked,
        );
        if (!locked) {
          const currentLink = await appointmentLinkService.resolveToken(
            token,
            transaction.linkRepository,
          );
          return currentLink
            ? { kind: "unavailable", status: currentLink.status }
            : { kind: "invalid" };
        }
        const currentLink = await appointmentLinkService.resolveToken(
          token,
          transaction.linkRepository,
        );
        if (!currentLink) {
          return { kind: "invalid" };
        }
        const currentAppointment = await transaction.getAppointment(
          currentLink.appointmentId,
        );
        if (!currentAppointment) {
          return { kind: "invalid" };
        }
        const lockedAt = clock();
        isValidClockDate(lockedAt);
        if (lockedAt.getTime() > currentAppointment.endsAt.getTime()) {
          return { kind: "invalid" };
        }
        if (currentAppointment.status !== AppointmentStatus.Booked) {
          return {
            kind: "unavailable",
            status: currentAppointment.status,
          };
        }

        const updated = await transaction.updateStatus(
          currentAppointment.id,
          AppointmentStatus.Booked,
          AppointmentStatus.Confirmed,
          currentAppointment.needsRescheduling,
          hashAppointmentLinkToken(token),
          currentLink.action,
        );
        if (!updated) {
          return {
            kind: "unavailable",
            status: currentAppointment.status,
          };
        }

        await transaction.recordStatusChanged({
          appointmentId: currentAppointment.id,
          previousStatus: AppointmentStatus.Booked,
          status: AppointmentStatus.Confirmed,
          previousNeedsRescheduling: currentAppointment.needsRescheduling,
          needsRescheduling: currentAppointment.needsRescheduling,
        });
        return { kind: "changed", status: AppointmentStatus.Confirmed };
      });
    },
  };
}
