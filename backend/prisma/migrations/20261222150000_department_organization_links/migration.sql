CREATE TABLE "DepartmentOrganization" (
    "departmentId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DepartmentOrganization_pkey" PRIMARY KEY ("departmentId", "organizationId"),
    CONSTRAINT "DepartmentOrganization_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DepartmentOrganization_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "DepartmentOrganization_organizationId_idx" ON "DepartmentOrganization"("organizationId");

INSERT INTO "DepartmentOrganization" ("departmentId", "organizationId")
SELECT "id", "organizationId" FROM "Department"
ON CONFLICT ("departmentId", "organizationId") DO NOTHING;
