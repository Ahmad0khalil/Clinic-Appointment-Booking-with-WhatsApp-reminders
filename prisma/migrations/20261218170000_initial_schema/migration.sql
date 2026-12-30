-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "StaffRole" AS ENUM ('Receptionist', 'Doctor', 'Admin');

-- CreateEnum
CREATE TYPE "Language" AS ENUM ('ar', 'en');

-- CreateEnum
CREATE TYPE "ConsentSource" AS ENUM ('web', 'staff');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('Booked', 'Confirmed', 'Cancelled', 'Completed', 'No-show');

-- CreateEnum
CREATE TYPE "LinkAction" AS ENUM ('Cancel', 'Confirm');

-- CreateEnum
CREATE TYPE "MessageType" AS ENUM ('BookingConfirmation', 'Reminder', 'Cancellation', 'Reschedule');

-- CreateEnum
CREATE TYPE "MessageStatus" AS ENUM ('Queued', 'Sending', 'Sent', 'Failed', 'Cancelled');

-- CreateTable
CREATE TABLE "clinic_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "time_zone" TEXT NOT NULL DEFAULT 'Asia/Damascus',
    "default_country" TEXT NOT NULL DEFAULT 'SY',
    "default_slot_length_minutes" INTEGER NOT NULL DEFAULT 20,
    "cancellation_window_minutes" INTEGER NOT NULL DEFAULT 180,
    "patient_minimum_advance_minutes" INTEGER NOT NULL DEFAULT 120,
    "patient_maximum_days_ahead" INTEGER NOT NULL DEFAULT 60,
    "reminder_lead_time_minutes" INTEGER NOT NULL DEFAULT 1440,
    "clinic_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clinic_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "doctors" (
    "id" UUID NOT NULL,
    "display_name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "slot_length_minutes" INTEGER NOT NULL DEFAULT 20,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "doctors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_users" (
    "id" UUID NOT NULL,
    "doctor_id" UUID,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "StaffRole" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "staff_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_sessions" (
    "id" UUID NOT NULL,
    "staff_user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_activity_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "staff_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_limit_counters" (
    "id" UUID NOT NULL,
    "scope" TEXT NOT NULL,
    "subject_hash" TEXT NOT NULL,
    "window_start" TIMESTAMPTZ(3) NOT NULL,
    "request_count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "rate_limit_counters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "working_hours" (
    "id" UUID NOT NULL,
    "doctor_id" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "start_time" TIME(0) NOT NULL,
    "end_time" TIME(0) NOT NULL,

    CONSTRAINT "working_hours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "time_off" (
    "id" UUID NOT NULL,
    "doctor_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "time_off_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "closed_days" (
    "id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "label" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "closed_days_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patients" (
    "id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "phone_e164" TEXT NOT NULL,
    "preferred_language" "Language" NOT NULL DEFAULT 'ar',
    "consent_at" TIMESTAMPTZ(3),
    "consent_source" "ConsentSource",
    "consent_recorded_by_id" UUID,
    "opted_out_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "doctor_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "slot_length_minutes" INTEGER NOT NULL,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'Booked',
    "needs_rescheduling" BOOLEAN NOT NULL DEFAULT false,
    "message_delivery_failed" BOOLEAN NOT NULL DEFAULT false,
    "created_by_staff_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment_link_tokens" (
    "id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "action" "LinkAction" NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "appointment_link_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "message_templates" (
    "id" UUID NOT NULL,
    "message_type" "MessageType" NOT NULL,
    "language" "Language" NOT NULL,
    "template" TEXT NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "message_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "message_log" (
    "id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "message_type" "MessageType" NOT NULL,
    "appointment_start_at" TIMESTAMPTZ(3) NOT NULL,
    "language" "Language" NOT NULL,
    "rendered_text" TEXT NOT NULL,
    "status" "MessageStatus" NOT NULL DEFAULT 'Queued',
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(3),
    "provider_reference" TEXT,
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "message_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" UUID NOT NULL,
    "actor_type" TEXT NOT NULL,
    "actor_id" TEXT,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "old_values" JSONB,
    "new_values" JSONB,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "staff_users_email_key" ON "staff_users"("email");

-- CreateIndex
CREATE INDEX "staff_users_doctor_id_idx" ON "staff_users"("doctor_id");

-- CreateIndex
CREATE UNIQUE INDEX "staff_sessions_token_hash_key" ON "staff_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "staff_sessions_staff_user_id_revoked_at_expires_at_idx" ON "staff_sessions"("staff_user_id", "revoked_at", "expires_at");

-- CreateIndex
CREATE INDEX "rate_limit_counters_window_start_idx" ON "rate_limit_counters"("window_start");

-- CreateIndex
CREATE UNIQUE INDEX "rate_limit_counters_scope_subject_hash_window_start_key" ON "rate_limit_counters"("scope", "subject_hash", "window_start");

-- CreateIndex
CREATE INDEX "working_hours_doctor_id_weekday_idx" ON "working_hours"("doctor_id", "weekday");

-- CreateIndex
CREATE INDEX "time_off_doctor_id_starts_at_ends_at_idx" ON "time_off"("doctor_id", "starts_at", "ends_at");

-- CreateIndex
CREATE UNIQUE INDEX "closed_days_date_key" ON "closed_days"("date");

-- CreateIndex
CREATE UNIQUE INDEX "patients_phone_e164_key" ON "patients"("phone_e164");

-- CreateIndex
CREATE INDEX "patients_consent_recorded_by_id_idx" ON "patients"("consent_recorded_by_id");

-- CreateIndex
CREATE INDEX "appointments_patient_id_status_starts_at_idx" ON "appointments"("patient_id", "status", "starts_at");

-- CreateIndex
CREATE INDEX "appointments_doctor_id_starts_at_idx" ON "appointments"("doctor_id", "starts_at");

-- CreateIndex
CREATE INDEX "appointments_status_starts_at_idx" ON "appointments"("status", "starts_at");

-- CreateIndex
CREATE INDEX "appointments_created_by_staff_id_idx" ON "appointments"("created_by_staff_id");

-- CreateIndex
CREATE UNIQUE INDEX "appointment_link_tokens_token_hash_key" ON "appointment_link_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "appointment_link_tokens_appointment_id_action_revoked_at_idx" ON "appointment_link_tokens"("appointment_id", "action", "revoked_at");

-- CreateIndex
CREATE UNIQUE INDEX "message_templates_message_type_language_key" ON "message_templates"("message_type", "language");

-- CreateIndex
CREATE INDEX "message_log_status_next_attempt_at_idx" ON "message_log"("status", "next_attempt_at");

-- CreateIndex
CREATE UNIQUE INDEX "message_log_appointment_id_message_type_appointment_start_a_key" ON "message_log"("appointment_id", "message_type", "appointment_start_at");

-- CreateIndex
CREATE INDEX "audit_log_occurred_at_idx" ON "audit_log"("occurred_at");

-- CreateIndex
CREATE INDEX "audit_log_entity_type_entity_id_idx" ON "audit_log"("entity_type", "entity_id");

-- AddForeignKey
ALTER TABLE "staff_users" ADD CONSTRAINT "staff_users_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_sessions" ADD CONSTRAINT "staff_sessions_staff_user_id_fkey" FOREIGN KEY ("staff_user_id") REFERENCES "staff_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "working_hours" ADD CONSTRAINT "working_hours_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_off" ADD CONSTRAINT "time_off_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "closed_days" ADD CONSTRAINT "closed_days_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_consent_recorded_by_id_fkey" FOREIGN KEY ("consent_recorded_by_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_created_by_staff_id_fkey" FOREIGN KEY ("created_by_staff_id") REFERENCES "staff_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_link_tokens" ADD CONSTRAINT "appointment_link_tokens_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_templates" ADD CONSTRAINT "message_templates_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_log" ADD CONSTRAINT "message_log_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- PostgreSQL-specific integrity rules not represented by the Prisma schema.
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

ALTER TABLE "clinic_settings"
    ADD CONSTRAINT "clinic_settings_singleton_check" CHECK ("id" = 1),
    ADD CONSTRAINT "clinic_settings_limits_check" CHECK (
        "default_slot_length_minutes" > 0
        AND "cancellation_window_minutes" >= 0
        AND "patient_minimum_advance_minutes" >= 0
        AND "patient_maximum_days_ahead" > 0
        AND "reminder_lead_time_minutes" >= 0
    );

ALTER TABLE "doctors"
    ADD CONSTRAINT "doctors_slot_length_positive_check" CHECK ("slot_length_minutes" > 0);

ALTER TABLE "working_hours"
    ADD CONSTRAINT "working_hours_weekday_check" CHECK ("weekday" BETWEEN 0 AND 6),
    ADD CONSTRAINT "working_hours_time_range_check" CHECK ("start_time" < "end_time");

ALTER TABLE "time_off"
    ADD CONSTRAINT "time_off_time_range_check" CHECK ("ends_at" > "starts_at");

ALTER TABLE "patients"
    ADD CONSTRAINT "patients_consent_recording_check" CHECK (
        ("consent_at" IS NULL AND "consent_source" IS NULL AND "consent_recorded_by_id" IS NULL)
        OR (
            "consent_at" IS NOT NULL
            AND "consent_source" = 'web'
            AND "consent_recorded_by_id" IS NULL
        )
        OR (
            "consent_at" IS NOT NULL
            AND "consent_source" = 'staff'
            AND "consent_recorded_by_id" IS NOT NULL
        )
    );

ALTER TABLE "appointments"
    ADD CONSTRAINT "appointments_time_range_check" CHECK ("ends_at" > "starts_at"),
    ADD CONSTRAINT "appointments_slot_length_positive_check" CHECK ("slot_length_minutes" > 0),
    ADD CONSTRAINT "appointments_active_doctor_time_excl" EXCLUDE USING gist (
        "doctor_id" WITH =,
        tstzrange("starts_at", "ends_at", '[)') WITH &&
    ) WHERE ("status" IN ('Booked', 'Confirmed'));

ALTER TABLE "rate_limit_counters"
    ADD CONSTRAINT "rate_limit_counters_request_count_check" CHECK ("request_count" >= 0);

ALTER TABLE "message_log"
    ADD CONSTRAINT "message_log_attempt_count_check" CHECK ("attempt_count" >= 0);

CREATE FUNCTION "prevent_audit_log_mutation"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
        RAISE EXCEPTION 'audit_log is append-only' USING ERRCODE = '55000';
    END;
    $$;

CREATE TRIGGER "audit_log_append_only"
    BEFORE UPDATE OR DELETE ON "audit_log"
    FOR EACH ROW EXECUTE FUNCTION "prevent_audit_log_mutation"();
