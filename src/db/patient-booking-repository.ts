import {
  AppointmentStatus,
  MessageType,
  type Prisma,
  type PrismaClient,
} from "../generated/prisma/client";
import { generateSlotGrid } from "../domain/availability/slot-generation";
import { createAppointmentLinkRepository } from "../domain/appointment-links/appointment-link-repository";
import { createAppointmentLinkService } from "../domain/appointment-links/appointment-link-service";
import {
  AppointmentSlotUnavailableError,
  ClinicSettingsNotConfiguredError,
} from "../domain/appointments/booking/patient-booking-service";
import { createAuditRepository } from "./audit-repository";
import { createAuditService } from "../domain/audit/audit-service";
import { createPatientConsentService } from "../domain/consent/consent-service";
import { createPatientConsentRepository } from "../domain/patients/patient-consent-repository";
import { createMessageEnqueueService } from "../domain/messaging/message-enqueue-service";
import { createMessageLogRepository } from "./message-log-repository";
import { prisma } from "./client";
import type {
  BookingAvailabilityData,
  PatientBookingRepository,
  PatientBookingSettings,
  PatientBookingTransaction,
} from "../domain/appointments/booking/patient-booking-types";
import type { WorkingHourRange } from "../domain/working-hours/working-hours";
import { isSupportedCountry } from "libphonenumber-js";

type BookingDataClient = Pick<
  Prisma.TransactionClient,
  | "clinicSettings"
  | "doctor"
  | "workingHour"
  | "timeOff"
  | "closedDay"
  | "appointment"
  | "patient"
>;

type BookingTransactionClient = BookingDataClient &
  Pick<
    Prisma.TransactionClient,
    | "appointmentLinkToken"
    | "auditLog"
    | "messageLog"
    | "$queryRaw"
  >;

