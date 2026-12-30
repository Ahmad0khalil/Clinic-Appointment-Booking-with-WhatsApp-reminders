import "dotenv/config";

import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { Client } from "pg";

type TestClient = Client;

function getTestDatabaseUrl() {
  const value = process.env.DATABASE_URL_TEST;
  if (!value) {
    throw new Error("DATABASE_URL_TEST must point to a dedicated test database.");
  }

  const url = new URL(value);
  const databaseName = decodeURIComponent(url.pathname.slice(1));
  if (!databaseName.endsWith("_test")) {
    throw new Error("DATABASE_URL_TEST must use a database name ending in _test.");
  }

  return url;
}

export async function withMigratedSchema(
  run: (client: TestClient, schemaName: string) => Promise<void>,
) {
  const databaseUrl = getTestDatabaseUrl();
  const schemaName = `t2_${randomUUID().replaceAll("-", "")}`;
  const adminClient = new Client({ connectionString: databaseUrl.toString() });
  let testClient: Client | undefined;

  await adminClient.connect();
  try {
    await adminClient.query(`CREATE SCHEMA "${schemaName}"`);

    const migrationUrl = new URL(databaseUrl);
    migrationUrl.searchParams.set("schema", schemaName);
    execFileSync(
      process.execPath,
      [
        resolve("node_modules/prisma/build/index.js"),
        "migrate",
        "deploy",
        "--schema",
        "prisma/schema.prisma",
      ],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          DATABASE_URL: migrationUrl.toString(),
        },
        stdio: "pipe",
        timeout: 120_000,
      },
    );

    testClient = new Client({ connectionString: databaseUrl.toString() });
    await testClient.connect();
    await testClient.query(`SET search_path TO "${schemaName}", public`);
    await run(testClient, schemaName);
  } finally {
    if (testClient) {
      await testClient.end();
    }
    await adminClient.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    await adminClient.end();
  }
}

export async function createDoctorAndPatient(client: TestClient) {
  const doctorId = randomUUID();
  const patientId = randomUUID();

  await client.query(
    `INSERT INTO doctors (id, display_name, updated_at)
     VALUES ($1, 'Test Doctor', NOW())`,
    [doctorId],
  );
  await client.query(
    `INSERT INTO patients (id, full_name, phone_e164, updated_at)
     VALUES ($1, 'Test Patient', $2, NOW())`,
    [patientId, `+963900${randomUUID().replaceAll("-", "").slice(0, 7)}`],
  );

  return { doctorId, patientId };
}

export async function insertAppointment(
  client: TestClient,
  values: {
    id: string;
    patientId: string;
    doctorId: string;
    startsAt: string;
    endsAt: string;
    status: "Booked" | "Confirmed" | "Cancelled" | "Completed" | "No-show";
  },
) {
  await client.query(
    `INSERT INTO appointments
       (id, patient_id, doctor_id, starts_at, ends_at, slot_length_minutes, status, updated_at)
     VALUES ($1, $2, $3, $4, $5, 20, $6::"AppointmentStatus", NOW())`,
    [
      values.id,
      values.patientId,
      values.doctorId,
      values.startsAt,
      values.endsAt,
      values.status,
    ],
  );
}

export async function expectSqlState(
  operation: Promise<unknown>,
  expectedCode: string,
) {
  try {
    await operation;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === expectedCode) {
      return;
    }

    throw error;
  }

  throw new Error(`Expected PostgreSQL error ${expectedCode}, but the query succeeded.`);
}
