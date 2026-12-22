import { strict as assert } from "node:assert";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { ForbiddenException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { AuthUser } from "../src/auth/auth.types";
import { ClinicService } from "../src/clinic/clinic.service";
import { PatientArchiveService } from "../src/clinic/patient-archive.service";
import { PrismaService } from "../src/prisma/prisma.service";

const datasourceUrl = process.env.OVERVIEW_TEST_DATABASE_URL;
test("document titles stay encrypted and scoped to the authorized consultation across archive and restore", {
  skip: !datasourceUrl && "Set OVERVIEW_TEST_DATABASE_URL to run the PostgreSQL integration test",
}, async context => {
  const previousKey = process.env.MACLINIQUE_DATA_KEY;
  process.env.MACLINIQUE_DATA_KEY = randomBytes(32).toString("base64");
  context.after(() => {
    if (previousKey === undefined) delete process.env.MACLINIQUE_DATA_KEY;
    else process.env.MACLINIQUE_DATA_KEY = previousKey;
  });
  const prisma = new PrismaService({ datasourceUrl });
  context.after(() => prisma.$disconnect());
  const rollback = new Error("Rollback test fixtures");
  await assert.rejects(prisma.$transaction(async tx => {
    // Keep service reads and nested transaction callbacks on the fixture connection.
    const connection = new Proxy(tx, {
      get(target, key) {
        if (key === "$transaction") return (run: (client: Prisma.TransactionClient) => Promise<unknown>) => run(tx);
        return Reflect.get(target, key);
      },
    }) as PrismaService;
    const clinic = new ClinicService(connection);
    const archive = new PatientArchiveService(connection);
    const country = await tx.country.findFirstOrThrow();
    const organization = () => tx.organization.create({ data: {
      name: randomUUID(), type: "CABINET", countries: { create: { countryId: country.id } },
    } });
    const { id: organizationId } = await organization();
    const other = await organization();
    const doctor = await tx.doctor.create({ data: { user: { create: {
      email: randomUUID() + "@example.invalid", displayName: "Doctor",
      organizationLinks: { create: { organizationId, role: "DOCTOR" } },
    } } } });
    const patient = await tx.patient.create({ data: {
      firstName: "Test", lastName: "Fixture", organizations: { create: { organizationId } },
    } });
    const consultation = await tx.consultation.create({ data: {
      organizationId, doctorId: doctor.id, patientId: patient.id, createdAt: new Date(),
    } });
    const actor: AuthUser = {
      userId: doctor.userId, organizationId, doctorId: doctor.id, roles: ["DOCTOR"],
      permissions: ["consultations:write"], isPlatformAdmin: false, authVersion: 0,
    };
    const document = {
      id: randomUUID(), consultationId: consultation.id, title: "Fixture title", type: "REPORT",
      createdAt: "2000-01-01T00:00:00.000Z",
    };
    const save = (user: AuthUser) => clinic.saveContext(user.organizationId, { documents: [document] }, false, user);
    const read = async (user: AuthUser) => (await clinic.getContext(user.organizationId, user)).documents;
    const wrongDoctor = { ...actor, doctorId: randomUUID() };
    const platform = { ...actor, isPlatformAdmin: true };
    const reader = { ...actor, permissions: ["consultations:read"] };
    for (const user of [wrongDoctor, platform, reader, { ...actor, organizationId: other.id }]) {
      await assert.rejects(save(user), ForbiddenException);
    }
    const result = await save(actor);
    const where = { id: document.id };
    const stored = await tx.documentReference.findUniqueOrThrow({ where });
    assert.match(stored.title, /^enc:v1:/);
    assert.ok(!stored.title.includes(document.title));
    assert.notEqual(stored.createdAt.toISOString(), document.createdAt);
    assert.deepEqual(result.documents, [{ ...document, createdAt: stored.createdAt.toISOString() }]);
    assert.deepEqual(await read(reader), result.documents);
    for (const user of [wrongDoctor, platform, { ...actor, permissions: [] }]) {
      assert.deepEqual(await read(user), []);
    }

    const archived = await archive.archivePatient(patient.id, organizationId, "MANUAL");
    assert.equal(await tx.documentReference.count({ where }), 0);
    const snapshot = await tx.patientArchiveData.findFirstOrThrow({
      where: { archiveId: archived.id, sourceId: document.id, entityType: "DOCUMENT_REFERENCE" },
    });
    assert.equal((snapshot.snapshot as Prisma.JsonObject).title, stored.title);
    await archive.restorePatients([patient.id], organizationId);
    assert.deepEqual(await tx.documentReference.findUniqueOrThrow({ where }), stored);
    assert.deepEqual(await read(reader), result.documents);
    throw rollback;
  }, { timeout: 30_000 }), error => error === rollback);
});