function getWeekday(clinicDate: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clinicDate)) {
    throw new RangeError("Clinic dates must use YYYY-MM-DD.");
  }
  const date = new Date(`${clinicDate}T00:00:00.000Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== clinicDate
  ) {
    throw new RangeError("Clinic date is not a valid calendar date.");
  }
  return date.getUTCDay();
}

function getClockMinute(value: Date) {
  return value.getUTCHours() * 60 + value.getUTCMinutes();
}

async function getClinicSettings(
  client: Pick<Prisma.TransactionClient, "clinicSettings">,
): Promise<PatientBookingSettings> {
  const settings = await client.clinicSettings.findUnique({
    where: { id: 1 },
  });
  if (!settings) {
    throw new ClinicSettingsNotConfiguredError();
  }
  if (!isSupportedCountry(settings.defaultCountry)) {
    throw new Error("Clinic default country is invalid.");
  }

  return {
    timeZone: settings.timeZone,
    defaultCountry: settings.defaultCountry,
    defaultSlotLengthMinutes: settings.defaultSlotLengthMinutes,
    cancellationWindowMinutes: settings.cancellationWindowMinutes,
    reminderLeadTimeMinutes: settings.reminderLeadTimeMinutes,
    patientMinimumAdvanceMinutes: settings.patientMinimumAdvanceMinutes,
    patientMaximumDaysAhead: settings.patientMaximumDaysAhead,
    clinicName: settings.clinicName,
  };
}

async function loadAvailabilityData(
  client: BookingDataClient,
  doctorId: string,
  clinicDate: string,
): Promise<BookingAvailabilityData | null> {
  const settings = await getClinicSettings(client);
  const doctor = await client.doctor.findUnique({
    where: { id: doctorId },
    select: {
      id: true,
      displayName: true,
      active: true,
      slotLengthMinutes: true,
    },
  });
  if (!doctor) {
    return null;
  }

  const workingHoursRows = await client.workingHour.findMany({
    where: { doctorId, weekday: getWeekday(clinicDate) },
    select: { weekday: true, startTime: true, endTime: true },
    orderBy: { startTime: "asc" },
  });
  const workingHours: WorkingHourRange[] = workingHoursRows.map((range) => ({
    weekday: range.weekday,
    startMinute: getClockMinute(range.startTime),
    endMinute: getClockMinute(range.endTime),
  }));
  const closedDate = await client.closedDay.findUnique({
    where: { date: new Date(`${clinicDate}T00:00:00.000Z`) },
    select: { date: true },
  });

  const grid = doctor.active
    ? generateSlotGrid({
        clinicDate,
        timeZone: settings.timeZone,
        workingHours,
        slotLengthMinutes: doctor.slotLengthMinutes,
      })
    : [];
  let timeOff: BookingAvailabilityData["timeOff"] = [];
  let appointments: BookingAvailabilityData["appointments"] = [];
  if (grid.length > 0) {
    const startsAt = grid.reduce(
      (earliest, slot) =>
        slot.startsAt.getTime() < earliest.getTime() ? slot.startsAt : earliest,
      grid[0]!.startsAt,
    );
    const endsAt = grid.reduce(
      (latest, slot) =>
        slot.endsAt.getTime() > latest.getTime() ? slot.endsAt : latest,
      grid[0]!.endsAt,
    );
    const [timeOffRows, appointmentRows] = await Promise.all([
      client.timeOff.findMany({
        where: {
          doctorId,
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
        select: { startsAt: true, endsAt: true },
      }),
      client.appointment.findMany({
        where: {
          doctorId,
          status: { in: [AppointmentStatus.Booked, AppointmentStatus.Confirmed] },
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
        select: {
          startsAt: true,
          endsAt: true,
          status: true,
          needsRescheduling: true,
        },
      }),
    ]);
    timeOff = timeOffRows;
    appointments = appointmentRows;
  }

  return {
    settings,
    doctor,
    workingHours,
    timeOff,
    appointments,
    closedDayKeys: closedDate ? [clinicDate] : [],
  };
}

function createTransaction(
  client: BookingTransactionClient,
): PatientBookingTransaction {
  const consentRepository = createPatientConsentRepository(client);
  const consentService = createPatientConsentService(consentRepository);
  const messageEnqueueService = createMessageEnqueueService(
    createMessageLogRepository(client),
    consentRepository,
  );
  const linkService = createAppointmentLinkService(
    createAppointmentLinkRepository(client),
  );
  const auditService = createAuditService(createAuditRepository(client));

  return {
    getClinicSettings: () => getClinicSettings(client),
    getAvailabilityData: (doctorId, clinicDate) =>
      loadAvailabilityData(client, doctorId, clinicDate),
    async lockPatientPhone(phoneE164) {
      await client.$queryRaw`
        WITH phone_lock AS MATERIALIZED (
          SELECT pg_advisory_xact_lock(hashtextextended(${phoneE164}, 0))
        )
        SELECT 1 AS locked FROM phone_lock
      `;
    },
    async findPatientByPhone(phoneE164) {
      return client.patient.findUnique({
        where: { phoneE164 },
        select: { id: true },
      });
    },
    async countFutureActiveAppointments(patientId, from) {
      return client.appointment.count({
        where: {
          patientId,
          status: { in: [AppointmentStatus.Booked, AppointmentStatus.Confirmed] },
          startsAt: { gte: from },
        },
      });
    },
    async createPatient(input) {
      return client.patient.create({
        data: {
          fullName: input.fullName,
          phoneE164: input.phoneE164,
          preferredLanguage: input.preferredLanguage,
        },
        select: { id: true },
      });
    },
    async updatePatient(patientId, input) {
      await client.patient.update({
        where: { id: patientId },
        data: {
          fullName: input.fullName,
          preferredLanguage: input.preferredLanguage,
        },
      });
    },
    async createAppointment(input) {
      return client.appointment.create({
        data: {
          patientId: input.patientId,
          doctorId: input.doctorId,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          slotLengthMinutes: input.slotLengthMinutes,
          status: AppointmentStatus.Booked,
          createdByStaffId: input.createdByStaffId ?? null,
        },
        select: {
          id: true,
          patientId: true,
          doctorId: true,
          startsAt: true,
          endsAt: true,
          slotLengthMinutes: true,
          status: true,
        },
      });
    },
    async recordWebConsent(patientId) {
      await consentService.recordConsent(patientId, "web");
    },
    async recordStaffConsent(patientId, staffUserId) {
      await consentService.recordConsent(patientId, "staff", staffUserId);
    },
    issueLinkTokens: (appointmentId) =>
      linkService.issueTokens(appointmentId),
    async recordAppointmentCreated(appointment, actor) {
      await auditService.recordAppointmentCreated(
        actor,
        appointment,
      );
    },
    async enqueueBookingConfirmation(input) {
      const { appointment } = input;
      return messageEnqueueService.enqueue({
        appointmentId: appointment.id,
        patientId: appointment.patientId,
        messageType: MessageType.BookingConfirmation,
        appointmentStartAt: appointment.startsAt,
        language: input.language,
        variables: {
          patient_name: input.patientName,
          doctor_name: input.doctorName,
          date: input.date,
          time: input.time,
          clinic_name: input.clinicName,
          cancel_link: input.cancelLink,
          confirm_link: input.confirmLink,
        },
      });
    },
  };
}

function isActiveAppointmentConstraintConflict(error: unknown) {
  const pending: unknown[] = [error];
  const visited = new Set<object>();

  while (pending.length > 0) {
    const current = pending.pop();
    if (typeof current !== "object" || current === null || visited.has(current)) {
      continue;
    }
    visited.add(current);

    const candidate = current as {
      code?: unknown;
      message?: unknown;
      cause?: unknown;
      meta?: unknown;
    };
    if (candidate.code === "23P01") {
      return true;
    }
    if (
      typeof candidate.message === "string" &&
      candidate.message.includes("appointments_active_doctor_time_excl")
    ) {
      return true;
    }
    if (typeof candidate.meta === "object" && candidate.meta !== null) {
      const meta = candidate.meta as { cause?: unknown; constraint?: unknown };
      if (meta.constraint === "appointments_active_doctor_time_excl") {
        return true;
      }
      pending.push(meta.cause);
    }
    pending.push(candidate.cause);
  }

  return false;
}

export function createPatientBookingRepository(
  client: PrismaClient,
): PatientBookingRepository {
  return {
    getClinicSettings: () => getClinicSettings(client),
    getAvailabilityData: (doctorId, clinicDate) =>
      loadAvailabilityData(client, doctorId, clinicDate),
    async transaction(work) {
      try {
        return await client.$transaction(async (transaction) =>
          work(createTransaction(transaction)),
        );
      } catch (error) {
        if (isActiveAppointmentConstraintConflict(error)) {
          throw new AppointmentSlotUnavailableError();
        }
        throw error;
      }
    },
  };
}

export const patientBookingRepository =
  createPatientBookingRepository(prisma);
