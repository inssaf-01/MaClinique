BEGIN;

-- The insertion date of existing rows is unknown. Set defaults only after
-- adding nullable columns so the migration itself never creates a growth spike.
ALTER TABLE "Appointment" ADD COLUMN "createdAt" TIMESTAMP(3);
ALTER TABLE "Operation" ADD COLUMN "createdAt" TIMESTAMP(3);
ALTER TABLE "Prescription" ADD COLUMN "createdAt" TIMESTAMP(3);
ALTER TABLE "Appointment" ALTER COLUMN "createdAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Operation" ALTER COLUMN "createdAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Prescription" ALTER COLUMN "createdAt" SET DEFAULT CURRENT_TIMESTAMP;

CREATE TABLE "DocumentReference" (
    "id" UUID NOT NULL,
    "consultationId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DocumentReference_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DocumentReference_consultationId_fkey" FOREIGN KEY ("consultationId")
        REFERENCES "Consultation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "DocumentReference_consultationId_idx" ON "DocumentReference"("consultationId");

COMMIT;
