import { Prisma } from "@prisma/client";
import type { PrismaService } from "../prisma/prisma.service";
import { runtimeMonitor } from "../health/runtime-monitor";
import { readDatabaseHealth } from "./database-health";

const dayMs = 86_400_000;
const emptyVolumes = () => ({ appointments: 0, consultations: 0, operations: 0, prescriptions: 0, documents: 0 });
type Kind = keyof ReturnType<typeof emptyVolumes>;
type Population = "users" | "patients" | "organizations";
type Organization = { id: string; name: string; active: boolean; createdAt: Date; users: number; admins: number };
type Accounts = { total: number; doctors: number; admins: number; platformAdmins: number; inactive: number };
type Activity = {
  kind: Kind; organizationId: string | null; day: number | null;
  total: number; recent: number; previous: number; undated: number; latest: Date | null;
};
type ReservationBreakdown = { organizationId: string; organizationName: string; doctorId: string; doctorName: string; type: string; total: number; recent: number };

// Calendar days in UTC, comparing today's partial interval to the same elapsed
// time on the last day of the previous period. Prisma stores timestamps in UTC.
export function overviewPeriod(days: number, asOf: Date, startDate?: string, endDate?: string) {
  if (startDate && endDate) {
    const start = new Date(`${startDate}T00:00:00.000Z`);
    const requestedEnd = new Date(`${endDate}T23:59:59.999Z`);
    if (!Number.isNaN(start.valueOf()) && !Number.isNaN(requestedEnd.valueOf()) && start <= requestedEnd) {
      // A monitoring window may intentionally extend into the future, for
      // example to include scheduled appointments. Future buckets simply have
      // no creation events yet and remain at zero.
      const end = requestedEnd;
      const selectedDays = Math.max(1, Math.floor((Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()) - start.valueOf()) / dayMs) + 1);
      return {
        start, previousStart: new Date(+start - selectedDays * dayMs),
        previousEnd: new Date(+end - selectedDays * dayMs), asOf: end, days: selectedDays,
      };
    }
  }
  const start = new Date(asOf);
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - days + 1);
  return {
    start, previousStart: new Date(+start - days * dayMs),
    previousEnd: new Date(+asOf - days * dayMs), asOf, days,
  };
}

