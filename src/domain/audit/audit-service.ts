import type { AppointmentStatus } from "../../generated/prisma/client";
import type {
  AuditActor,
  AuditEntry,
  AuditRepository,
} from "./audit-types";

export interface AuditEvent {
  actor: AuditActor;
  action: string;
  entityType: string;
  entityId?: string;
  oldValues?: AuditEntry["oldValues"];
  newValues?: AuditEntry["newValues"];
}

export interface AppointmentCreatedAuditData {
  id: string;
  patientId: string;
  doctorId: string;
  startsAt: Date;
  endsAt: Date;
  status: AppointmentStatus;
}

function assertText(value: string, label: string) {
  if (!value.trim()) {
    throw new TypeError(`${label} is required.`);
  }
}

export function createAuditService(
  repository: AuditRepository,
  clock: () => Date = () => new Date(),
) {
  async function record(event: AuditEvent) {
    assertText(event.actor.type, "Audit actor type");
    assertText(event.action, "Audit action");
    assertText(event.entityType, "Audit entity type");
    if (event.actor.type === "patient-link" && event.actor.id !== undefined) {
      throw new TypeError("Patient-link audit actors cannot include an ID.");
    }
    if (event.actor.id !== undefined) {
      assertText(event.actor.id, "Audit actor ID");
    }
    if (event.entityId !== undefined) {
      assertText(event.entityId, "Audit entity ID");
    }

    const occurredAt = clock();
    if (Number.isNaN(occurredAt.getTime())) {
      throw new RangeError("Audit timestamp must be a valid instant.");
    }

    await repository.append({
      actorType: event.actor.type,
      actorId: event.actor.id ?? null,
      action: event.action,
      entityType: event.entityType,
      entityId: event.entityId ?? null,
      occurredAt,
      ...(event.oldValues ? { oldValues: event.oldValues } : {}),
      ...(event.newValues ? { newValues: event.newValues } : {}),
    });
  }

  return {
    record,

    async recordAppointmentCreated(
      actor: AuditActor,
      appointment: AppointmentCreatedAuditData,
    ) {
      if (
        Number.isNaN(appointment.startsAt.getTime()) ||
        Number.isNaN(appointment.endsAt.getTime())
      ) {
        throw new RangeError("Appointment audit times must be valid instants.");
      }

      await record({
        actor,
        action: "created",
        entityType: "appointment",
        entityId: appointment.id,
        newValues: {
          patientId: appointment.patientId,
          doctorId: appointment.doctorId,
          startsAt: appointment.startsAt.toISOString(),
          endsAt: appointment.endsAt.toISOString(),
          status: appointment.status,
        },
      });
    },
  };
}
