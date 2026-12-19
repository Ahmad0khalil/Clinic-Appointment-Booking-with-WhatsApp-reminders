export interface TimeInterval {
  startsAt: Date;
  endsAt: Date;
}

export interface AffectedAppointment {
  id: string;
  startsAt: Date;
  endsAt: Date;
  status: "Booked" | "Confirmed";
}

export interface TimeOffChange {
  doctorId: string;
  staffUserId: string;
  startsAt: Date;
  endsAt: Date;
  confirmed: boolean;
}

export class InvalidTimeOffError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidTimeOffError";
  }
}

export class TimeOffConfirmationRequiredError extends Error {
  constructor(readonly affectedAppointments: readonly AffectedAppointment[]) {
    super("Affected appointments require explicit confirmation.");
    this.name = "TimeOffConfirmationRequiredError";
  }
}

export interface TimeOffRepository {
  findAffectedAppointments(
    doctorId: string,
    interval: TimeInterval,
  ): Promise<AffectedAppointment[]>;
  createTimeOff(
    doctorId: string,
    interval: TimeInterval,
  ): Promise<void>;
  flagAppointments(
    appointmentIds: readonly string[],
  ): Promise<void>;
  appendAudit(
    staffUserId: string,
    doctorId: string,
    interval: TimeInterval,
    affectedAppointmentIds: readonly string[],
  ): Promise<void>;
}

export function validateTimeOffInterval(interval: TimeInterval) {
  if (
    !(interval.startsAt instanceof Date) ||
    !(interval.endsAt instanceof Date) ||
    Number.isNaN(interval.startsAt.getTime()) ||
    Number.isNaN(interval.endsAt.getTime())
  ) {
    throw new InvalidTimeOffError("Time off must use valid start and end times.");
  }
  if (interval.endsAt.getTime() <= interval.startsAt.getTime()) {
    throw new InvalidTimeOffError("Time-off end must be after its start.");
  }
}

export function intervalsIntersect(
  appointment: AffectedAppointment,
  interval: TimeInterval,
) {
  return (
    appointment.startsAt.getTime() < interval.endsAt.getTime() &&
    appointment.endsAt.getTime() > interval.startsAt.getTime()
  );
}

export function createTimeOffService(repository: TimeOffRepository) {
  async function preview(change: TimeOffChange) {
    validateTimeOffInterval(change);
    return repository.findAffectedAppointments(change.doctorId, {
      startsAt: change.startsAt,
      endsAt: change.endsAt,
    });
  }

  async function apply(change: TimeOffChange) {
    validateTimeOffInterval(change);
    if (!change.doctorId.trim()) {
      throw new InvalidTimeOffError("A doctor is required.");
    }
    if (!change.staffUserId.trim()) {
      throw new InvalidTimeOffError("A staff user is required.");
    }

    const affected = await repository.findAffectedAppointments(
      change.doctorId,
      { startsAt: change.startsAt, endsAt: change.endsAt },
    );
    if (affected.length > 0 && !change.confirmed) {
      throw new TimeOffConfirmationRequiredError(affected);
    }

    await repository.createTimeOff(change.doctorId, {
      startsAt: change.startsAt,
      endsAt: change.endsAt,
    });
    if (affected.length > 0) {
      await repository.flagAppointments(affected.map((item) => item.id));
    }
    await repository.appendAudit(
      change.staffUserId,
      change.doctorId,
      { startsAt: change.startsAt, endsAt: change.endsAt },
      affected.map((item) => item.id),
    );
    return affected;
  }

  return { preview, apply };
}
