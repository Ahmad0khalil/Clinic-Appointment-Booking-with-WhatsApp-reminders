import type { PrismaClient } from "../generated/prisma/client";
import { prisma } from "./client";
import type {
  WorkingHourRange,
  WorkingHoursRepository,
} from "../domain/working-hours/working-hours";

export function createWorkingHoursRepository(
  client: PrismaClient,
): WorkingHoursRepository {
  return {
    async replaceDoctorWorkingHours(doctorId, ranges) {
      await client.$transaction(async (transaction) => {
        await transaction.workingHour.deleteMany({ where: { doctorId } });
        if (ranges.length > 0) {
          await transaction.workingHour.createMany({
            data: ranges.map((range: WorkingHourRange) => ({
              doctorId,
              weekday: range.weekday,
              startTime: new Date(
                `1970-01-01T${String(Math.floor(range.startMinute / 60)).padStart(2, "0")}:${String(range.startMinute % 60).padStart(2, "0")}:00.000Z`,
              ),
              endTime: new Date(
                `1970-01-01T${String(Math.floor(range.endMinute / 60)).padStart(2, "0")}:${String(range.endMinute % 60).padStart(2, "0")}:00.000Z`,
              ),
            })),
          });
        }
      });
    },
  };
}

export const workingHoursRepository =
  createWorkingHoursRepository(prisma);