async function readActivity(tx: Prisma.TransactionClient, period: ReturnType<typeof overviewPeriod>) {
  const { asOf, start, previousStart, previousEnd, days } = period;
  // Keep the overview readable while the volume migration is pending.
  const [{ tracked }] = await tx.$queryRaw<{ tracked: boolean }[]>`
    SELECT to_regclass('"DocumentReference"') IS NOT NULL AS tracked`;
  const created = tracked ? Prisma.sql`"createdAt"` : Prisma.sql`NULL::timestamp`;
  const documents = tracked ? Prisma.sql`
    UNION ALL SELECT 'documents', c."organizationId", d."createdAt"
    FROM "DocumentReference" d JOIN "Consultation" c ON c.id = d."consultationId"` : Prisma.empty;

  // One scan per source. Grouping sets return one summary per organization and
  // metric plus a global time series, never individual records or patient IDs.
  const rows = await tx.$queryRaw<Activity[]>`
    WITH events(kind, org, stamp) AS (
      SELECT 'appointments', "organizationId", ${created} FROM "Appointment"
      UNION ALL SELECT 'consultations', "organizationId", "createdAt" FROM "Consultation"
      UNION ALL SELECT 'operations', "organizationId", ${created} FROM "Operation"
      UNION ALL SELECT 'prescriptions', c."organizationId", ${tracked ? Prisma.sql`p."createdAt"` : Prisma.sql`NULL::timestamp`}
        FROM "Prescription" p JOIN "Consultation" c ON c.id = p."consultationId"
      ${documents}
    ), dated AS (
      SELECT *, CASE WHEN (stamp BETWEEN ${previousStart.toISOString()}::timestamp AND ${previousEnd.toISOString()}::timestamp)
                        OR (stamp BETWEEN ${start.toISOString()}::timestamp AND ${asOf.toISOString()}::timestamp)
                     THEN stamp::date - ${previousStart.toISOString()}::timestamp::timestamp::date END AS bucket
      FROM events
    )
    SELECT kind, org AS "organizationId", bucket AS day, count(*)::float8 AS total,
      (count(*) FILTER (WHERE stamp BETWEEN ${start.toISOString()}::timestamp AND ${asOf.toISOString()}::timestamp))::float8 AS recent,
      (count(*) FILTER (WHERE stamp BETWEEN ${previousStart.toISOString()}::timestamp AND ${previousEnd.toISOString()}::timestamp))::float8 AS previous,
      (count(*) FILTER (WHERE stamp IS NULL))::float8 AS undated, max(stamp) AS latest
    FROM dated GROUP BY GROUPING SETS ((kind,org),(kind,bucket))
    HAVING grouping(org) = 0 OR bucket IS NOT NULL`;

  const populations = await tx.$queryRaw<{ kind: Population; day: number; total: number }[]>`
    WITH registrations(kind, stamp) AS (
      SELECT 'patients', "createdAt" FROM "Patient"
      UNION ALL SELECT 'users', "createdAt" FROM "User"
      UNION ALL SELECT 'organizations', "createdAt" FROM "Organization"
    )
    SELECT kind, stamp::date - ${previousStart.toISOString()}::timestamp::timestamp::date AS day, count(*)::float8 AS total
    FROM registrations WHERE stamp BETWEEN ${previousStart.toISOString()}::timestamp AND ${previousEnd.toISOString()}::timestamp OR stamp BETWEEN ${start.toISOString()}::timestamp AND ${asOf.toISOString()}::timestamp
    GROUP BY kind, day`;
  const [accounts] = await tx.$queryRaw<Accounts[]>`
    WITH roles AS (
      SELECT m."userId", bool_or(m.role IN ('ORGANIZATION_ADMIN', 'CABINET_ADMIN')) AS admin, bool_or(m.role IN ('DOCTOR', 'CABINET_ADMIN')) AS doctor,
             bool_or(m.active AND o."isActive") AS access
      FROM "OrganizationMember" m JOIN "Organization" o ON o.id = m."organizationId"
      GROUP BY m."userId"
    )
    SELECT count(*)::float8 AS total, (count(*) FILTER (WHERE r.doctor))::float8 AS doctors,
           (count(*) FILTER (WHERE u."isPlatformAdmin" OR r.admin))::float8 AS admins,
           (count(*) FILTER (WHERE u."isPlatformAdmin"))::float8 AS "platformAdmins",
           (count(*) FILTER (WHERE NOT u."isPlatformAdmin" AND r.access IS NOT TRUE))::float8 AS inactive
    FROM "User" u LEFT JOIN roles r ON r."userId" = u.id`;
  const organizations = await tx.$queryRaw<Organization[]>`
    SELECT o.id, o.name, o."isActive" AS active, o."createdAt",
      count(DISTINCT m."userId")::float8 AS users,
      (count(DISTINCT m."userId") FILTER (WHERE m.role IN ('ORGANIZATION_ADMIN', 'CABINET_ADMIN')))::float8 AS admins
    FROM "Organization" o LEFT JOIN "OrganizationMember" m ON m."organizationId" = o.id AND m.active
    GROUP BY o.id ORDER BY o.name, o.id`;
  const reservationBreakdown = await tx.$queryRaw<ReservationBreakdown[]>`
    SELECT a."organizationId", o.name AS "organizationName", a."doctorId",
      u."displayName" AS "doctorName", a.type::text AS type,
      count(*)::float8 AS total,
      (count(*) FILTER (WHERE a."createdAt" BETWEEN ${start.toISOString()}::timestamp AND ${asOf.toISOString()}::timestamp))::float8 AS recent
    FROM "Appointment" a
    JOIN "Organization" o ON o.id = a."organizationId"
    JOIN "Doctor" d ON d.id = a."doctorId"
    JOIN "User" u ON u.id = d."userId"
    WHERE a."createdAt" IS NULL OR a."createdAt" <= ${asOf.toISOString()}::timestamp
    GROUP BY a."organizationId", o.name, a."doctorId", u."displayName", a.type`;

  const history = Array.from({ length: days * 2 }, (_, index) => ({
    date: new Date(+previousStart + index * dayMs).toISOString().slice(0, 10),
    patients: 0, users: 0, organizations: 0, ...emptyVolumes(),
  }));
  for (const row of populations) history[row.day][row.kind] = row.total;
  const byId = new Map(organizations.map(org => [org.id, {
    ...org, latest: null as Date | null, recent: emptyVolumes(), volumes: emptyVolumes(), previous: 0, total: 0, undated: 0,
  }]));
  const volumes = emptyVolumes();
  let undated = 0;
  for (const row of rows) {
    if (row.day !== null) {
      history[row.day][row.kind] = row.total;
      continue;
    }
    const org = byId.get(row.organizationId!)!;
    org.recent[row.kind] = row.recent;
    org.volumes[row.kind] = row.total;
    org.previous += row.previous;
    org.total += row.total;
    org.undated += row.undated;
    if (row.latest && (!org.latest || row.latest > org.latest)) org.latest = row.latest;
    volumes[row.kind] += row.total;
    undated += row.undated;
  }
  const patients = await tx.patient.count();
  const failedEmails = await tx.passwordResetEvent.count({
    where: { type: "DELIVERY_FAILED", createdAt: { gte: start, lte: asOf } },
  });
  return {
    ...period, accounts, patients, history, organizations: [...byId.values()],
    volumes: { ...volumes, documents: tracked ? volumes.documents : null }, undated, failedEmails, reservationBreakdown,
  };
}

async function readPlatformOverviewUncached(prisma: PrismaService, days: number, startDate?: string, endDate?: string) {
  const period = overviewPeriod(days, new Date(), startDate, endDate);
  const [data, health] = await Promise.all([
    prisma.$transaction(tx => readActivity(tx, period), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 30_000,
    }),
    readDatabaseHealth(prisma),
  ]);
  return { ...data, health, runtime: runtimeMonitor.snapshot() };
}

type PlatformOverviewResult = Awaited<ReturnType<typeof readPlatformOverviewUncached>>;
const caches = new WeakMap<PrismaService, Map<string, { expiresAt: number; data: PlatformOverviewResult }>>();

export async function readPlatformOverview(prisma: PrismaService, days: number, startDate?: string, endDate?: string) {
  let overviewCache = caches.get(prisma);
  if (!overviewCache) { overviewCache = new Map(); caches.set(prisma, overviewCache); }
  const key = `${days}:${startDate ?? ""}:${endDate ?? ""}`;
  const cached = overviewCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.data;
  const data = await readPlatformOverviewUncached(prisma, days, startDate, endDate);
  overviewCache.set(key, { data, expiresAt: Date.now() + 10_000 });
  if (overviewCache.size > 20) {
    const oldest = [...overviewCache.entries()].sort((a, b) => a[1].expiresAt - b[1].expiresAt)[0]?.[0];
    if (oldest) overviewCache.delete(oldest);
  }
  return data;
}
