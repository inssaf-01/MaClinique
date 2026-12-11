BEGIN;

ALTER TABLE "PatientOrganization" ADD COLUMN "portalUserId" UUID;
CREATE UNIQUE INDEX "PatientOrganization_organizationId_portalUserId_key"
    ON "PatientOrganization"("organizationId", "portalUserId");
ALTER TABLE "PatientOrganization" ADD CONSTRAINT "PatientOrganization_portalUserId_fkey"
    FOREIGN KEY ("portalUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TYPE "AppointmentRequestStatus" AS ENUM (
    'PENDING', 'PROPOSED', 'ACCEPTED', 'DECLINED_BY_DOCTOR', 'DECLINED_BY_PATIENT'
);

CREATE TABLE "AppointmentRequest" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "doctorId" UUID NOT NULL,
    "appointmentId" UUID,
    "status" "AppointmentRequestStatus" NOT NULL DEFAULT 'PENDING',
    "requestedStart" TIMESTAMP(3) NOT NULL,
    "requestedEnd" TIMESTAMP(3) NOT NULL,
    "proposedStart" TIMESTAMP(3),
    "proposedEnd" TIMESTAMP(3),
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AppointmentRequest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AppointmentRequest_organizationId_fkey"
        FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AppointmentRequest_patientId_organizationId_fkey"
        FOREIGN KEY ("patientId", "organizationId") REFERENCES "PatientOrganization"("patientId", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AppointmentRequest_doctorId_fkey"
        FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AppointmentRequest_appointmentId_fkey"
        FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "AppointmentRequest_appointmentId_key" ON "AppointmentRequest"("appointmentId");
CREATE INDEX "AppointmentRequest_organizationId_patientId_createdAt_idx" ON "AppointmentRequest"("organizationId", "patientId", "createdAt");
CREATE INDEX "AppointmentRequest_organizationId_doctorId_status_createdAt_idx" ON "AppointmentRequest"("organizationId", "doctorId", "status", "createdAt");

DELETE FROM "RolePermission" WHERE "role" = 'PATIENT';

COMMIT;
