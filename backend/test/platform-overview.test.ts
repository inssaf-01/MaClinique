import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Prisma } from "@prisma/client";
import { overviewPeriod, readPlatformOverview } from "../src/admin/platform-overview";
import { PrismaService } from "../src/prisma/prisma.service";

test("calendar windows preserve elapsed UTC time across a leap day", () => {
  const now = new Date("2024-03-04T12:34:56.789Z");
  const period = overviewPeriod(7, now);
  assert.equal(period.start.toISOString(), "2024-02-27T00:00:00.000Z");
  assert.equal(period.previousStart.toISOString(), "2024-02-20T00:00:00.000Z");
  assert.equal(period.previousEnd.toISOString(), "2024-02-26T12:34:56.789Z");
  assert.equal(now.toISOString(), "2024-03-04T12:34:56.789Z");
});

// Opt in with a dedicated migrated PostgreSQL database. Never fall back to DATABASE_URL.
const datasourceUrl = process.env.OVERVIEW_TEST_DATABASE_URL;
test("platform totals count distinct accounts, attribute load and exclude unknown dates from history", {
  skip: !datasourceUrl && "Set OVERVIEW_TEST_DATABASE_URL to run the PostgreSQL integration test",
}, async context => {
  context.mock.timers.enable({ apis: ["Date"], now: Date.parse("2024-03-04T12:34:56.789Z") });
  const prisma = new PrismaService({ datasourceUrl });
  context.after(() => prisma.$disconnect());
  const rollback = new Error("Rollback test fixtures");
  await assert.rejects(prisma.$transaction(async tx => {
    await tx.$executeRawUnsafe("SET LOCAL TIME ZONE 'Europe/Paris'");
    // Route the overview's nested read transaction to this uncommitted snapshot.
    const read = () => readPlatformOverview({
      $transaction: (query: (client: Prisma.TransactionClient) => Promise<unknown>) => query(tx),
      $queryRaw: prisma.$queryRaw.bind(prisma),
    } as unknown as PrismaService, 7);
    const before = await read();
    const { start, previousStart, previousEnd, asOf } = before;
    const country = await tx.country.findFirstOrThrow();
    const organization = (isActive: boolean, createdAt: Date) => tx.organization.create({ data: {
      name: randomUUID(), type: "CABINET", createdAt, isActive, countries: { create: { countryId: country.id } },
    } });
    const active = await organization(true, start);
    const disabled = await organization(false, previousStart);
    const user = (isPlatformAdmin = false) => tx.user.create({ data: {
      email: randomUUID() + "@example.invalid", displayName: "Test", isPlatformAdmin, createdAt: start,
    } });
    const multi = await user();
    const locked = await user();
    const admin = await user(true);
    await tx.organizationMember.createMany({ data: [
      { organizationId: active.id, userId: multi.id, role: "DOCTOR" },
      { organizationId: active.id, userId: multi.id, role: "ORGANIZATION_ADMIN" },
      { organizationId: disabled.id, userId: multi.id, role: "DOCTOR" },
      { organizationId: disabled.id, userId: locked.id, role: "NURSE" },
      { organizationId: active.id, userId: locked.id, role: "NURSE", active: false },
      { organizationId: disabled.id, userId: admin.id, role: "ORGANIZATION_ADMIN" },
    ] });
    const doctor = await tx.doctor.create({ data: { userId: multi.id } });
    const patient = await tx.patient.create({ data: {
      firstName: "Test", lastName: "Fixture", createdAt: previousEnd,
      organizations: { create: [{ organizationId: active.id }, { organizationId: disabled.id }] },
    } });
    const links = { organizationId: active.id, doctorId: doctor.id, patientId: patient.id };
    const future = new Date(+asOf + 86_400_000);
    await tx.appointment.createMany({ data: [previousStart, new Date(+previousEnd + 1), start, null].map(createdAt => ({
      ...links, startsAt: future, endsAt: new Date(+future + 60_000), createdAt,
    })) });
    await tx.operation.create({ data: {
      organizationId: disabled.id, patientId: patient.id, responsibleDoctorId: doctor.id, title: "Test",
      scheduledStart: future, scheduledEnd: new Date(+future + 60_000), createdAt: previousEnd,
    } });
    await tx.consultation.create({ data: {
      ...links, createdAt: start,
      prescriptions: { create: { createdAt: asOf } },
      documents: { create: { title: "Test", type: "Test", createdAt: asOf, organizationId: active.id, patientId: patient.id, doctorId: doctor.id } },
    } });

    const result = await read();
    assert.deepEqual(result.accounts, {
      total: before.accounts.total + 3, inactive: before.accounts.inactive + 1,
      doctors: before.accounts.doctors + 1, admins: before.accounts.admins + 2,
      platformAdmins: before.accounts.platformAdmins + 1,
    });
    assert.equal(result.patients, before.patients + 1);
    const primary = result.organizations.find(o => o.id === active.id)!;
    const secondary = result.organizations.find(o => o.id === disabled.id)!;
    assert.equal(primary.users, 1);
    assert.equal(primary.admins, 1);
    assert.equal(primary.total, 7);
    assert.equal(primary.undated, 1);
    assert.equal(primary.previous, 1);
    assert.deepEqual(primary.recent, { appointments: 1, consultations: 1, prescriptions: 1, documents: 1, operations: 0 });
    assert.equal(secondary.active, false);
    assert.equal(secondary.previous, 1);
    assert.equal(result.undated, before.undated + 1);
    assert.ok(before.volumes.documents !== null);
    assert.deepEqual(result.volumes, {
      appointments: before.volumes.appointments + 4, consultations: before.volumes.consultations + 1,
      operations: before.volumes.operations + 1, prescriptions: before.volumes.prescriptions + 1,
      documents: before.volumes.documents + 1,
    });
    const expected = structuredClone(before.history);
    assert.equal(expected.length, 14);
    expected[0].organizations++;
    expected[0].appointments++;
    expected[6].patients++;
    expected[6].operations++;
    expected[7].organizations++;
    expected[7].users += 3;
    expected[7].appointments++;
    expected[7].consultations++;
    expected[13].prescriptions++;
    expected[13].documents++;
    assert.deepEqual(result.history, expected);
    assert.ok(result.health.sizeBytes && result.health.sizeBytes > 0);
    throw rollback;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 30_000 }), error => error === rollback);
});
