CREATE TABLE "IdempotencyRequest" (
  "scope" VARCHAR(400) PRIMARY KEY,
  "requestHash" CHAR(64) NOT NULL,
  "response" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "IdempotencyRequest_expiresAt_idx" ON "IdempotencyRequest"("expiresAt");

CREATE TABLE "DoctorNurse" (
  "organizationId" UUID NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "doctorId" UUID NOT NULL REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "nurseId" UUID NOT NULL REFERENCES "Nurse"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("organizationId", "doctorId", "nurseId")
);
CREATE INDEX "DoctorNurse_organizationId_nurseId_idx" ON "DoctorNurse"("organizationId", "nurseId");
