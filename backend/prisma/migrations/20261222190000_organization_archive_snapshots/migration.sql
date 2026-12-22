BEGIN;

CREATE TABLE "OrganizationArchive" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "archivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "restoredAt" TIMESTAMP(3),
    "memberships" JSONB NOT NULL,
    CONSTRAINT "OrganizationArchive_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OrganizationArchive_organizationId_fkey" FOREIGN KEY ("organizationId")
        REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "OrganizationArchive_organizationId_archivedAt_idx"
    ON "OrganizationArchive"("organizationId", "archivedAt");

COMMIT;
