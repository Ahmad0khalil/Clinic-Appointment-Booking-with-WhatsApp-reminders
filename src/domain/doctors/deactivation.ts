import { AppointmentStatus } from "../../generated/prisma/client";

export interface DoctorAppointmentRecord {
  id: string;
  startsAt: Date;
  status: AppointmentStatus;
  needsRescheduling: boolean;
}

export interface DoctorDeactivationRepository {
  findFutureActiveAppointments(
    doctorId: string,
    now: Date,
  ): Promise<DoctorAppointmentRecord[]>;
  deactivateDoctor(doctorId: string): Promise<void>;
  flagAppointments(appointmentIds: readonly string[]): Promise<void>;
  appendAudit(
    staffUserId: string,
    doctorId: string,
    appointmentIds: readonly string[],
  ): Promise<void>;
}

export class DoctorNotFoundError extends Error {
  constructor() {
    super("Doctor was not found.");
    this.name = "DoctorNotFoundError";
  }
}

export function createDoctorDeactivationService(
  repository: DoctorDeactivationRepository,
  clock: () => Date = () => new Date(),
) {
  async function deactivate(
    doctorId: string,
    staffUserId: string,
  ): Promise<readonly DoctorAppointmentRecord[]> {
    if (!doctorId.trim()) {
      throw new TypeError("A doctor ID is required.");
    }
    if (!staffUserId.trim()) {
      throw new TypeError("A staff user ID is required.");
    }

    const now = clock();
    if (Number.isNaN(now.getTime())) {
      throw new RangeError("Current time must be a valid instant.");
    }

    const candidates = await repository.findFutureActiveAppointments(
      doctorId,
      now,
    );
    const affected = candidates.filter(
      (appointment) =>
        appointment.startsAt.getTime() >= now.getTime() &&
        (appointment.status === AppointmentStatus.Booked ||
          appointment.status === AppointmentStatus.Confirmed),
    );
    await repository.deactivateDoctor(doctorId);
    const appointmentIds = affected.map((appointment) => appointment.id);
    if (appointmentIds.length > 0) {
      await repository.flagAppointments(appointmentIds);
    }
    await repository.appendAudit(staffUserId, doctorId, appointmentIds);

    return affected;
  }

  return { deactivate };
}
