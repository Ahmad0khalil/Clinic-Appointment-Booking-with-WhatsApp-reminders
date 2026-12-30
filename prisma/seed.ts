import "dotenv/config";
import argon2 from "argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to seed: NODE_ENV is production.");
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function requiredEmail(name: string): string {
  return required(name).toLowerCase();
}

function requiredPassword(name: string): string {
  const value = required(name);
  if (value.length < 10) throw new Error(`${name} must be at least 10 characters`);
  return value;
}

const connectionString = required("DATABASE_URL");
if (connectionString === process.env.DATABASE_URL_TEST) {
  throw new Error("Refusing to seed: DATABASE_URL points at the test database.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

// Time-of-day values are stored as clinic-local clock times (see plan.md).
const time = (hhmm: string) => new Date(`1970-01-01T${hhmm}:00.000Z`);
const WORK_WEEKDAYS = [0, 1, 2, 3, 4]; // Sunday to Thursday (JS convention)

const DOCTORS = [
  { id: "00000000-0000-4000-8000-000000000001", displayName: "Dr. Sara Haddad" },
  { id: "00000000-0000-4000-8000-000000000002", displayName: "Dr. Omar Khalil" },
];

async function main() {
  const staff = [
    {
      email: requiredEmail("SEED_ADMIN_EMAIL"),
      password: requiredPassword("SEED_ADMIN_PASSWORD"),
      role: "Admin" as const,
      doctorId: null,
    },
    {
      email: requiredEmail("SEED_RECEPTIONIST_EMAIL"),
      password: requiredPassword("SEED_RECEPTIONIST_PASSWORD"),
      role: "Receptionist" as const,
      doctorId: null,
    },
    {
      email: requiredEmail("SEED_DOCTOR_EMAIL"),
      password: requiredPassword("SEED_DOCTOR_PASSWORD"),
      role: "Doctor" as const,
      doctorId: DOCTORS[0].id,
    },
  ];

  await prisma.clinicSettings.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, clinicName: "Demo Clinic" },
  });

  for (const doctor of DOCTORS) {
    await prisma.doctor.upsert({
      where: { id: doctor.id },
      update: { displayName: doctor.displayName, active: true },
      create: { id: doctor.id, displayName: doctor.displayName, slotLengthMinutes: 20 },
    });

    const existingHours = await prisma.workingHour.count({ where: { doctorId: doctor.id } });
    if (existingHours === 0) {
      await prisma.workingHour.createMany({
        data: WORK_WEEKDAYS.map((weekday) => ({
          doctorId: doctor.id,
          weekday,
          startTime: time("09:00"),
          endTime: time("14:00"),
        })),
      });
    }
  }

  for (const user of staff) {
    const passwordHash = await argon2.hash(user.password, { type: argon2.argon2id });
    await prisma.staffUser.upsert({
      where: { email: user.email },
      update: { passwordHash, role: user.role, doctorId: user.doctorId, active: true },
      create: {
        email: user.email,
        passwordHash,
        role: user.role,
        doctorId: user.doctorId,
      },
    });
  }

  console.log(`Seed complete: ${staff.length} staff users, ${DOCTORS.length} doctors.`);
  console.log("Staff emails:", staff.map((s) => `${s.role}=${s.email}`).join(", "));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });